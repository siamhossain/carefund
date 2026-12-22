import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { formatPeriod } from "@/lib/period";

import { type PaymentStatus, paymentStatus } from "./contributions";
import { ServiceError } from "./errors";

type Db = Pick<PrismaClient, "$transaction" | "monthlyContribution" | "donationConfirmation" | "receipt" | "expense">;
const ZERO = () => new Prisma.Decimal(0);
const sum = (xs: { amount: Prisma.Decimal }[]) => xs.reduce((s, x) => s.plus(x.amount), ZERO());

// ─── Month view ──────────────────────────────────────────────────────────────

export type MonthRow = {
  contributionId: string; donor: string; email: string; phone: string | null; donorStatus: string;
  expected: Prisma.Decimal; paid: Prisma.Decimal; outstanding: Prisma.Decimal; status: PaymentStatus;
  overrideReason: string | null; confirmation: string | null;
};

export async function monthReport(db: Db, period: Date) {
  const [rows, confirmations] = await Promise.all([
    db.monthlyContribution.findMany({
      where: { period },
      orderBy: { user: { name: "asc" } },
      select: {
        id: true, expectedAmount: true, overrideReason: true, userId: true,
        user: { select: { name: true, email: true, phone: true, status: true } },
        allocations: { where: { receipt: { voidedAt: null } }, select: { amount: true } },
      },
    }),
    db.donationConfirmation.findMany({ where: { period }, orderBy: { submittedAt: "asc" }, select: { userId: true, status: true } }),
  ]);
  const latest = new Map(confirmations.map((c) => [c.userId, c.status]));
  const months: MonthRow[] = rows.map((r) => {
    const paid = sum(r.allocations);
    return {
      contributionId: r.id, donor: r.user.name, email: r.user.email, phone: r.user.phone, donorStatus: r.user.status,
      expected: r.expectedAmount, paid, outstanding: Prisma.Decimal.max(r.expectedAmount.minus(paid), 0),
      status: paymentStatus(r.expectedAmount, paid), overrideReason: r.overrideReason, confirmation: latest.get(r.userId) ?? null,
    };
  });
  const total = (k: "expected" | "paid" | "outstanding") => months.reduce((s, m) => s.plus(m[k]), ZERO());
  const count = (s: PaymentStatus) => months.filter((m) => m.status === s).length;
  return {
    rows: months,
    totals: { expected: total("expected"), paid: total("paid"), outstanding: total("outstanding") },
    counts: { PAID: count("PAID"), PARTIAL: count("PARTIAL"), UNPAID: count("UNPAID") },
  };
}

/** Change one month's expected amount (e.g. a hardship reduction or waiver to 0). Never below what is paid. */
export function overrideExpected(
  db: Pick<PrismaClient, "$transaction">, actorId: string, contributionId: string, amount: string, reason: string,
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "MonthlyContribution" WHERE id = ${contributionId} FOR UPDATE`;
    const c = await tx.monthlyContribution.findUnique({
      where: { id: contributionId },
      select: { expectedAmount: true, period: true, allocations: { where: { receipt: { voidedAt: null } }, select: { amount: true } } },
    });
    if (!c) throw new ServiceError("Month not found.");
    const paid = sum(c.allocations);
    if (paid.gt(amount)) throw new ServiceError(`৳${paid.toFixed(2)} is already paid for this month; the amount cannot be lower.`);
    await tx.monthlyContribution.update({ where: { id: contributionId }, data: { expectedAmount: amount, overrideReason: reason } });
    await tx.auditLog.create({
      data: {
        actorId, action: "CONTRIBUTION_OVERRIDDEN", entityType: "MonthlyContribution", entityId: contributionId, reason,
        before: { expectedAmount: c.expectedAmount.toFixed(2) },
        after: { expectedAmount: amount, period: formatPeriod(c.period) },
      },
    });
  });
}

// ─── Date-range report ───────────────────────────────────────────────────────

/** Inclusive Asia/Dhaka date range given as "YYYY-MM-DD" strings. */
export async function rangeReport(db: Db, from: string, to: string) {
  const dayMs = 86_400_000;
  // Receipts carry timestamps (Dhaka midnight of the received day); expenses carry DATE values.
  const receiptsFrom = new Date(`${from}T00:00:00+06:00`);
  const receiptsTo = new Date(new Date(`${to}T00:00:00+06:00`).getTime() + dayMs);
  const [receipts, expenses] = await Promise.all([
    db.receipt.findMany({
      where: { voidedAt: null, receivedAt: { gte: receiptsFrom, lt: receiptsTo } },
      orderBy: { receivedAt: "asc" },
      select: {
        receivedAt: true, amount: true, channel: true, reference: true,
        user: { select: { name: true } }, account: { select: { name: true } },
        allocations: { select: { amount: true, contribution: { select: { period: true } } } },
      },
    }),
    db.expense.findMany({
      where: { voidedAt: null, date: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } },
      orderBy: { date: "asc" },
      select: { date: true, amount: true, category: true, description: true, reference: true, account: { select: { name: true } } },
    }),
  ]);
  const group = <T extends { amount: Prisma.Decimal }>(xs: T[], key: (x: T) => string) => {
    const m = new Map<string, Prisma.Decimal>();
    for (const x of xs) m.set(key(x), (m.get(key(x)) ?? ZERO()).plus(x.amount));
    return [...m.entries()].sort((a, b) => b[1].comparedTo(a[1]));
  };
  const totalIn = sum(receipts);
  const totalOut = sum(expenses);
  return {
    receipts, expenses,
    totals: { in: totalIn, out: totalOut, net: totalIn.minus(totalOut) },
    byDonor: group(receipts, (r) => r.user.name),
    byCategory: group(expenses, (e) => e.category),
  };
}
