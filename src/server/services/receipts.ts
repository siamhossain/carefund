import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { formatPeriod, periodLabel } from "@/lib/period";
import { beforeStart, startInstant, startLabel } from "@/lib/start-month";

import { ServiceError } from "./errors";

type Tx = Prisma.TransactionClient;
type Db = Pick<PrismaClient, "$transaction">;

export type ReceiptInput = {
  amount: string; // normalized "1500.00"
  accountId: string;
  receivedAt: Date;
  reference?: string | null;
};

/** A month's target and live (non-voided) payments. Caller must hold the row lock. */
async function monthState(tx: Tx, contributionId: string) {
  const c = await tx.monthlyContribution.findUniqueOrThrow({
    where: { id: contributionId },
    select: { expectedAmount: true, amountVaries: true, allocations: { where: { receipt: { voidedAt: null } }, select: { amount: true } } },
  });
  const paid = c.allocations.reduce((s, a) => s.plus(a.amount), new Prisma.Decimal(0));
  return { paid, amountVaries: c.amountVaries, outstanding: Prisma.Decimal.max(c.expectedAmount.minus(paid), 0) };
}

const lockMonth = (tx: Tx, id: string) => tx.$queryRaw`SELECT id FROM "MonthlyContribution" WHERE id = ${id} FOR UPDATE`;

/**
 * Allocate up to `limit` of a receipt to a donor's month, capped at what is still owed.
 * "Amount varies" months take all of it: their expected amount simply follows what was paid.
 * Locks the month row (FOR UPDATE) so concurrent payments cannot overpay it; the database
 * separately guarantees allocations never exceed the receipt. Returns the amount allocated.
 */
async function allocate(tx: Tx, receiptId: string, contributionId: string, limit: Prisma.Decimal) {
  await lockMonth(tx, contributionId);
  const month = await monthState(tx, contributionId);
  const amount = month.amountVaries ? limit : Prisma.Decimal.min(limit, month.outstanding);
  if (amount.lte(0)) return new Prisma.Decimal(0);
  if (await tx.receiptAllocation.findUnique({ where: { receiptId_contributionId: { receiptId, contributionId } } })) {
    throw new ServiceError("This receipt is already allocated to that month.");
  }
  await tx.receiptAllocation.create({ data: { receiptId, contributionId, amount } });
  if (month.amountVaries) {
    await tx.monthlyContribution.update({ where: { id: contributionId }, data: { expectedAmount: month.paid.plus(amount) } });
  }
  return amount;
}

async function contributionFor(tx: Tx, userId: string, period: Date) {
  const c = await tx.monthlyContribution.findUnique({ where: { userId_period: { userId, period } }, select: { id: true } });
  if (!c) throw new ServiceError(`This donor has no obligation for ${formatPeriod(period)}. Generate that month first.`);
  return c.id;
}

/** The account must be active; the payment channel follows from its type (bKash account → bKash, cash → cash). */
async function channelFor(tx: Tx, accountId: string) {
  const a = await tx.fundAccount.findUnique({ where: { id: accountId }, select: { active: true, type: true } });
  if (!a?.active) throw new ServiceError("Choose an active fund account.");
  return a.type === "BKASH" || a.type === "CASH" ? a.type : "BANK";
}

/** Neither the money nor the month it is for may be earlier than the fund's start. */
function checkStart(receivedAt: Date, period: Date) {
  if (receivedAt < startInstant() || beforeStart(period)) {
    throw new ServiceError(`The fund starts in ${startLabel()}. Payments before that can't be recorded.`);
  }
}

async function createReceipt(
  tx: Tx, actorId: string, userId: string, period: Date, input: ReceiptInput, confirmationId: string | null, action: string,
) {
  checkStart(input.receivedAt, period);
  const channel = await channelFor(tx, input.accountId);
  const contributionId = await contributionFor(tx, userId, period);
  const receipt = await tx.receipt.create({
    data: { ...input, channel, userId, confirmationId, recordedById: actorId },
  });
  const allocated = await allocate(tx, receipt.id, contributionId, new Prisma.Decimal(input.amount));
  const credit = new Prisma.Decimal(input.amount).minus(allocated);
  await tx.auditLog.create({
    data: {
      actorId, action, entityType: "Receipt", entityId: receipt.id,
      after: {
        userId, period: formatPeriod(period), amount: input.amount, accountId: input.accountId,
        allocated: allocated.toFixed(2), unallocatedCredit: credit.toFixed(2), confirmationId,
      },
    },
  });
  return { receipt, allocated, credit };
}

/** Money received without a confirmation (e.g. the rest of a partial payment). */
/**
 * A payment added from the Receipts page must not double a payment the donor has already
 * confirmed: while a confirmation for that month waits for verification, the admin settles it on
 * the Confirmations page (Verify, choosing the account it came into) or rejects it first.
 */
