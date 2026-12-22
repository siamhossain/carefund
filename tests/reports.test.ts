import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { recordReceipt } from "@/server/services/receipts";
import { monthReport, overrideExpected, rangeReport } from "@/server/services/reports";

import { makeUser, resetDb, testDb } from "./helpers/db";

const DEC = new Date(Date.UTC(2026, 11, 1));
let admin: { id: string };
let accountId: string;

beforeEach(async () => {
  await resetDb();
  admin = await makeUser({ role: "ADMIN" });
  accountId = (await testDb.fundAccount.create({ data: { name: "bKash", type: "BKASH" } })).id;
  for (const [id, amount] of [["a", "1000.00"], ["b", "500.00"], ["c", "800.00"]]) {
    await testDb.user.create({ data: { id, name: id.toUpperCase(), email: `${id}@x.test`, status: "ACTIVE", defaultAmount: amount } });
    await testDb.monthlyContribution.create({ data: { userId: id, period: DEC, expectedAmount: amount } });
  }
});
afterAll(() => testDb.$disconnect());

const pay = (userId: string, amount: string, receivedAt: Date) =>
  recordReceipt(testDb, admin.id, userId, DEC, { amount, accountId, channel: "BKASH", receivedAt, reference: null });

describe("monthReport", () => {
  it("totals what is due, paid and outstanding, with status counts", async () => {
    await pay("a", "1000.00", new Date());
    await pay("b", "200.00", new Date());
    const { totals, counts, rows } = await monthReport(testDb, DEC);
    expect([totals.expected, totals.paid, totals.outstanding].map((d) => d.toFixed(2))).toEqual(["2300.00", "1200.00", "1100.00"]);
    expect(counts).toEqual({ PAID: 1, PARTIAL: 1, UNPAID: 1 });
    expect(rows.map((r) => r.donor)).toEqual(["A", "B", "C"]);
  });
});

describe("overrideExpected", () => {
  it("waives a month to 0 (counted as paid), audited with before and after", async () => {
    const c = await testDb.monthlyContribution.findFirstOrThrow({ where: { userId: "c" } });
    await overrideExpected(testDb, admin.id, c.id, "0.00", "Hardship waiver");
    const row = (await monthReport(testDb, DEC)).rows.find((r) => r.donor === "C")!;
    expect(row).toMatchObject({ status: "PAID", overrideReason: "Hardship waiver" });
    expect(await testDb.auditLog.findFirst({ where: { action: "CONTRIBUTION_OVERRIDDEN" } })).toMatchObject({
      before: { expectedAmount: "800.00" }, after: { expectedAmount: "0.00" },
    });
  });

  it("refuses to go below what is already paid", async () => {
    await pay("a", "600.00", new Date());
    const c = await testDb.monthlyContribution.findFirstOrThrow({ where: { userId: "a" } });
    await expect(overrideExpected(testDb, admin.id, c.id, "500.00", "Reduce")).rejects.toThrow(/already paid/);
    await expect(overrideExpected(testDb, admin.id, c.id, "600.00", "Reduce")).resolves.toBeUndefined();
  });
});

describe("rangeReport", () => {
  it("uses Asia/Dhaka day boundaries and ignores voided rows", async () => {
    await pay("a", "1000.00", new Date("2026-12-01T00:00:00+06:00")); // first moment of 1 Dec in Dhaka
    await pay("b", "500.00", new Date("2026-11-30T23:59:00+06:00")); // still November in Dhaka
    const voided = await pay("c", "800.00", new Date("2026-12-05T00:00:00+06:00"));
    await testDb.receipt.update({ where: { id: voided.receipt.id }, data: { voidedAt: new Date(), voidedById: admin.id, voidReason: "x" } });
    await testDb.expense.create({
      data: { accountId, amount: "300.00", date: new Date("2026-12-31T00:00:00Z"), description: "Meds", category: "Medicine", recordedById: admin.id },
    });

    const r = await rangeReport(testDb, "2026-12-01", "2026-12-31");
    expect([r.totals.in, r.totals.out, r.totals.net].map((d) => d.toFixed(2))).toEqual(["1000.00", "300.00", "700.00"]);
    expect(r.byCategory.map(([k, v]) => [k, v.toFixed(2)])).toEqual([["Medicine", "300.00"]]);
  });
});
