import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { confirmDonation, donorMonths } from "@/server/services/contributions";
import { collectedByType } from "@/server/services/ledger";
import {
  applyCredit, changeReceiptAccount, deleteVoidedReceipt, rejectConfirmation, recordReceipt, type ReceiptInput, undoVerification, verifyConfirmation, voidReceipt,
} from "@/server/services/receipts";

import { makeUser, resetDb, testDb } from "./helpers/db";

const DEC = new Date(Date.UTC(2026, 11, 1));
const NOV = new Date(Date.UTC(2026, 10, 1));
const DONOR = "donor@x.test";

let admin: { id: string };
let input: (amount: string) => ReceiptInput;

beforeEach(async () => {
  await resetDb();
  admin = await makeUser({ role: "ADMIN" });
  await testDb.user.create({ data: { id: DONOR, name: "D", email: DONOR, status: "ACTIVE", defaultAmount: "1000.00" } });
  for (const period of [NOV, DEC]) {
    await testDb.monthlyContribution.create({ data: { userId: DONOR, period, expectedAmount: "1000.00" } });
  }
  const account = await testDb.fundAccount.create({ data: { name: "bKash", type: "BKASH" } });
  input = (amount) => ({ amount, accountId: account.id, receivedAt: new Date(), reference: "TRX1" });
});
afterAll(() => testDb.$disconnect());

const month = async (period: Date) => (await donorMonths(testDb, DONOR)).find((m) => m.period.getTime() === period.getTime())!;
const confirm = () => testDb.donationConfirmation.create({ data: { userId: DONOR, period: DEC } });

describe("payment channel", () => {
  it("follows the account type: bKash → BKASH, cash → CASH, anything else → BANK", async () => {
    const { receipt } = await recordReceipt(testDb, admin.id, DONOR, DEC, input("100.00"));
    expect(receipt.channel).toBe("BKASH");
    const bank = await testDb.fundAccount.create({ data: { name: "Bank", type: "BANK" } });
    const r2 = await recordReceipt(testDb, admin.id, DONOR, DEC, { ...input("100.00"), accountId: bank.id });
    expect(r2.receipt.channel).toBe("BANK");
    const cash = await testDb.fundAccount.create({ data: { name: "Cash", type: "CASH" } });
    const r3 = await recordReceipt(testDb, admin.id, DONOR, DEC, { ...input("100.00"), accountId: cash.id });
    expect(r3.receipt.channel).toBe("CASH");
  });
});

describe("collectedByType", () => {
  it("sums live receipts per account type, in total and in the month (Dhaka dates)", async () => {
    const bank = await testDb.fundAccount.create({ data: { name: "Bank", type: "BANK" } });
    const cash = await testDb.fundAccount.create({ data: { name: "Cash", type: "CASH" } });
    const at = (d: string) => new Date(`${d}T00:00:00+06:00`);
    await recordReceipt(testDb, admin.id, DONOR, NOV, { ...input("300.00"), receivedAt: at("2026-11-30") });
    await recordReceipt(testDb, admin.id, DONOR, DEC, { ...input("200.00"), receivedAt: at("2026-12-01") });
    await recordReceipt(testDb, admin.id, DONOR, DEC, { ...input("400.00"), accountId: cash.id, receivedAt: at("2026-12-05") });
    const { receipt } = await recordReceipt(testDb, admin.id, DONOR, DEC, { ...input("50.00"), accountId: bank.id, receivedAt: at("2026-12-06") });
    await voidReceipt(testDb, admin.id, receipt.id, "wrong");

    const rows = await collectedByType(testDb, DEC);
    expect(rows.map((r) => [r.type, r.total.toFixed(2), r.month.toFixed(2)])).toEqual([
      ["BKASH", "500.00", "200.00"],
      ["BANK", "0.00", "0.00"],
      ["CASH", "400.00", "400.00"],
    ]);
  });
});