async function noWaitingConfirmation(tx: Tx, userId: string, period: Date) {
  const waiting = await tx.donationConfirmation.findFirst({
    where: { userId, period, status: "PENDING" },
    select: { user: { select: { name: true } } },
  });
  if (waiting) {
    throw new ServiceError(`${waiting.user.name} already confirmed ${periodLabel(period)}. Verify or reject it on the Confirmations page.`);
  }
}

export function recordReceipt(db: Db, actorId: string, userId: string, period: Date, input: ReceiptInput) {
  return db.$transaction(async (tx) => {
    const donor = await tx.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (donor?.role !== "DONOR") throw new ServiceError("Choose a donor.");
    await noWaitingConfirmation(tx, userId, period);
    return createReceipt(tx, actorId, userId, period, input, null, "RECEIPT_RECORDED");
  });
}

/** Verify a donor's confirmation: mark it VERIFIED, record the receipt and allocate it, atomically. */
export function verifyConfirmation(db: Db, actorId: string, confirmationId: string, input: ReceiptInput) {
  return db.$transaction(async (tx) => {
    const c = await tx.donationConfirmation.findUnique({ where: { id: confirmationId } });
    if (!c) throw new ServiceError("Confirmation not found.");
    const { count } = await tx.donationConfirmation.updateMany({
      where: { id: confirmationId, status: "PENDING" },
      data: { status: "VERIFIED", reviewedAt: new Date(), reviewedById: actorId },
    });
    if (count === 0) throw new ServiceError("This confirmation was already reviewed.");
    return createReceipt(tx, actorId, c.userId, c.period, input, c.id, "CONFIRMATION_VERIFIED");
  });
}

/** Reject a confirmation (no matching payment found). The donor may confirm again. */
export function rejectConfirmation(db: Db, actorId: string, confirmationId: string, reason: string) {
  return db.$transaction(async (tx) => {
    const { count } = await tx.donationConfirmation.updateMany({
      where: { id: confirmationId, status: "PENDING" },
      data: { status: "REJECTED", rejectReason: reason, reviewedAt: new Date(), reviewedById: actorId },
    });
    if (count === 0) throw new ServiceError("This confirmation was already reviewed.");
    await tx.auditLog.create({
      data: { actorId, action: "CONFIRMATION_REJECTED", entityType: "DonationConfirmation", entityId: confirmationId, reason },
    });
  });
}

/**
 * Void a receipt entered by mistake. Its allocations stop counting (months become unpaid again)
 * and it leaves account totals. Re-record the correct receipt afterwards.
 * If it came from a verified confirmation, that verification is undone too (see below), so the
 * confirmation never stays "verified" with no money behind it.
 */
export function voidReceipt(db: Db, actorId: string, receiptId: string, reason: string) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Receipt" WHERE id = ${receiptId} FOR UPDATE`;
    const receipt = await tx.receipt.findUnique({ where: { id: receiptId }, select: { voidedAt: true, confirmationId: true } });
    if (!receipt || receipt.voidedAt) throw new ServiceError("Receipt not found or already voided.");
    if (receipt.confirmationId) {
      const c = await tx.donationConfirmation.findUnique({ where: { id: receipt.confirmationId }, select: { status: true } });
      if (c?.status === "VERIFIED") return undo(tx, actorId, receipt.confirmationId, reason);
    }
    await voidRows(tx, actorId, { id: receiptId }, reason);
    await tx.auditLog.create({ data: { actorId, action: "RECEIPT_VOIDED", entityType: "Receipt", entityId: receiptId, reason } });
  });
}

/**
 * Move a receipt recorded into the wrong account to the right one. Receipts can't be edited, so this
 * voids it and records an identical one (same donor, amount, date, reference, confirmation and months)
 * in one step: the month stays paid and the confirmation stays verified throughout.
 */
export function changeReceiptAccount(db: Db, actorId: string, receiptId: string, accountId: string) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Receipt" WHERE id = ${receiptId} FOR UPDATE`;
    const old = await tx.receipt.findUnique({
      where: { id: receiptId },
      include: { account: { select: { name: true } }, allocations: { select: { contributionId: true, amount: true } } },
    });
    if (!old || old.voidedAt) throw new ServiceError("Receipt not found or already voided.");
    if (old.accountId === accountId) throw new ServiceError("This payment is already in that account.");
    const channel = await channelFor(tx, accountId);
    const { name } = await tx.fundAccount.findUniqueOrThrow({ where: { id: accountId }, select: { name: true } });

    await tx.receipt.update({
      where: { id: receiptId },
      data: { voidedAt: new Date(), voidedById: actorId, voidReason: `Account changed to ${name}` },
    });
    const receipt = await tx.receipt.create({
      data: {
        userId: old.userId, accountId, channel, amount: old.amount, receivedAt: old.receivedAt,
        reference: old.reference, confirmationId: old.confirmationId, recordedById: actorId,
      },
    });
    for (const a of old.allocations) await tx.receiptAllocation.create({ data: { ...a, receiptId: receipt.id } });
    await tx.auditLog.create({
      data: {
        actorId, action: "RECEIPT_ACCOUNT_CHANGED", entityType: "Receipt", entityId: receipt.id,
        before: { receiptId, accountId: old.accountId, account: old.account.name }, after: { accountId, account: name },
      },
    });
    return receipt;
  });
}

