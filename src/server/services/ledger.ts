import { Prisma, type PrismaClient } from "@/generated/prisma/client";

import { startInstant, startLabel, startPeriod } from "@/lib/start-month";

import { ServiceError } from "./errors";

type Tx = Prisma.TransactionClient;
type Db = Pick<PrismaClient, "$transaction" | "$queryRaw">;

export type AccountCollection = {
  id: string; name: string; type: "BANK" | "BKASH" | "CASH" | "OTHER"; active: boolean; collected: Prisma.Decimal;
  /** Has any receipt (voided too), expense or transfer: such an account can only be deactivated, never deleted. */
  used: boolean;
};

/**
 * Fund accounts (bKash, bank…) only track WHERE donations came in: each account's figure is the
 * money received into it (non-voided receipts since the fund's start). Expenses come out of the fund as a whole and are
 * not tied to an account, so nothing here is a spendable balance.
 */
export async function accountCollections(db: Pick<PrismaClient, "$queryRaw"> | Tx): Promise<AccountCollection[]> {
  const rows = await db.$queryRaw<(Omit<AccountCollection, "collected"> & { collected: Prisma.Decimal | string })[]>`
    SELECT a.id, a.name, a.type, a.active,
      COALESCE((SELECT SUM(amount) FROM "Receipt" WHERE "accountId" = a.id AND "voidedAt" IS NULL AND "receivedAt" >= ${startInstant()}), 0) AS collected,
      (EXISTS (SELECT 1 FROM "Receipt" WHERE "accountId" = a.id)
        OR EXISTS (SELECT 1 FROM "Expense" WHERE "accountId" = a.id)
        OR EXISTS (SELECT 1 FROM "Transfer" WHERE "fromAccountId" = a.id OR "toAccountId" = a.id)) AS used
    FROM "FundAccount" a
    ORDER BY a.active DESC, a.name`;
  return rows.map((r) => ({ ...r, collected: new Prisma.Decimal(r.collected) }));
}

export function totalCollected(accounts: AccountCollection[]) {
  return accounts.reduce((s, a) => s.plus(a.collected), new Prisma.Decimal(0));
}

export type CollectedByType = { type: AccountCollection["type"]; total: Prisma.Decimal; month: Prisma.Decimal };

/**
 * Money received per account type (bKash, bank, cash…): in total and in the given month, by the
 * date it was received (Asia/Dhaka). Voided receipts are ignored. bKash, bank and cash are always
 * listed; "other" only when it has money.
 */
export async function collectedByType(db: Pick<PrismaClient, "$queryRaw">, period: Date): Promise<CollectedByType[]> {
  const from = new Date(period.getTime() - 6 * 3600_000); // Dhaka midnight on the 1st
  const to = new Date(Date.UTC(period.getUTCFullYear(), period.getUTCMonth() + 1, 1) - 6 * 3600_000);
  const rows = await db.$queryRaw<{ type: AccountCollection["type"]; total: Prisma.Decimal | string; month: Prisma.Decimal | string }[]>`
    SELECT a.type::text AS type,
      COALESCE(SUM(r.amount), 0) AS total,
      COALESCE(SUM(r.amount) FILTER (WHERE r."receivedAt" >= ${from} AND r."receivedAt" < ${to}), 0) AS month
    FROM "Receipt" r JOIN "FundAccount" a ON a.id = r."accountId"
    WHERE r."voidedAt" IS NULL AND r."receivedAt" >= ${startInstant()}
    GROUP BY a.type`;
  const zero = new Prisma.Decimal(0);
  return (["BKASH", "BANK", "CASH", "OTHER"] as const)
    .map((type) => {
      const r = rows.find((x) => x.type === type);
      return { type, total: r ? new Prisma.Decimal(r.total) : zero, month: r ? new Prisma.Decimal(r.month) : zero };
    })
    .filter((x) => x.type !== "OTHER" || x.total.gt(0));
}

const audit = (tx: Tx, actorId: string, action: string, entityType: string, entityId: string, extra: { before?: object; after?: object; reason?: string } = {}) =>
  tx.auditLog.create({ data: { actorId, action, entityType, entityId, before: extra.before, after: extra.after, reason: extra.reason } });