describe("verifyConfirmation", () => {
  it("marks it verified, records the receipt and pays the month, atomically and audited", async () => {
    const c = await confirm();
    const { allocated, credit } = await verifyConfirmation(testDb, admin.id, c.id, input("1000.00"));
    expect([allocated.toFixed(2), credit.toFixed(2)]).toEqual(["1000.00", "0.00"]);
    expect(await month(DEC)).toMatchObject({ status: "PAID", confirmation: { status: "VERIFIED" } });
    expect(await testDb.receipt.count({ where: { confirmationId: c.id } })).toBe(1);
    expect(await testDb.auditLog.count({ where: { action: "CONFIRMATION_VERIFIED" } })).toBe(1);
  });

  it("records a partial payment", async () => {
    const c = await confirm();
    await verifyConfirmation(testDb, admin.id, c.id, input("400.00"));
    expect((await month(DEC)).status).toBe("PARTIAL");
  });

  it("caps an overpayment at what is owed and keeps the rest as credit", async () => {
    const c = await confirm();
    const { allocated, credit } = await verifyConfirmation(testDb, admin.id, c.id, input("1500.00"));
    expect([allocated.toFixed(2), credit.toFixed(2)]).toEqual(["1000.00", "500.00"]);
    expect((await month(DEC)).paid.toFixed(2)).toBe("1000.00");
  });

  it("cannot verify twice, and leaves nothing behind when it fails", async () => {
    const c = await confirm();
    await verifyConfirmation(testDb, admin.id, c.id, input("1000.00"));
    await expect(verifyConfirmation(testDb, admin.id, c.id, input("1000.00"))).rejects.toThrow(/already reviewed/);
    expect(await testDb.receipt.count()).toBe(1);
  });

  it("rolls back the status change if the receipt fails", async () => {
    const c = await confirm();
    await expect(verifyConfirmation(testDb, admin.id, c.id, { ...input("1000.00"), accountId: "missing" })).rejects.toThrow(/fund account/);
    expect((await testDb.donationConfirmation.findUniqueOrThrow({ where: { id: c.id } })).status).toBe("PENDING");
  });
});

describe("rejectConfirmation", () => {
  it("rejects with a reason so the donor can confirm again", async () => {
    const c = await confirm();
    await rejectConfirmation(testDb, admin.id, c.id, "No matching bKash transaction");
    expect((await month(DEC)).confirmation).toEqual({ status: "REJECTED", rejectReason: "No matching bKash transaction" });
    await expect(confirm()).resolves.toBeTruthy();
  });
});

describe("recordReceipt and allocation", () => {
  it("tops up a partial month and never lets the month go above what is owed", async () => {
    await recordReceipt(testDb, admin.id, DONOR, DEC, input("600.00"));
    const second = await recordReceipt(testDb, admin.id, DONOR, DEC, input("600.00"));
    expect([second.allocated.toFixed(2), second.credit.toFixed(2)]).toEqual(["400.00", "200.00"]);
    expect((await month(DEC)).paid.toFixed(2)).toBe("1000.00");
  });

  it("serializes simultaneous payments to the same month", async () => {
    await Promise.all([1, 2, 3].map(() => recordReceipt(testDb, admin.id, DONOR, DEC, input("1000.00"))));
    expect((await month(DEC)).paid.toFixed(2)).toBe("1000.00");
    const allocations = await testDb.receiptAllocation.aggregate({ _sum: { amount: true } });
    expect(allocations._sum.amount?.toFixed(2)).toBe("1000.00");
  });

  it("is blocked while the donor has a confirmation waiting for that month, to prevent a double entry", async () => {
    const c = await confirm(); // PENDING for DEC
    await expect(recordReceipt(testDb, admin.id, DONOR, DEC, input("1000.00"))).rejects.toThrow(
      /already confirmed December 2026. Verify or reject it on the Confirmations page/,
    );
    expect((await month(DEC)).paid.toFixed(2)).toBe("0.00");
    expect(await testDb.receipt.count()).toBe(0);

    // Another month is fine.
    await recordReceipt(testDb, admin.id, DONOR, NOV, input("1000.00"));
    expect((await month(NOV)).status).toBe("PAID");

    // Once the confirmation is rejected, the payment can be added.
    await rejectConfirmation(testDb, admin.id, c.id, "Not received");
    await recordReceipt(testDb, admin.id, DONOR, DEC, input("1000.00"));
    expect((await month(DEC)).status).toBe("PAID");
  });

  it("applying credit to a month with a waiting confirmation is blocked too", async () => {
    const { receipt } = await recordReceipt(testDb, admin.id, DONOR, NOV, input("1500.00"));
    await confirm(); // PENDING for DEC
    await expect(applyCredit(testDb, admin.id, receipt.id, DEC)).rejects.toThrow(/already confirmed December 2026/);
    expect((await month(DEC)).paid.toFixed(2)).toBe("0.00");
  });

  it("refuses months without an obligation", async () => {
    await expect(recordReceipt(testDb, admin.id, DONOR, new Date(Date.UTC(2026, 0, 1)), input("10.00"))).rejects.toThrow(/no obligation/);
  });

  it("applies leftover credit to another month", async () => {
    const { receipt } = await recordReceipt(testDb, admin.id, DONOR, DEC, input("1500.00"));
    expect((await applyCredit(testDb, admin.id, receipt.id, NOV)).toFixed(2)).toBe("500.00");
    expect((await month(NOV))).toMatchObject({ status: "PARTIAL" });
    await expect(applyCredit(testDb, admin.id, receipt.id, NOV)).rejects.toThrow(/no unallocated credit/);
  });
});

