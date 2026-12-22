import { Prisma, type PrismaClient } from "@/generated/prisma/client";

import { ServiceError } from "./errors";

type Tx = Prisma.TransactionClient;
type Db = Pick<PrismaClient, "$transaction" | "$queryRaw">;

export type AccountBalance = { id: string; name: string; type: "BANK" | "BKASH" | "OTHER"; active: boolean; balance: Prisma.Decimal };

/**
 * Balances are derived, never stored:
 *   receipts − expenses − transfers out + transfers in   (non-voided rows only)
 * Transfers net to zero across accounts, so the total equals receipts − expenses.
 */
export async function accountBalances(db: Pick<PrismaClient, "$queryRaw"> | Tx, accountId?: string): Promise<AccountBalance[]> {
  const rows = await db.$queryRaw<{ id: string; name: string; type: AccountBalance["type"]; active: boolean; balance: Prisma.Decimal | string }[]>`
    SELECT a.id, a.name, a.type, a.active,
      COALESCE((SELECT SUM(amount) FROM "Receipt"  WHERE "accountId"     = a.id AND "voidedAt" IS NULL), 0)
    - COALESCE((SELECT SUM(amount) FROM "Expense"  WHERE "accountId"     = a.id AND "voidedAt" IS NULL), 0)
    - COALESCE((SELECT SUM(amount) FROM "Transfer" WHERE "fromAccountId" = a.id AND "voidedAt" IS NULL), 0)
    + COALESCE((SELECT SUM(amount) FROM "Transfer" WHERE "toAccountId"   = a.id AND "voidedAt" IS NULL), 0) AS balance
    FROM "FundAccount" a
    WHERE ${accountId ?? null}::text IS NULL OR a.id = ${accountId ?? null}
    ORDER BY a.active DESC, a.name`;
  return rows.map((r) => ({ ...r, balance: new Prisma.Decimal(r.balance) }));
}

export function totalBalance(balances: AccountBalance[]) {
  return balances.reduce((s, b) => s.plus(b.balance), new Prisma.Decimal(0));
}

/** Lock accounts (in id order, so two transactions never deadlock) and return their balances. */
async function lockAccounts(tx: Tx, ids: string[]) {
  const out = new Map<string, AccountBalance>();
  for (const id of [...new Set(ids)].sort()) {
    await tx.$queryRaw`SELECT id FROM "FundAccount" WHERE id = ${id} FOR UPDATE`;
    const [b] = await accountBalances(tx, id);
    if (!b) throw new ServiceError("Fund account not found.");
    out.set(id, b);
  }
  return out;
}

function requireFunds(account: AccountBalance, amount: string) {
  if (!account.active) throw new ServiceError(`${account.name} is inactive.`);
  if (account.balance.lt(amount)) {
    throw new ServiceError(`${account.name} only holds ৳${account.balance.toFixed(2)}; it cannot pay ৳${amount}.`);
  }
}

const audit = (tx: Tx, actorId: string, action: string, entityType: string, entityId: string, extra: { after?: object; reason?: string } = {}) =>
  tx.auditLog.create({ data: { actorId, action, entityType, entityId, after: extra.after, reason: extra.reason } });

// ─── Accounts ────────────────────────────────────────────────────────────────

export async function createAccount(db: Db, actorId: string, input: { name: string; type: AccountBalance["type"] }) {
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

export function setAccountActive(db: Db, actorId: string, accountId: string, active: boolean) {
  return db.$transaction(async (tx) => {
    const account = (await lockAccounts(tx, [accountId])).get(accountId)!;
    if (!active && !account.balance.isZero()) {
      throw new ServiceError(`Move the ৳${account.balance.toFixed(2)} out of ${account.name} before deactivating it.`);
    }
    await tx.fundAccount.update({ where: { id: accountId }, data: { active } });
    await audit(tx, actorId, active ? "ACCOUNT_ACTIVATED" : "ACCOUNT_DEACTIVATED", "FundAccount", accountId);
  });
}

// ─── Expenses ────────────────────────────────────────────────────────────────

export type ExpenseInput = {
  accountId: string; amount: string; date: Date; description: string; category: string; reference: string | null;
};

export function recordExpense(db: Db, actorId: string, input: ExpenseInput) {
  return db.$transaction(async (tx) => {
    requireFunds((await lockAccounts(tx, [input.accountId])).get(input.accountId)!, input.amount);
    const expense = await tx.expense.create({ data: { ...input, recordedById: actorId } });
    await audit(tx, actorId, "EXPENSE_RECORDED", "Expense", expense.id, {
      after: { ...input, date: input.date.toISOString().slice(0, 10) },
    });
    return expense;
  });
}

// ─── Transfers ───────────────────────────────────────────────────────────────

export type TransferInput = { fromAccountId: string; toAccountId: string; amount: string; date: Date; note: string | null };

export async function recordTransfer(db: Db, actorId: string, input: TransferInput) {
  if (input.fromAccountId === input.toAccountId) throw new ServiceError("Choose two different accounts.");
  return db.$transaction(async (tx) => {
    const locked = await lockAccounts(tx, [input.fromAccountId, input.toAccountId]);
    requireFunds(locked.get(input.fromAccountId)!, input.amount);
    if (!locked.get(input.toAccountId)!.active) throw new ServiceError(`${locked.get(input.toAccountId)!.name} is inactive.`);
    const transfer = await tx.transfer.create({ data: { ...input, recordedById: actorId } });
    await audit(tx, actorId, "TRANSFER_RECORDED", "Transfer", transfer.id, {
      after: { ...input, date: input.date.toISOString().slice(0, 10) },
    });
    return transfer;
  });
}

// ─── Voids (never blocked: a correction may reveal that a balance was wrong) ──

export function voidExpense(db: Db, actorId: string, id: string, reason: string) {
  return db.$transaction(async (tx) => {
    const { count } = await tx.expense.updateMany({
      where: { id, voidedAt: null }, data: { voidedAt: new Date(), voidedById: actorId, voidReason: reason },
    });
    if (count === 0) throw new ServiceError("Expense not found or already voided.");
    await audit(tx, actorId, "EXPENSE_VOIDED", "Expense", id, { reason });
  });
}

export function voidTransfer(db: Db, actorId: string, id: string, reason: string) {
  return db.$transaction(async (tx) => {
    const { count } = await tx.transfer.updateMany({
      where: { id, voidedAt: null }, data: { voidedAt: new Date(), voidedById: actorId, voidReason: reason },
    });
    if (count === 0) throw new ServiceError("Transfer not found or already voided.");
    await audit(tx, actorId, "TRANSFER_VOIDED", "Transfer", id, { reason });
  });
}
