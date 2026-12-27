import { Prisma, type PrismaClient, type UserStatus } from "@/generated/prisma/client";

import { currentPeriod, formatPeriod } from "@/lib/period";

import { ServiceError } from "./errors";

/**
 * Account lifecycle: PENDING_APPROVAL → ACTIVE | REJECTED, ACTIVE → INACTIVE.
 * Each change is a conditional update (WHERE status = expected), so two admins acting at once
 * cannot both succeed, and is audited in the same transaction.
 */
type Db = Pick<PrismaClient, "$transaction">;

async function transition(
  db: Db,
  args: {
    actorId: string;
    userId: string;
    from: UserStatus;
    to: UserStatus;
    action: string;
    reason?: string;
    extra?: { defaultAmount?: string; amountVaries?: boolean; approvedAt?: Date };
    revokeSessions?: boolean;
    requireVerifiedEmail?: boolean;
  },
) {
  return db.$transaction(async (tx) => {
    const before = await tx.user.findUnique({
      where: { id: args.userId },
      select: { id: true, role: true, status: true, defaultAmount: true, emailVerified: true },
    });
    if (!before) throw new ServiceError("User not found.");
    if (before.role !== "DONOR") throw new ServiceError("Admin accounts cannot be changed here.");
    if (args.requireVerifiedEmail && !before.emailVerified) {
      throw new ServiceError("This donor hasn't confirmed their email yet. Approve them after they click the link we emailed.");
    }

    const { count } = await tx.user.updateMany({
      where: { id: args.userId, status: args.from },
      data: { status: args.to, ...args.extra },
    });
    if (count === 0) {
      throw new ServiceError(`This account is ${before.status.toLowerCase().replace("_", " ")}, so it cannot be changed that way.`);
    }

    if (args.revokeSessions) await tx.session.deleteMany({ where: { userId: args.userId } });

    await tx.auditLog.create({
      data: {
        actorId: args.actorId,
        action: args.action,
        entityType: "User",
        entityId: args.userId,
        before: { status: before.status, defaultAmount: before.defaultAmount?.toString() ?? null },
        after: { status: args.to, ...(args.extra?.defaultAmount ? { defaultAmount: args.extra.defaultAmount, amountVaries: args.extra.amountVaries ?? false } : {}) },
        reason: args.reason,
      },
    });
  });
}

/** Approve a registration. Obligations start from the approval month (Phase 4). */
export function approveUser(db: Db, actorId: string, userId: string, defaultAmount: string, amountVaries = false) {
  return transition(db, {
    actorId, userId, from: "PENDING_APPROVAL", to: "ACTIVE", action: "USER_APPROVED",
    extra: { defaultAmount, amountVaries, approvedAt: new Date() }, requireVerifiedEmail: true,
  });
}

/**
 * Turn "Amount varies" on or off for an active donor. Applies to the current month and later ones;
 * past months keep the rule they had. On: the month expects whatever was paid, so nothing is due.
 * Off: the month goes back to the donor's fixed amount (never below what is already paid).
 */
export function setAmountVaries(db: Db, actorId: string, userId: string, amountVaries: boolean, now = new Date()) {
  const period = currentPeriod(now);
  return db.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id: userId, role: "DONOR", status: "ACTIVE", amountVaries: !amountVaries }, data: { amountVaries },
    });
    if (count === 0) throw new ServiceError(`Only an active donor can be changed, and this may already be ${amountVaries ? "on" : "off"}. Refresh the page.`);

    await tx.$queryRaw`SELECT id FROM "MonthlyContribution" WHERE "userId" = ${userId} AND period = ${period}::date FOR UPDATE`;
    const [user, month] = await Promise.all([
      tx.user.findUniqueOrThrow({ where: { id: userId }, select: { defaultAmount: true } }),
      tx.monthlyContribution.findUnique({
        where: { userId_period: { userId, period } },
        select: { id: true, expectedAmount: true, allocations: { where: { receipt: { voidedAt: null } }, select: { amount: true } } },
      }),
    ]);
    let expected: Prisma.Decimal | null = null;
    if (month) {
      const paid = month.allocations.reduce((s, a) => s.plus(a.amount), new Prisma.Decimal(0));
      expected = amountVaries ? paid : Prisma.Decimal.max(user.defaultAmount ?? 0, paid);
      await tx.monthlyContribution.update({
        where: { id: month.id }, data: { amountVaries, expectedAmount: expected, overrideReason: null },
      });
    }
    await tx.auditLog.create({
      data: {
        actorId, action: "AMOUNT_VARIES_CHANGED", entityType: "User", entityId: userId,
        before: { amountVaries: !amountVaries, expectedAmount: month?.expectedAmount.toFixed(2) ?? null },
        after: { amountVaries, expectedAmount: expected?.toFixed(2) ?? null, from: formatPeriod(period) },
      },
    });
  });
}