describe("voidReceipt", () => {
  it("makes the month unpaid again, and the corrected receipt can be recorded for the same confirmation", async () => {
    const c = await confirm();
    const { receipt } = await verifyConfirmation(testDb, admin.id, c.id, input("10000.00"));
    await voidReceipt(testDb, admin.id, receipt.id, "Typo: 10000 instead of 1000");
    expect((await month(DEC)).status).toBe("UNPAID");
    await expect(voidReceipt(testDb, admin.id, receipt.id, "again")).rejects.toThrow(/already voided/);

    await recordReceipt(testDb, admin.id, DONOR, DEC, input("1000.00"));
    expect((await month(DEC)).status).toBe("PAID");
    expect(await testDb.auditLog.count({ where: { action: "VERIFICATION_UNDONE", reason: { contains: "Typo" } } })).toBe(1);
  });

  it("of a receipt not from a confirmation just voids it", async () => {
    const { receipt } = await recordReceipt(testDb, admin.id, DONOR, DEC, input("1000.00"));
    await voidReceipt(testDb, admin.id, receipt.id, "Wrong donor");
    expect((await month(DEC)).status).toBe("UNPAID");
    expect(await testDb.auditLog.count({ where: { action: "RECEIPT_VOIDED" } })).toBe(1);
  });
});

describe("undoVerification", () => {
  it("voids the receipt, marks the confirmation not accepted with the reason, and lets the donor confirm again", async () => {
    const c = await confirm();
    const { receipt } = await verifyConfirmation(testDb, admin.id, c.id, input("1000.00"));
    expect((await month(DEC)).status).toBe("PAID");

    await undoVerification(testDb, admin.id, c.id, "Payment not received");
    const dec = await month(DEC);
    expect(dec.status).toBe("UNPAID");
    expect(dec.confirmation).toEqual({ status: "REJECTED", rejectReason: "Payment not received" });
    expect(await testDb.receipt.findUnique({ where: { id: receipt.id } })).toMatchObject({ voidReason: "Verification undone: Payment not received" });
    expect(await testDb.auditLog.count({ where: { action: "VERIFICATION_UNDONE" } })).toBe(1);

    await expect(confirm()).resolves.toBeTruthy(); // the donor can confirm again
    await expect(undoVerification(testDb, admin.id, c.id, "again")).rejects.toThrow(/not verified/);
  });

  it("refuses a confirmation that is still pending", async () => {
    const c = await confirm();
    await expect(undoVerification(testDb, admin.id, c.id, "oops")).rejects.toThrow(/not verified/);
  });
});

describe("deleteVoidedReceipt", () => {
  it("deletes only a voided receipt, with its allocations, and audits it", async () => {
    const { receipt } = await recordReceipt(testDb, admin.id, DONOR, DEC, input("600.00"));
    await expect(deleteVoidedReceipt(testDb, admin.id, receipt.id)).rejects.toThrow(/Void it first/);
    expect((await month(DEC)).paid.toFixed(2)).toBe("600.00");

    await voidReceipt(testDb, admin.id, receipt.id, "Wrong donor");
    await deleteVoidedReceipt(testDb, admin.id, receipt.id);
    expect(await testDb.receipt.findUnique({ where: { id: receipt.id } })).toBeNull();
    expect(await testDb.receiptAllocation.count({ where: { receiptId: receipt.id } })).toBe(0);
    expect((await month(DEC)).paid.toFixed(2)).toBe("0.00");
    expect(await testDb.auditLog.findFirst({ where: { action: "RECEIPT_DELETED", entityId: receipt.id } })).toMatchObject({
      actorId: admin.id, after: { amount: "600.00", voidReason: "Wrong donor" },
    });
    await expect(deleteVoidedReceipt(testDb, admin.id, receipt.id)).rejects.toThrow(/not found/);
  });

  it("the database still refuses to delete a live receipt or its allocations directly", async () => {
    const { receipt } = await recordReceipt(testDb, admin.id, DONOR, DEC, input("600.00"));
    await expect(testDb.receiptAllocation.deleteMany({ where: { receiptId: receipt.id } })).rejects.toThrow(/append-only/);
    await expect(testDb.receipt.delete({ where: { id: receipt.id } })).rejects.toThrow(/void them instead/);
  });
});

