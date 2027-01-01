import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { accountCollections, createAccount, deleteAccount, deleteExpense, recordExpense, setAccountActive, totalCollected, updateAccount } from "@/server/services/ledger";

import { makeUser, resetDb, testDb } from "./helpers/db";

const DAY = new Date(Date.UTC(2026, 11, 10));
let admin: { id: string };
let donor: { id: string };
let bkash: { id: string };
let bank: { id: string };

beforeEach(async () => {
  await resetDb();
  admin = await makeUser({ role: "ADMIN" });
  donor = await makeUser();
  bkash = await createAccount(testDb, admin.id, { name: "bKash", type: "BKASH" });
  bank = await createAccount(testDb, admin.id, { name: "Bank", type: "BANK" });
  await receipt(bkash.id, "5000.00");
});
afterAll(() => testDb.$disconnect());

const receipt = (accountId: string, amount: string, voided = false) =>
  testDb.receipt.create({
    data: {
      userId: donor.id, accountId, amount, receivedAt: DAY, channel: "BKASH", recordedById: admin.id,
      ...(voided ? { voidedAt: new Date(), voidedById: admin.id, voidReason: "Duplicate" } : {}),
    },
  });
const collected = async () => Object.fromEntries((await accountCollections(testDb)).map((a) => [a.name, a.collected.toFixed(2)]));
const expense = (amount: string) =>
  recordExpense(testDb, admin.id, { amount, date: DAY, description: "Medicine", category: "Medicine", reference: null });

describe("account collections", () => {
  it("show money received into each account, ignoring voided receipts", async () => {
    await receipt(bank.id, "1500.00");
    await receipt(bank.id, "999.00", true);
    expect(await collected()).toEqual({ Bank: "1500.00", bKash: "5000.00" });
    expect(totalCollected(await accountCollections(testDb)).toFixed(2)).toBe("6500.00");
  });

  it("are not reduced by expenses", async () => {
    await expense("1200.00");
    expect(await collected()).toEqual({ Bank: "0.00", bKash: "5000.00" });
  });
});

describe("expenses", () => {
  it("are paid from the fund as a whole: no account and no balance check", async () => {
    const e = await expense("9000.00");
    expect(e.accountId).toBeNull();
  });

  it("can be deleted once, and the audit log keeps what was deleted", async () => {
    const e = await expense("100.00");
    await deleteExpense(testDb, admin.id, e.id);
    expect(await testDb.expense.count()).toBe(0);
    await expect(deleteExpense(testDb, admin.id, e.id)).rejects.toThrow(/not found/);
    const log = await testDb.auditLog.findFirst({ where: { action: "EXPENSE_DELETED" } });
    expect(log).toMatchObject({ entityId: e.id, after: expect.objectContaining({ amount: "100.00", description: "Medicine" }) });
  });
});

describe("accounts", () => {
  it("rejects duplicate names", async () => {
    await expect(createAccount(testDb, admin.id, { name: "bKash", type: "BKASH" })).rejects.toThrow(/already exists/);
  });

  it("can be deactivated and reactivated at any time, keeping their history", async () => {
    await setAccountActive(testDb, admin.id, bkash.id, false);
    expect((await accountCollections(testDb)).find((a) => a.name === "bKash")).toMatchObject({ active: false });
    expect((await collected()).bKash).toBe("5000.00");
    await setAccountActive(testDb, admin.id, bkash.id, true);
    expect((await accountCollections(testDb)).find((a) => a.name === "bKash")).toMatchObject({ active: true });
  });

  it("can be deleted only while unused, and the deletion is audited", async () => {
    const used = Object.fromEntries((await accountCollections(testDb)).map((a) => [a.name, a.used]));
    expect(used).toEqual({ Bank: false, bKash: true });

    await expect(deleteAccount(testDb, admin.id, bkash.id)).rejects.toThrow(/Deactivate it instead/);
    await deleteAccount(testDb, admin.id, bank.id);
    expect(await collected()).toEqual({ bKash: "5000.00" });
    expect(await testDb.auditLog.findFirst({ where: { action: "ACCOUNT_DELETED", entityId: bank.id } })).toMatchObject({
      actorId: admin.id, after: { name: "Bank", type: "BANK" },
    });
    await expect(deleteAccount(testDb, admin.id, bank.id)).rejects.toThrow(/not found/);
  });

  it("a voided receipt still counts as use", async () => {
    await receipt(bank.id, "10.00", true);
    await expect(deleteAccount(testDb, admin.id, bank.id)).rejects.toThrow(/Deactivate it instead/);
  });
});

describe("updateAccount", () => {
  const accountAudits = () => testDb.auditLog.findMany({ where: { action: "ACCOUNT_UPDATED" } });

  it("changes the name and type, audited with the old values", async () => {
    await updateAccount(testDb, admin.id, bank.id, { name: "Cash box", type: "CASH" });
    expect(await testDb.fundAccount.findUnique({ where: { id: bank.id } })).toMatchObject({ name: "Cash box", type: "CASH", active: true });
    expect(await accountAudits()).toMatchObject([{ before: { name: "Bank", type: "BANK" }, after: { name: "Cash box", type: "CASH" } }]);
  });

  it("refuses a name another account has, and a missing account", async () => {
    await expect(updateAccount(testDb, admin.id, bank.id, { name: "bKash", type: "BANK" })).rejects.toThrow(/already exists/);
    await expect(updateAccount(testDb, admin.id, "nope", { name: "New", type: "BANK" })).rejects.toThrow(/not found/);
    expect(await accountAudits()).toEqual([]);
  });

  it("records nothing when nothing changed", async () => {
    await updateAccount(testDb, admin.id, bank.id, { name: "Bank", type: "BANK" });
    expect(await accountAudits()).toEqual([]);
  });

  it("keeps the money of an account that already has payments", async () => {
    await testDb.receipt.create({
      data: { userId: (await makeUser()).id, accountId: bank.id, amount: "500.00", channel: "BANK", receivedAt: new Date(), recordedById: admin.id },
    });
    await updateAccount(testDb, admin.id, bank.id, { name: "City Bank", type: "OTHER" });
    const row = (await accountCollections(testDb)).find((a) => a.id === bank.id)!;
    expect([row.name, row.type, row.collected.toFixed(2)]).toEqual(["City Bank", "OTHER", "500.00"]);
  });
});
