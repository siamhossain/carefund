import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { DEC_2026, makeUser, resetDb, testDb } from "./helpers/db";

let admin: { id: string };
let donor: { id: string };
let accountId: string;

beforeEach(async () => {
  await resetDb();
  admin = await makeUser({ role: "ADMIN" });
  donor = await makeUser();
  accountId = (await testDb.fundAccount.create({ data: { name: "bKash", type: "BKASH" } })).id;
});

afterAll(() => testDb.$disconnect());

const receipt = (amount: string, extra: Record<string, unknown> = {}) =>
  testDb.receipt.create({
    data: { userId: donor.id, accountId, amount, receivedAt: new Date(), channel: "BKASH", recordedById: admin.id, ...extra },
  });

const voidFields = () => ({ voidedAt: new Date(), voidedById: admin.id, voidReason: "test" });

describe("donation confirmations", () => {
  it("allow only one live confirmation per donor per month", async () => {
    await testDb.donationConfirmation.create({ data: { userId: donor.id, period: DEC_2026 } });
    await expect(testDb.donationConfirmation.create({ data: { userId: donor.id, period: DEC_2026 } })).rejects.toThrow();
  });

  it("allow resubmission after a rejection, keeping the rejected row", async () => {
    await testDb.donationConfirmation.create({
      data: { userId: donor.id, period: DEC_2026, status: "REJECTED", rejectReason: "no match", reviewedAt: new Date(), reviewedById: admin.id },
    });
    await testDb.donationConfirmation.create({ data: { userId: donor.id, period: DEC_2026 } });
    expect(await testDb.donationConfirmation.count({ where: { userId: donor.id } })).toBe(2);
  });

  it("require a reason to reject", async () => {
    await expect(
      testDb.donationConfirmation.create({
        data: { userId: donor.id, period: DEC_2026, status: "REJECTED", reviewedAt: new Date(), reviewedById: admin.id },
      }),
    ).rejects.toThrow(/DonationConfirmation_reject_reason/);
  });

  it("reject periods that are not the first of a month", async () => {
    await expect(
      testDb.donationConfirmation.create({ data: { userId: donor.id, period: new Date(Date.UTC(2026, 11, 15)) } }),
    ).rejects.toThrow(/first_of_month/);
  });
});

describe("receipts", () => {
  it("reject zero or negative amounts", async () => {
    await expect(receipt("0.00")).rejects.toThrow(/Receipt_amount_positive/);
    await expect(receipt("-5.00")).rejects.toThrow(/Receipt_amount_positive/);
  });

  it("cannot be deleted", async () => {
    const r = await receipt("100.00");
    await expect(testDb.receipt.delete({ where: { id: r.id } })).rejects.toThrow(/cannot be deleted/);
  });

  it("cannot have their amount edited", async () => {
    const r = await receipt("100.00");
    await expect(testDb.receipt.update({ where: { id: r.id }, data: { amount: "90.00" } })).rejects.toThrow(/immutable/);
  });

  it("can be voided once, with actor and reason, and never changed after", async () => {
    const r = await receipt("100.00");
    await testDb.receipt.update({ where: { id: r.id }, data: voidFields() });
    await expect(
      testDb.receipt.update({ where: { id: r.id }, data: { voidedAt: null, voidedById: null, voidReason: null } }),
    ).rejects.toThrow(/already voided/);
  });

  it("cannot be voided without a reason (blank or missing)", async () => {
    const r = await receipt("100.00");
    await expect(
      testDb.receipt.update({ where: { id: r.id }, data: { ...voidFields(), voidReason: "  " } }),
    ).rejects.toThrow(/Receipt_void_fields/);
    await expect(
      testDb.receipt.update({ where: { id: r.id }, data: { ...voidFields(), voidReason: null } }),
    ).rejects.toThrow(/Receipt_void_fields/);
  });

  it("back a confirmation at most once unless voided", async () => {
    const c = await testDb.donationConfirmation.create({
      data: { userId: donor.id, period: DEC_2026, status: "VERIFIED", reviewedAt: new Date(), reviewedById: admin.id },
    });
    const first = await receipt("100.00", { confirmationId: c.id });
    await expect(receipt("100.00", { confirmationId: c.id })).rejects.toThrow();
    await testDb.receipt.update({ where: { id: first.id }, data: voidFields() });
    await expect(receipt("100.00", { confirmationId: c.id })).resolves.toBeTruthy();
  });
});

