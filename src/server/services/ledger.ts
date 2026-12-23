import { Prisma, type PrismaClient } from "@/generated/prisma/client";

import { ServiceError } from "./errors";

type Tx = Prisma.TransactionClient;
type Db = Pick<PrismaClient, "$transaction" | "$queryRaw">;

export type AccountCollection = { id: string; name: string; type: "BANK" | "BKASH" | "OTHER"; active: boolean; collected: Prisma.Decimal };

/**
 * Fund accounts (bKash, bank…) only track WHERE donations came in: each account's figure is the
 * money received into it (non-voided receipts). Expenses come out of the fund as a whole and are
 * not tied to an account, so nothing here is a spendable balance.
 */
export async function accountCollections(db: Pick<PrismaClient, "$queryRaw"> | Tx): Promise<AccountCollection[]> {
  const rows = await db.$queryRaw<{ id: string; name: string; type: AccountCollection["type"]; active: boolean; collected: Prisma.Decimal | string }[]>`
    SELECT a.id, a.name, a.type, a.active,
      COALESCE((SELECT SUM(amount) FROM "Receipt" WHERE "accountId" = a.id AND "voidedAt" IS NULL), 0) AS collected
    FROM "FundAccount" a
    ORDER BY a.active DESC, a.name`;
  return rows.map((r) => ({ ...r, collected: new Prisma.Decimal(r.collected) }));
}

export function totalCollected(accounts: AccountCollection[]) {
  return accounts.reduce((s, a) => s.plus(a.collected), new Prisma.Decimal(0));
}

const audit = (tx: Tx, actorId: string, action: string, entityType: string, entityId: string, extra: { after?: object; reason?: string } = {}) =>
  tx.auditLog.create({ data: { actorId, action, entityType, entityId, after: extra.after, reason: extra.reason } });

// ─── Accounts ────────────────────────────────────────────────────────────────

export async function createAccount(db: Db, actorId: string, input: { name: string; type: AccountCollection["type"] }) {
  try {
    return await db.$transaction(async (tx) => {
      const account = await tx.fundAccount.create({ data: input });
      await audit(tx, actorId, "ACCOUNT_CREATED", "FundAccount", account.id, { after: input });
      return account;
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new ServiceError("An account with that name already exists.");
    }
    throw err;
  }
}

/** An inactive account keeps its history but can't receive new money. */
export function setAccountActive(db: Db, actorId: string, accountId: string, active: boolean) {
  return db.$transaction(async (tx) => {
    const { count } = await tx.fundAccount.updateMany({ where: { id: accountId }, data: { active } });
    if (count === 0) throw new ServiceError("Fund account not found.");
    await audit(tx, actorId, active ? "ACCOUNT_ACTIVATED" : "ACCOUNT_DEACTIVATED", "FundAccount", accountId);
  });
}

// ─── Expenses (paid from the fund as a whole, not from an account) ───────────

export type ExpenseInput = { amount: string; date: Date; description: string; category: string; reference: string | null };

export function recordExpense(db: Db, actorId: string, input: ExpenseInput) {
  return db.$transaction(async (tx) => {
    const expense = await tx.expense.create({ data: { ...input, recordedById: actorId } });
    await audit(tx, actorId, "EXPENSE_RECORDED", "Expense", expense.id, {
      after: { ...input, date: input.date.toISOString().slice(0, 10) },
    });
    return expense;
  });
}

export function voidExpense(db: Db, actorId: string, id: string, reason: string) {
  return db.$transaction(async (tx) => {
    const { count } = await tx.expense.updateMany({
      where: { id, voidedAt: null }, data: { voidedAt: new Date(), voidedById: actorId, voidReason: reason },
    });
    if (count === 0) throw new ServiceError("Expense not found or already voided.");
    await audit(tx, actorId, "EXPENSE_VOIDED", "Expense", id, { reason });
  });
}
