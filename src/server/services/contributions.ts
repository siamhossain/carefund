import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { currentPeriod, formatPeriod } from "@/lib/period";
import { beforeStart, notBeforeStart, startLabel, startPeriod } from "@/lib/start-month";

import { ServiceError } from "./errors";

type Db = Pick<PrismaClient, "$transaction" | "user" | "monthlyContribution" | "donationConfirmation" | "auditLog">;

export type PaymentStatus = "UNPAID" | "PARTIAL" | "PAID";

/**
 * Paid is capped at expected by allocation rules, so OVERPAID never happens (excess stays as receipt credit).
 * "Amount varies" months have no target: any payment makes them PAID, none leaves them UNPAID.
 */
export function paymentStatus(expected: Prisma.Decimal, paid: Prisma.Decimal, amountVaries = false): PaymentStatus {
  if (amountVaries) return paid.gt(0) ? "PAID" : "UNPAID";
  if (paid.gte(expected)) return "PAID"; // includes months waived to 0
  return paid.lte(0) ? "UNPAID" : "PARTIAL";
}

/** 0–1 for progress bars. */
export function paidRatio(m: { expected: Prisma.Decimal; paid: Prisma.Decimal; amountVaries: boolean }) {
  if (m.amountVaries) return m.paid.gt(0) ? 1 : 0;
  return m.expected.gt(0) ? Number(m.paid.div(m.expected).toFixed(4)) : 1;
}

/**
 * Create the month's obligations for ACTIVE donors approved on or before that month, snapshotting
 * each donor's current default amount ("amount varies" donors start at 0: nothing is due). Idempotent (UNIQUE(userId, period) + skipDuplicates).
 * Nothing is created before the fund's start month. Never backfills: only the given period is created.
 */
export async function generateMonth(
  db: Db,
  { period = currentPeriod(), userId, actorId = null }: { period?: Date; userId?: string; actorId?: string | null } = {},
) {
  if (beforeStart(period)) return 0;
  const nextMonth = new Date(Date.UTC(period.getUTCFullYear(), period.getUTCMonth() + 1, 1));
  const DHAKA_OFFSET_MS = 6 * 3_600_000;
  const donors = await db.user.findMany({
    where: {
      ...(userId ? { id: userId } : {}),
      role: "DONOR",
      status: "ACTIVE",
      defaultAmount: { not: null },
      // approved before the end of `period` in Asia/Dhaka
      approvedAt: { lt: new Date(nextMonth.getTime() - DHAKA_OFFSET_MS) },
    },
    select: { id: true, defaultAmount: true, amountVaries: true },
  });
  if (donors.length === 0) return 0;

  const { count } = await db.monthlyContribution.createMany({
    data: donors.map((d) => ({
      userId: d.id, period, amountVaries: d.amountVaries, expectedAmount: d.amountVaries ? 0 : d.defaultAmount!,
    })),
    skipDuplicates: true,
  });
  if (count > 0 && !userId) {
    await db.auditLog.create({
      data: {
        actorId, action: "MONTH_GENERATED", entityType: "Period", entityId: formatPeriod(period),
        after: { created: count },
      },
    });
  }
  return count;
}

export type DonorMonth = {
  period: Date;
  expected: Prisma.Decimal;
  paid: Prisma.Decimal;
  status: PaymentStatus;
  amountVaries: boolean;
  confirmation: { status: "PENDING" | "VERIFIED" | "REJECTED"; rejectReason: string | null } | null;
};

/** A donor's months (optionally within an inclusive period range), newest first, with paid amounts from non-voided receipts and latest confirmation. */
export async function donorMonths(
  db: Pick<PrismaClient, "monthlyContribution" | "donationConfirmation">, userId: string, range: { from?: Date; to?: Date } = {},
): Promise<DonorMonth[]> {
  const period = { gte: range.from ? notBeforeStart(range.from) : startPeriod(), lte: range.to };
  const [months, confirmations] = await Promise.all([
    db.monthlyContribution.findMany({
      where: { userId, period },
      orderBy: { period: "desc" },
      select: {
        period: true,
        expectedAmount: true,
        amountVaries: true,
        allocations: { where: { receipt: { voidedAt: null } }, select: { amount: true } },
      },
    }),
    db.donationConfirmation.findMany({
      where: { userId, period },
      orderBy: { submittedAt: "asc" }, // later rows overwrite earlier ones below
      select: { period: true, status: true, rejectReason: true },
    }),
  ]);
  const latest = new Map(confirmations.map((c) => [c.period.getTime(), c]));

  return months.map((m) => {
    const paid = m.allocations.reduce((sum, a) => sum.plus(a.amount), new Prisma.Decimal(0));
    const c = latest.get(m.period.getTime());
    return {
      period: m.period,
      expected: m.expectedAmount,
      paid,
      status: paymentStatus(m.expectedAmount, paid, m.amountVaries),
      amountVaries: m.amountVaries,
      confirmation: c ? { status: c.status, rejectReason: c.rejectReason } : null,
    };
  });
}

/**
 * One-tap "I have sent this month's donation". Creates a PENDING confirmation for the current
 * month; it changes no balances until an admin verifies it with a receipt (Phase 5).
 */
export async function confirmDonation(db: Db, userId: string, now = new Date()) {
  const period = currentPeriod(now);
  if (beforeStart(period)) throw new ServiceError(`Donations start in ${startLabel()}. Nothing is due yet.`);
  await generateMonth(db, { period, userId }); // make sure this month's obligation exists

  const month = (await donorMonths(db, userId)).find((m) => m.period.getTime() === period.getTime());
  if (!month) throw new ServiceError("You have no donation due this month.");
  if (month.status === "PAID") throw new ServiceError("This month is already fully paid. Thank you!");

  try {
    return await db.$transaction(async (tx) => {
      const confirmation = await tx.donationConfirmation.create({ data: { userId, period } });
      await tx.auditLog.create({
        data: {
          actorId: userId, action: "DONATION_CONFIRMED", entityType: "DonationConfirmation",
          entityId: confirmation.id, after: { period: formatPeriod(period) },
        },
      });
      return confirmation;
    });
  } catch (err) {
    // Partial unique index: one PENDING confirmation per donor per month (a part payment may be followed by another).
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new ServiceError("You have already confirmed this month. An admin will verify it soon.");
    }
    throw err;
  }
}

/**
 * Donor "Sent by mistake? Cancel it": removes their own PENDING confirmation for the current month.
 * Only while it is still PENDING; once an admin has verified or rejected it, it stays.
 */
export async function cancelConfirmation(db: Db, userId: string, now = new Date()) {
  const period = currentPeriod(now);
  return db.$transaction(async (tx) => {
    const pending = await tx.donationConfirmation.findFirst({ where: { userId, period, status: "PENDING" } });
    if (!pending) throw new ServiceError("Already checked by the admin, so it can't be cancelled.");
    // Conditional delete: if an admin reviewed it a moment ago, nothing matches and we stop.
    const { count } = await tx.donationConfirmation.deleteMany({ where: { id: pending.id, status: "PENDING" } });
    if (count === 0) throw new ServiceError("Already checked by the admin, so it can't be cancelled.");
    await tx.auditLog.create({
      data: {
        actorId: userId, action: "DONATION_CONFIRMATION_CANCELLED", entityType: "DonationConfirmation",
        entityId: pending.id, before: { period: formatPeriod(period), submittedAt: pending.submittedAt.toISOString() },
      },
    });
  });
}
