import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { donorMonths } from "@/server/services/contributions";
import {
  applyCredit, rejectConfirmation, recordReceipt, type ReceiptInput, undoVerification, verifyConfirmation, voidReceipt,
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
  it("follows the account type: bKash account → BKASH, anything else → BANK", async () => {
    const { receipt } = await recordReceipt(testDb, admin.id, DONOR, DEC, input("100.00"));
    expect(receipt.channel).toBe("BKASH");
    const bank = await testDb.fundAccount.create({ data: { name: "Bank", type: "BANK" } });
    const r2 = await recordReceipt(testDb, admin.id, DONOR, DEC, { ...input("100.00"), accountId: bank.id });
    expect(r2.receipt.channel).toBe("BANK");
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
