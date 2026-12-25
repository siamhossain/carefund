import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { currentPeriod } from "@/lib/period";
import { cancelConfirmation, confirmDonation, donorMonths, generateMonth } from "@/server/services/contributions";

import { makeUser, resetDb, testDb } from "./helpers/db";

const DEC = new Date(Date.UTC(2026, 11, 1));
const NOV = new Date(Date.UTC(2026, 10, 1));

beforeEach(resetDb);
afterAll(() => testDb.$disconnect());

async function donor(email: string, data: Record<string, unknown> = {}) {
  return testDb.user.create({
    data: {
      id: email, name: email, email, status: "ACTIVE", defaultAmount: "1000.00",
      approvedAt: new Date("2026-10-05T00:00:00Z"), ...data,
    },
  });
}

describe("generateMonth", () => {
  it("creates one obligation per active donor with a snapshot of their amount, idempotently", async () => {
    await donor("a@x.test");
    await donor("b@x.test", { defaultAmount: "500.00" });
    await donor("pending@x.test", { status: "PENDING_APPROVAL", approvedAt: null });
    await donor("inactive@x.test", { status: "INACTIVE" });
    await makeUser({ role: "ADMIN" });

    expect(await generateMonth(testDb, { period: DEC })).toBe(2);
    expect(await generateMonth(testDb, { period: DEC })).toBe(0);

    const rows = await testDb.monthlyContribution.findMany({ orderBy: { userId: "asc" } });
    expect(rows.map((r) => [r.userId, r.expectedAmount.toString()])).toEqual([["a@x.test", "1000"], ["b@x.test", "500"]]);
    expect(await testDb.auditLog.count({ where: { action: "MONTH_GENERATED" } })).toBe(1);
  });

  it("starts obligations from the approval month in Asia/Dhaka, never earlier", async () => {
    // 2026-11-30 19:00 UTC is already 1 December in Dhaka.
    await donor("late@x.test", { approvedAt: new Date("2026-11-30T19:00:00Z") });
    expect(await generateMonth(testDb, { period: NOV })).toBe(0);
    expect(await generateMonth(testDb, { period: DEC })).toBe(1);
  });

  it("keeps the snapshot when the default amount changes later", async () => {
    await donor("a@x.test");
    await generateMonth(testDb, { period: NOV });
    await testDb.user.update({ where: { id: "a@x.test" }, data: { defaultAmount: "2000.00" } });
    await generateMonth(testDb, { period: DEC });
    const months = await donorMonths(testDb, "a@x.test");
    expect(months.map((m) => m.expected.toString())).toEqual(["2000", "1000"]);
  });
});

describe("donorMonths", () => {
  it("computes paid from non-voided receipts only, and the payment status", async () => {
    const admin = await makeUser({ role: "ADMIN" });
    await donor("a@x.test");
    await generateMonth(testDb, { period: DEC });
    const c = await testDb.monthlyContribution.findFirstOrThrow();
    const account = await testDb.fundAccount.create({ data: { name: "bKash", type: "BKASH" } });
    const receipt = (amount: string) =>
      testDb.receipt.create({
        data: { userId: "a@x.test", accountId: account.id, amount, receivedAt: new Date(), channel: "BKASH", recordedById: admin.id },
      });

    expect((await donorMonths(testDb, "a@x.test"))[0].status).toBe("UNPAID");

    const voided = await receipt("1000.00");
    await testDb.receiptAllocation.create({ data: { receiptId: voided.id, contributionId: c.id, amount: "1000.00" } });
    await testDb.receipt.update({ where: { id: voided.id }, data: { voidedAt: new Date(), voidedById: admin.id, voidReason: "typo" } });
    expect((await donorMonths(testDb, "a@x.test"))[0]).toMatchObject({ status: "UNPAID" });

    const part = await receipt("400.00");
    await testDb.receiptAllocation.create({ data: { receiptId: part.id, contributionId: c.id, amount: "400.00" } });
    const [month] = await donorMonths(testDb, "a@x.test");
    expect(month.status).toBe("PARTIAL");
    expect(month.paid.toString()).toBe("400");

    const rest = await receipt("600.00");
    await testDb.receiptAllocation.create({ data: { receiptId: rest.id, contributionId: c.id, amount: "600.00" } });
    expect((await donorMonths(testDb, "a@x.test"))[0].status).toBe("PAID");
  });
});

