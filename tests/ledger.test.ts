import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  accountBalances, createAccount, recordExpense, recordTransfer, setAccountActive, totalBalance, voidExpense, voidTransfer,
} from "@/server/services/ledger";

import { makeUser, resetDb, testDb } from "./helpers/db";

const DAY = new Date(Date.UTC(2026, 11, 10));
let admin: { id: string };
let bkash: { id: string };
let bank: { id: string };

beforeEach(async () => {
  await resetDb();
  admin = await makeUser({ role: "ADMIN" });
  const donor = await makeUser();
  bkash = await createAccount(testDb, admin.id, { name: "bKash", type: "BKASH" });
  bank = await createAccount(testDb, admin.id, { name: "Bank", type: "BANK" });
  await testDb.receipt.create({
    data: { userId: donor.id, accountId: bkash.id, amount: "5000.00", receivedAt: DAY, channel: "BKASH", recordedById: admin.id },
  });
});
afterAll(() => testDb.$disconnect());

const balances = async () => Object.fromEntries((await accountBalances(testDb)).map((b) => [b.name, b.balance.toFixed(2)]));
const expense = (amount: string, accountId = bkash.id) =>
  recordExpense(testDb, admin.id, { accountId, amount, date: DAY, description: "Medicine", category: "Medicine", reference: null });
const transfer = (amount: string) =>
  recordTransfer(testDb, admin.id, { fromAccountId: bkash.id, toAccountId: bank.id, amount, date: DAY, note: null });

describe("derived balances", () => {
  it("are receipts − expenses − transfers out + transfers in, and transfers net to zero", async () => {
    await expense("1200.00");
    await transfer("2000.00");
    expect(await balances()).toEqual({ Bank: "2000.00", bKash: "1800.00" });
    expect(totalBalance(await accountBalances(testDb)).toFixed(2)).toBe("3800.00");
  });

  it("ignore voided rows", async () => {
    const e = await expense("1200.00");
    const t = await transfer("2000.00");
    await voidExpense(testDb, admin.id, e.id, "Duplicate");
    await voidTransfer(testDb, admin.id, t.id, "Wrong account");
    expect(await balances()).toEqual({ Bank: "0.00", bKash: "5000.00" });
    await expect(voidExpense(testDb, admin.id, e.id, "again")).rejects.toThrow(/already voided/);
  });
});

describe("spending", () => {
  it("cannot exceed what the account holds", async () => {
    await expect(expense("5000.01")).rejects.toThrow(/only holds ৳5000.00/);
    await expect(transfer("9000.00")).rejects.toThrow(/only holds/);
    await expect(expense("100.00", bank.id)).rejects.toThrow(/only holds ৳0.00/);
  });

  it("lets only as many simultaneous spends through as the balance covers", async () => {
    const results = await Promise.allSettled([1, 2, 3].map(() => expense("2000.00")));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    expect((await balances()).bKash).toBe("1000.00");
  });

  it("refuses transfers to the same account", async () => {
    await expect(
      recordTransfer(testDb, admin.id, { fromAccountId: bkash.id, toAccountId: bkash.id, amount: "1.00", date: DAY, note: null }),
    ).rejects.toThrow(/two different accounts/);
  });

  it("audits expenses and transfers", async () => {
    await expense("100.00");
    await transfer("100.00");
    const actions = (await testDb.auditLog.findMany({ select: { action: true } })).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["EXPENSE_RECORDED", "TRANSFER_RECORDED"]));
  });
});

describe("accounts", () => {
  it("rejects duplicate names", async () => {
    await expect(createAccount(testDb, admin.id, { name: "bKash", type: "BKASH" })).rejects.toThrow(/already exists/);
  });

  it("can only be deactivated when empty, and inactive accounts cannot spend or receive transfers", async () => {
    await expect(setAccountActive(testDb, admin.id, bkash.id, false)).rejects.toThrow(/Move the ৳5000.00/);
    await setAccountActive(testDb, admin.id, bank.id, false);
    await expect(transfer("10.00")).rejects.toThrow(/Bank is inactive/);
    await setAccountActive(testDb, admin.id, bank.id, true);
    await expect(transfer("10.00")).resolves.toBeTruthy();
  });
});