// ─── Accounts ────────────────────────────────────────────────────────────────

export async function createAccount(db: Db, actorId: string, input: { name: string; type: AccountCollection["type"] }) {
  try {
    return await db.$transaction(async (tx) => {
      const account = await tx.fundAccount.create({ data: input });
      await audit(tx, actorId, "ACCOUNT_CREATED", "FundAccount", account.id, { after: input });
      return account;
    });
  } catch (err) {
    throw nameTaken(err);
  }
}

const nameTaken = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
    ? new ServiceError("An account with that name already exists.")
    : err;

/**
 * Correct an account's name or type. Payments stay in the account, so reports grouped by account or
 * type show them under the new ones; the channel printed on past receipts doesn't change.
 */
export async function updateAccount(
  db: Db, actorId: string, accountId: string, input: { name: string; type: AccountCollection["type"] },
) {
  try {
    await db.$transaction(async (tx) => {
      const [before] = await tx.$queryRaw<{ name: string; type: AccountCollection["type"] }[]>`
        SELECT name, type::text AS type FROM "FundAccount" WHERE id = ${accountId} FOR UPDATE`;
      if (!before) throw new ServiceError("Fund account not found; it may have been deleted.");
      if (before.name === input.name && before.type === input.type) return;
      await tx.fundAccount.update({ where: { id: accountId }, data: { name: input.name, type: input.type } });
      await audit(tx, actorId, "ACCOUNT_UPDATED", "FundAccount", accountId, { before, after: { name: input.name, type: input.type } });
    });
  } catch (err) {
    throw nameTaken(err);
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

/**
 * Deletes an account added by mistake. Only an account that has never been used (no receipt, not
 * even a voided one, no expense, no transfer) can go; one with history can only be deactivated.
 */
export function deleteAccount(db: Db, actorId: string, accountId: string) {
  return db.$transaction(async (tx) => {
    const [account] = await tx.$queryRaw<{ name: string; type: string }[]>`
      SELECT name, type::text AS type FROM "FundAccount" WHERE id = ${accountId} FOR UPDATE`;
    if (!account) throw new ServiceError("Fund account not found; it may already be deleted.");
    const [receipts, expenses, transfers] = await Promise.all([
      tx.receipt.count({ where: { accountId } }),
      tx.expense.count({ where: { accountId } }),
      tx.transfer.count({ where: { OR: [{ fromAccountId: accountId }, { toAccountId: accountId }] } }),
    ]);
    if (receipts + expenses + transfers > 0) {
      throw new ServiceError("This account has payments recorded, so it can't be deleted. Deactivate it instead.");
    }
    await tx.fundAccount.delete({ where: { id: accountId } });
    await audit(tx, actorId, "ACCOUNT_DELETED", "FundAccount", accountId, { after: account });
  });
}

// ─── Expenses (paid from the fund as a whole, not from an account) ───────────

export type ExpenseInput = { amount: string; date: Date; description: string; category: string; reference: string | null };

export async function recordExpense(db: Db, actorId: string, input: ExpenseInput) {
  if (input.date < startPeriod()) throw new ServiceError(`The fund starts in ${startLabel()}. Expenses before that can't be recorded.`);
  return db.$transaction(async (tx) => {
    const expense = await tx.expense.create({ data: { ...input, recordedById: actorId } });
    await audit(tx, actorId, "EXPENSE_RECORDED", "Expense", expense.id, {
      after: { ...input, date: input.date.toISOString().slice(0, 10) },
    });
    return expense;
  });
}

/** A wrong expense is deleted (and re-entered if needed); the audit log keeps what it was. */
export function deleteExpense(db: Db, actorId: string, id: string) {
  return db.$transaction(async (tx) => {
    const expense = await tx.expense.findUnique({ where: { id } });
    if (!expense) throw new ServiceError("Expense not found; it may already be deleted.");
    await tx.expense.delete({ where: { id } });
    await audit(tx, actorId, "EXPENSE_DELETED", "Expense", id, {
      after: {
        amount: expense.amount.toFixed(2), date: expense.date.toISOString().slice(0, 10),
        category: expense.category, description: expense.description, reference: expense.reference,
      },
    });
  });
}