describe("confirmDonation", () => {
  it("creates a pending confirmation for the current month (generating it if needed), audited", async () => {
    await donor("a@x.test", { approvedAt: new Date("2026-01-01T00:00:00Z") });
    await confirmDonation(testDb, "a@x.test");
    const [month] = await donorMonths(testDb, "a@x.test");
    expect(month.period).toEqual(currentPeriod());
    expect(month.confirmation).toEqual({ status: "PENDING", rejectReason: null });
    expect(await testDb.auditLog.count({ where: { action: "DONATION_CONFIRMED", actorId: "a@x.test" } })).toBe(1);
  });

  it("refuses a second confirmation while one is pending", async () => {
    await donor("a@x.test", { approvedAt: new Date("2026-01-01T00:00:00Z") });
    await confirmDonation(testDb, "a@x.test");
    await expect(confirmDonation(testDb, "a@x.test")).rejects.toThrow(/already confirmed/);
  });

  it("allows resubmitting after a rejection and shows the newest confirmation", async () => {
    const admin = await makeUser({ role: "ADMIN" });
    await donor("a@x.test", { approvedAt: new Date("2026-01-01T00:00:00Z") });
    const first = await confirmDonation(testDb, "a@x.test");
    await testDb.donationConfirmation.update({
      where: { id: first.id },
      data: { status: "REJECTED", rejectReason: "No matching transaction", reviewedAt: new Date(), reviewedById: admin.id },
    });
    expect((await donorMonths(testDb, "a@x.test"))[0].confirmation?.status).toBe("REJECTED");

    await confirmDonation(testDb, "a@x.test");
    expect((await donorMonths(testDb, "a@x.test"))[0].confirmation?.status).toBe("PENDING");
    expect(await testDb.donationConfirmation.count()).toBe(2);
  });
});

describe("cancelConfirmation", () => {
  it("removes the donor's pending confirmation, audited, so they can confirm again", async () => {
    await donor("a@x.test", { approvedAt: new Date("2026-01-01T00:00:00Z") });
    await confirmDonation(testDb, "a@x.test");
    await cancelConfirmation(testDb, "a@x.test");
    expect((await donorMonths(testDb, "a@x.test"))[0].confirmation).toBeNull();
    expect(await testDb.auditLog.count({ where: { action: "DONATION_CONFIRMATION_CANCELLED", actorId: "a@x.test" } })).toBe(1);
    await expect(confirmDonation(testDb, "a@x.test")).resolves.toBeTruthy();
  });

  it("refuses once the admin has reviewed it", async () => {
    await donor("a@x.test", { approvedAt: new Date("2026-01-01T00:00:00Z") });
    await donor("admin@x.test");
    const c = await confirmDonation(testDb, "a@x.test");
    await testDb.donationConfirmation.update({
      where: { id: c.id },
      data: { status: "REJECTED", rejectReason: "No payment found", reviewedAt: new Date(), reviewedById: "admin@x.test" },
    });
    await expect(cancelConfirmation(testDb, "a@x.test")).rejects.toThrow(/Already checked/);
    expect(await testDb.donationConfirmation.count()).toBe(1);
  });

  it("only touches the donor's own confirmation", async () => {
    await donor("a@x.test", { approvedAt: new Date("2026-01-01T00:00:00Z") });
    await donor("b@x.test", { approvedAt: new Date("2026-01-01T00:00:00Z") });
    await confirmDonation(testDb, "a@x.test");
    await expect(cancelConfirmation(testDb, "b@x.test")).rejects.toThrow(/Already checked/);
    expect(await testDb.donationConfirmation.count({ where: { userId: "a@x.test", status: "PENDING" } })).toBe(1);
  });
});