export function rejectUser(db: Db, actorId: string, userId: string, reason: string) {
  return transition(db, { actorId, userId, from: "PENDING_APPROVAL", to: "REJECTED", action: "USER_REJECTED", reason });
}

/** Deactivate an active donor: no more sign-ins, live sessions revoked, no new monthly obligations. */
export function deactivateUser(db: Db, actorId: string, userId: string, reason: string) {
  return transition(db, {
    actorId, userId, from: "ACTIVE", to: "INACTIVE", action: "USER_DEACTIVATED", reason, revokeSessions: true,
  });
}

/**
 * Permanently erase a deactivated or rejected donor, including their money history:
 * receipts (and their allocations), confirmations, monthly dues, login and sessions.
 * Fund totals and reports drop by what they paid. Active donors must be deactivated first.
 *
 * The database normally forbids deleting receipts/allocations and changing the audit log.
 * This transaction alone switches that off (carefund.erase_donor, transaction-local), and
 * even then audit rows are kept: the donor's own entries only lose their actor link, and a
 * USER_DELETED entry records what was erased.
 */
export function deleteDonor(db: Db, actorId: string, userId: string, reason: string) {
  return db.$transaction(async (tx) => {
    // Lock the row so nothing new (a receipt, a confirmation) can attach to it meanwhile.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, phone: true, role: true, status: true },
    });
    if (!user) throw new ServiceError("User not found.");
    if (user.role !== "DONOR") throw new ServiceError("Admin accounts cannot be deleted here.");
    if (user.status !== "INACTIVE" && user.status !== "REJECTED") {
      throw new ServiceError(`Deactivate ${user.name} first; only deactivated or rejected donors can be deleted.`);
    }

    const receipts = await tx.receipt.findMany({ where: { userId }, select: { amount: true, voidedAt: true } });
    const received = receipts.filter((r) => !r.voidedAt).reduce((s, r) => s.plus(r.amount), new Prisma.Decimal(0));
    const confirmations = await tx.donationConfirmation.count({ where: { userId } });

    await tx.$queryRaw`SELECT set_config('carefund.erase_donor', 'on', true)`;
    await tx.receiptAllocation.deleteMany({ where: { OR: [{ receipt: { userId } }, { contribution: { userId } }] } });
    await tx.receipt.deleteMany({ where: { userId } });
    await tx.donationConfirmation.deleteMany({ where: { userId } });
    await tx.monthlyContribution.deleteMany({ where: { userId } });
    await tx.auditLog.updateMany({ where: { actorId: userId }, data: { actorId: null } });
    await tx.user.delete({ where: { id: userId } }); // sessions and login accounts cascade
    await tx.$queryRaw`SELECT set_config('carefund.erase_donor', 'off', true)`;

    await tx.auditLog.create({
      data: {
        actorId, action: "USER_DELETED", entityType: "User", entityId: userId, reason,
        before: {
          name: user.name, email: user.email, phone: user.phone, status: user.status,
          receipts: receipts.length, receivedTotal: received.toFixed(2), confirmations,
        },
      },
    });
  });
}