/**
 * Delete a receipt that was already voided (it no longer counts anywhere), with its old
 * allocations, to tidy the list. Live receipts can't be deleted: void them first. Audited.
 */
export function deleteVoidedReceipt(db: Db, actorId: string, receiptId: string) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Receipt" WHERE id = ${receiptId} FOR UPDATE`;
    const r = await tx.receipt.findUnique({
      where: { id: receiptId },
      select: { amount: true, receivedAt: true, reference: true, voidedAt: true, voidReason: true, user: { select: { name: true } }, account: { select: { name: true } } },
    });
    if (!r) throw new ServiceError("Receipt not found; it may already be deleted.");
    if (!r.voidedAt) throw new ServiceError("Only a voided receipt can be deleted. Void it first.");
    await tx.receiptAllocation.deleteMany({ where: { receiptId } });
    await tx.receipt.delete({ where: { id: receiptId } });
    await tx.auditLog.create({
      data: {
        actorId, action: "RECEIPT_DELETED", entityType: "Receipt", entityId: receiptId,
        after: {
          donor: r.user.name, amount: r.amount.toFixed(2), receivedAt: r.receivedAt.toISOString(),
          account: r.account.name, reference: r.reference, voidReason: r.voidReason,
        },
      },
    });
  });
}

/**
 * Undo a verification made by mistake (e.g. the donor confirmed but never paid): the receipt it
 * created is voided, so the month is unpaid again, and the confirmation becomes "not accepted"
 * with the reason shown to the donor, who can then confirm again once they really pay.
 */
export function undoVerification(db: Db, actorId: string, confirmationId: string, reason: string) {
  return db.$transaction((tx) => undo(tx, actorId, confirmationId, reason));
}

async function undo(tx: Tx, actorId: string, confirmationId: string, reason: string) {
  const { count } = await tx.donationConfirmation.updateMany({
    where: { id: confirmationId, status: "VERIFIED" },
    data: { status: "REJECTED", rejectReason: reason, reviewedAt: new Date(), reviewedById: actorId },
  });
  if (count === 0) throw new ServiceError("This confirmation is not verified; it may already be undone.");
  await voidRows(tx, actorId, { confirmationId }, `Verification undone: ${reason}`);
  await tx.auditLog.create({
    data: { actorId, action: "VERIFICATION_UNDONE", entityType: "DonationConfirmation", entityId: confirmationId, reason },
  });
}

async function voidRows(tx: Tx, actorId: string, where: Prisma.ReceiptWhereInput, reason: string) {
  const live = await tx.receipt.findMany({ where: { ...where, voidedAt: null }, select: { id: true } });
  const ids = live.map((r) => r.id);
  await tx.receipt.updateMany({
    where: { id: { in: ids }, voidedAt: null },
    data: { voidedAt: new Date(), voidedById: actorId, voidReason: reason },
  });
  // "Amount varies" months expect exactly what was paid, so bring them back down.
  const months = await tx.monthlyContribution.findMany({
    where: { amountVaries: true, allocations: { some: { receiptId: { in: ids } } } }, orderBy: { id: "asc" }, select: { id: true },
  });
  for (const { id } of months) {
    await lockMonth(tx, id);
    const month = await monthState(tx, id);
    if (month.amountVaries) await tx.monthlyContribution.update({ where: { id }, data: { expectedAmount: month.paid } });
  }
}

/** Apply a receipt's unallocated credit to another of the same donor's months. */
export function applyCredit(db: Db, actorId: string, receiptId: string, period: Date) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Receipt" WHERE id = ${receiptId} FOR UPDATE`;
    const r = await tx.receipt.findUnique({
      where: { id: receiptId },
      select: { userId: true, amount: true, receivedAt: true, voidedAt: true, allocations: { select: { amount: true } } },
    });
    if (!r || r.voidedAt) throw new ServiceError("Receipt not found or voided.");
    checkStart(r.receivedAt, period);
    const credit = r.allocations.reduce((s, a) => s.minus(a.amount), r.amount);
    if (credit.lte(0)) throw new ServiceError("This receipt has no unallocated credit.");
    await noWaitingConfirmation(tx, r.userId, period);
    const contributionId = await contributionFor(tx, r.userId, period);
    const allocated = await allocate(tx, receiptId, contributionId, credit);
    if (allocated.lte(0)) throw new ServiceError(`${formatPeriod(period)} is already fully paid.`);
    await tx.auditLog.create({
      data: {
        actorId, action: "CREDIT_APPLIED", entityType: "Receipt", entityId: receiptId,
        after: { period: formatPeriod(period), allocated: allocated.toFixed(2) },
      },
    });
    return allocated;
  });
}