describe("paying the rest after a part payment", () => {
  const IN_DEC = new Date("2026-12-15T06:00:00Z");

  it("lets the donor confirm again for the rest, one waiting confirmation at a time", async () => {
    const first = await confirmDonation(testDb, DONOR, IN_DEC);
    await verifyConfirmation(testDb, admin.id, first.id, input("400.00"));
    expect(await month(DEC)).toMatchObject({ status: "PARTIAL", confirmation: { status: "VERIFIED" } });

    const second = await confirmDonation(testDb, DONOR, IN_DEC); // for the remaining 600
    expect((await month(DEC)).confirmation?.status).toBe("PENDING");
    await expect(confirmDonation(testDb, DONOR, IN_DEC)).rejects.toThrow(/already confirmed/);

    await verifyConfirmation(testDb, admin.id, second.id, input("600.00"));
    expect(await month(DEC)).toMatchObject({ status: "PAID" });
    await expect(confirmDonation(testDb, DONOR, IN_DEC)).rejects.toThrow(/already fully paid/);
  });

  it("undoing the second verification leaves the first one in place", async () => {
    const first = await confirmDonation(testDb, DONOR, IN_DEC);
    await verifyConfirmation(testDb, admin.id, first.id, input("400.00"));
    const second = await confirmDonation(testDb, DONOR, IN_DEC);
    await verifyConfirmation(testDb, admin.id, second.id, input("600.00"));

    await undoVerification(testDb, admin.id, second.id, "Second payment not received");
    expect(await month(DEC)).toMatchObject({ status: "PARTIAL" });
    expect((await month(DEC)).paid.toFixed(2)).toBe("400.00");
  });
});

describe("changeReceiptAccount", () => {
  const newBank = (active = true) => testDb.fundAccount.create({ data: { name: "Bank", type: "BANK", active } });
  const live = () => testDb.receipt.findMany({ where: { voidedAt: null }, include: { allocations: true } });

  it("moves the payment; the month stays paid, credit is kept and the confirmation stays verified", async () => {
    const bank = await newBank();
    const c = await confirm();
    const { receipt: old } = await verifyConfirmation(testDb, admin.id, c.id, input("1300.00"));
    await changeReceiptAccount(testDb, admin.id, old.id, bank.id);

    const rows = await live();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      accountId: bank.id, channel: "BANK", confirmationId: c.id, reference: "TRX1", receivedAt: old.receivedAt, userId: DONOR,
    });
    expect([rows[0].amount.toFixed(2), rows[0].allocations.map((a) => a.amount.toFixed(2))]).toEqual(["1300.00", ["1000.00"]]);
    expect((await month(DEC)).status).toBe("PAID");
    expect((await testDb.donationConfirmation.findUniqueOrThrow({ where: { id: c.id } })).status).toBe("VERIFIED");
    expect((await testDb.receipt.findUniqueOrThrow({ where: { id: old.id } })).voidReason).toBe("Account changed to Bank");
    expect(await testDb.auditLog.count({ where: { action: "RECEIPT_ACCOUNT_CHANGED", entityId: rows[0].id } })).toBe(1);

    // Undoing the verification afterwards still removes the money.
    await undoVerification(testDb, admin.id, c.id, "not received");
    expect(await live()).toEqual([]);
  });

  it("keeps an 'amount varies' month as it was, and credit applied to other months", async () => {
    const bank = await newBank();
    await testDb.monthlyContribution.update({ where: { userId_period: { userId: DONOR, period: NOV } }, data: { amountVaries: true, expectedAmount: "0.00" } });
    const { receipt } = await recordReceipt(testDb, admin.id, DONOR, DEC, input("1700.00"));
    await applyCredit(testDb, admin.id, receipt.id, NOV);
    await changeReceiptAccount(testDb, admin.id, receipt.id, bank.id);
    const months = await testDb.monthlyContribution.findMany({ where: { userId: DONOR }, orderBy: { period: "asc" } });
    expect(months.map((m) => m.expectedAmount.toFixed(2))).toEqual(["700.00", "1000.00"]);
    expect([(await month(NOV)).status, (await month(DEC)).status]).toEqual(["PAID", "PAID"]);
  });

  it("refuses the same account, an inactive one and a voided receipt, changing nothing", async () => {
    const bank = await newBank(false);
    const { receipt } = await recordReceipt(testDb, admin.id, DONOR, DEC, input("500.00"));
    await expect(changeReceiptAccount(testDb, admin.id, receipt.id, receipt.accountId)).rejects.toThrow(/already in that account/);
    await expect(changeReceiptAccount(testDb, admin.id, receipt.id, bank.id)).rejects.toThrow(/active fund account/);
    expect((await live()).map((r) => r.id)).toEqual([receipt.id]);
    await voidReceipt(testDb, admin.id, receipt.id, "wrong");
    await testDb.fundAccount.update({ where: { id: bank.id }, data: { active: true } });
    await expect(changeReceiptAccount(testDb, admin.id, receipt.id, bank.id)).rejects.toThrow(/already voided/);
  });

  it("two changes at once count the money only once", async () => {
    const bank = await newBank();
    const { receipt } = await recordReceipt(testDb, admin.id, DONOR, DEC, input("500.00"));
    const results = await Promise.allSettled([1, 2].map(() => changeReceiptAccount(testDb, admin.id, receipt.id, bank.id)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await live()).toHaveLength(1);
  });
});
