import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { startLabel, startPeriod } from "@/lib/start-month";
import { outbox } from "@/server/email";
import { runReminders, unpaidDonors } from "@/server/reminders";
import { confirmDonation, donorMonths, generateMonth } from "@/server/services/contributions";
import { accountCollections, collectedByType, recordExpense } from "@/server/services/ledger";
import { applyCredit, recordReceipt } from "@/server/services/receipts";
import { donorHistory, fundOverview, fundSummary, monthReport, rangeReport } from "@/server/services/reports";

import { makeUser, resetDb, testDb } from "./helpers/db";

const DEC = new Date(Date.UTC(2026, 11, 1));
const JAN = new Date(Date.UTC(2027, 0, 1));
const DEC_30 = new Date("2026-12-30T12:00:00+06:00");
const JAN_1_9AM = new Date("2027-01-01T09:00:00+06:00");
const JAN_1 = new Date("2027-01-01T00:00:00+06:00");
let admin: { id: string };
let accountId: string;
const pay = (id: string, receivedAt: Date, period: Date, amount = "1000.00") =>
  recordReceipt(testDb, admin.id, id, period, { amount, accountId, receivedAt, reference: null });

beforeEach(async () => {
  vi.stubEnv("FUND_START_MONTH", ""); // the real default
  outbox.length = 0;
  await resetDb();
  admin = await makeUser({ role: "ADMIN" });
  accountId = (await testDb.fundAccount.create({ data: { name: "bKash", type: "BKASH" } })).id;
  for (const [id, amountVaries] of [["fixed", false], ["abroad", true]] as const) {
    await testDb.user.create({
      data: {
        id, name: `${id} Donor`, email: `${id}@x.test`, status: "ACTIVE", emailVerified: true,
        defaultAmount: "2000.00", amountVaries, approvedAt: DEC_30, // approved in December
      },
    });
  }
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await testDb.$disconnect();
});

describe("before the start month", () => {
  it("starts in January 2027 by default and rejects a malformed setting", () => {
    expect([startPeriod(), startLabel()]).toEqual([JAN, "January 2027"]);
    vi.stubEnv("FUND_START_MONTH", "Jan 2027");
    expect(() => startPeriod()).toThrow(/2027-01/);
  });

  it("creates no dues, takes no confirmation and sends no reminder", async () => {
    expect(await generateMonth(testDb, { period: DEC })).toBe(0);
    await expect(confirmDonation(testDb, "fixed", DEC_30)).rejects.toThrow(/start in January 2027/);
    const run = await runReminders(testDb, { now: DEC_30, manualBy: admin.id });
    expect([run.donors, outbox.length]).toEqual([0, 0]);
    expect(await testDb.monthlyContribution.count()).toBe(0);
  });

  it("refuses payments and expenses dated, or meant, before it", async () => {
    await generateMonth(testDb, { period: JAN });
    await expect(pay("fixed", DEC_30, JAN)).rejects.toThrow(/starts in January 2027/);
    await expect(pay("fixed", JAN_1, DEC)).rejects.toThrow(/starts in January 2027/);
    const expense = (date: Date) => recordExpense(testDb, admin.id, { amount: "50.00", date, description: "x", category: "Medicine", reference: null });
    await expect(expense(new Date("2026-12-31T00:00:00Z"))).rejects.toThrow(/starts in January 2027/);
    await expect(expense(JAN)).resolves.toBeTruthy();
    await expect(pay("fixed", JAN_1, JAN)).resolves.toBeTruthy();
  });
});

describe("money and dues already recorded for December", () => {
  beforeEach(async () => {
    vi.stubEnv("FUND_START_MONTH", "2026-01");
    await generateMonth(testDb, { period: DEC });
    await pay("fixed", DEC_30, DEC, "2500.00"); // 500 left as credit
    await recordExpense(testDb, admin.id, { amount: "300.00", date: new Date("2026-12-30T00:00:00Z"), description: "x", category: "Medicine", reference: null });
    vi.stubEnv("FUND_START_MONTH", "");
  });

  it("count nowhere", async () => {
    const zero = (...xs: { toFixed(n: number): string }[]) => expect(xs.map((x) => x.toFixed(2))).toEqual(xs.map(() => "0.00"));
    expect(await donorMonths(testDb, "fixed")).toEqual([]);
    expect(await unpaidDonors(testDb, DEC)).toEqual([]);
    expect((await monthReport(testDb, DEC)).rows).toEqual([]);
    const range = await rangeReport(testDb, "2026-12-01", "2026-12-31");
    zero(range.totals.in, range.totals.out);
    const history = (await donorHistory(testDb, "fixed"))!;
    zero(history.totals.expected, history.totals.paid, history.totals.outstanding, history.totals.credit);
    expect(history.receipts).toEqual([]);
    const fund = await fundOverview(testDb, {}, DEC_30);
    expect([fund.since, fund.months]).toEqual([null, []]);
    zero((await accountCollections(testDb))[0].collected, (await collectedByType(testDb, DEC))[0].total);
    for (const now of [DEC_30, JAN_1_9AM]) {
      const s = await fundSummary(testDb, now);
      zero(s.month.due, s.month.collected, s.month.toCollect, s.expenses.total, s.allTime.collected, s.allTime.expenses);
    }
  });

  it("cannot pay for January", async () => {
    await generateMonth(testDb, { period: JAN });
    const { id } = await testDb.receipt.findFirstOrThrow();
    await expect(applyCredit(testDb, admin.id, id, JAN)).rejects.toThrow(/starts in January 2027/);
  });
});

describe("on 1 January", () => {
  it("creates the first dues and emails everyone approved in December, once", async () => {
    const run = await runReminders(testDb, { now: JAN_1_9AM });
    expect([run.slot, run.donors, run.sent.EMAIL]).toEqual(["day-1", 2, 2]);
    const mail = (id: string) => outbox.find((m) => m.to === `${id}@x.test`)!;
    expect(mail("fixed").subject).toMatch(/January 2027 donation is due: ৳2,000/);
    expect(mail("abroad").subject).toBe("January 2027 donation is due");
    expect((await monthReport(testDb, JAN)).totals.outstanding.toFixed(2)).toBe("2000.00");
    expect((await runReminders(testDb, { now: JAN_1_9AM })).sent.EMAIL).toBe(0);
  });

  it("counts from January", async () => {
    await generateMonth(testDb, { period: JAN });
    await pay("fixed", JAN_1, JAN, "2000.00");
    const s = await fundSummary(testDb, JAN_1_9AM);
    expect([s.since, s.allTime.collected.toFixed(2), s.month.toCollect.toFixed(2)]).toEqual([JAN, "2000.00", "0.00"]);
  });
});
