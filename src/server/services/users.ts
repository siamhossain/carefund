import type { PrismaClient, UserStatus } from "@/generated/prisma/client";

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
    extra?: { defaultAmount?: string; approvedAt?: Date };
    revokeSessions?: boolean;
  },
) {
  return db.$transaction(async (tx) => {
    const before = await tx.user.findUnique({
      where: { id: args.userId },
      select: { id: true, role: true, status: true, defaultAmount: true },
    });
    if (!before) throw new ServiceError("User not found.");
    if (before.role !== "DONOR") throw new ServiceError("Admin accounts cannot be changed here.");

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
        after: { status: args.to, ...(args.extra?.defaultAmount ? { defaultAmount: args.extra.defaultAmount } : {}) },
        reason: args.reason,
      },
    });
  });
}

/** Approve a registration. Obligations start from the approval month (Phase 4). */
export function approveUser(db: Db, actorId: string, userId: string, defaultAmount: string) {
  return transition(db, {
    actorId, userId, from: "PENDING_APPROVAL", to: "ACTIVE", action: "USER_APPROVED",
    extra: { defaultAmount, approvedAt: new Date() },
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