describe("allocations", () => {
  async function contribution(expected = "1000.00") {
    return testDb.monthlyContribution.create({ data: { userId: donor.id, period: DEC_2026, expectedAmount: expected } });
  }

  it("never exceed the receipt amount in total", async () => {
    const r = await receipt("500.00");
    const c1 = await contribution();
    const c2 = await testDb.monthlyContribution.create({
      data: { userId: donor.id, period: new Date(Date.UTC(2026, 10, 1)), expectedAmount: "1000.00" },
    });
    await testDb.receiptAllocation.create({ data: { receiptId: r.id, contributionId: c1.id, amount: "300.00" } });
    await expect(
      testDb.receiptAllocation.create({ data: { receiptId: r.id, contributionId: c2.id, amount: "200.01" } }),
    ).rejects.toThrow(/exceed receipt/);
    await expect(
      testDb.receiptAllocation.create({ data: { receiptId: r.id, contributionId: c2.id, amount: "200.00" } }),
    ).resolves.toBeTruthy();
  });

  it("cannot come from a voided receipt", async () => {
    const r = await receipt("500.00");
    await testDb.receipt.update({ where: { id: r.id }, data: voidFields() });
    const c = await contribution();
    await expect(
      testDb.receiptAllocation.create({ data: { receiptId: r.id, contributionId: c.id, amount: "100.00" } }),
    ).rejects.toThrow(/voided receipt/);
  });

  it("are append-only", async () => {
    const r = await receipt("500.00");
    const c = await contribution();
    const a = await testDb.receiptAllocation.create({ data: { receiptId: r.id, contributionId: c.id, amount: "100.00" } });
    await expect(testDb.receiptAllocation.update({ where: { id: a.id }, data: { amount: "50.00" } })).rejects.toThrow(/append-only/);
    await expect(testDb.receiptAllocation.delete({ where: { id: a.id } })).rejects.toThrow(/append-only/);
  });
});

describe("contributions", () => {
  it("are unique per donor per month", async () => {
    await testDb.monthlyContribution.create({ data: { userId: donor.id, period: DEC_2026, expectedAmount: "1000.00" } });
    await expect(
      testDb.monthlyContribution.create({ data: { userId: donor.id, period: DEC_2026, expectedAmount: "1000.00" } }),
    ).rejects.toThrow();
  });

  it("make createMany with skipDuplicates idempotent", async () => {
    const rows = [{ userId: donor.id, period: DEC_2026, expectedAmount: "1000.00" }];
    await testDb.monthlyContribution.createMany({ data: rows, skipDuplicates: true });
    const again = await testDb.monthlyContribution.createMany({ data: rows, skipDuplicates: true });
    expect(again.count).toBe(0);
  });
});

describe("expenses, transfers and audit log", () => {
  it("expenses can be deleted but never edited", async () => {
    const e = await testDb.expense.create({
      data: { accountId, amount: "10.00", date: DEC_2026, description: "x", category: "Medicine", recordedById: admin.id },
    });
    await expect(testDb.expense.update({ where: { id: e.id }, data: { amount: "20.00" } })).rejects.toThrow(/cannot be changed/);
    await testDb.expense.delete({ where: { id: e.id } });
    expect(await testDb.expense.count()).toBe(0);
  });

  it("transfers must move between different accounts", async () => {
    await expect(
      testDb.transfer.create({ data: { fromAccountId: accountId, toAccountId: accountId, amount: "10.00", date: DEC_2026, recordedById: admin.id } }),
    ).rejects.toThrow(/Transfer_accounts_differ/);
  });

  it("audit log is append-only", async () => {
    const log = await testDb.auditLog.create({ data: { actorId: admin.id, action: "TEST", entityType: "User", entityId: donor.id } });
    await expect(testDb.auditLog.update({ where: { id: log.id }, data: { reason: "edited" } })).rejects.toThrow(/append-only/);
    await expect(testDb.auditLog.delete({ where: { id: log.id } })).rejects.toThrow(/append-only/);
  });
});
