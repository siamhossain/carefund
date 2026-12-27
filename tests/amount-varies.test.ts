import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { currentPeriod } from "@/lib/period";
import { approveSchema } from "@/lib/validation/users";
import { reminderEmail, reminderMessage } from "@/server/emails/reminder";
import { unpaidDonors } from "@/server/reminders";
import { confirmDonation, donorMonths, generateMonth } from "@/server/services/contributions";
import { applyCredit, recordReceipt, undoVerification, verifyConfirmation, voidReceipt } from "@/server/services/receipts";
import { fundSummary, monthReport, overrideExpected } from "@/server/services/reports";
import { approveUser, setAmountVaries } from "@/server/services/users";

import { makeUser, resetDb, testDb } from "./helpers/db";

const NOW = currentPeriod();
const ID = "abroad@x.test";
let admin: { id: string };
let accountId: string;

const input = (amount: string) => ({ amount, accountId, receivedAt: new Date(), reference: null });
const pay = (amount: string) => recordReceipt(testDb, admin.id, ID, NOW, input(amount));
const donor = (amountVaries: boolean) =>
  testDb.user.create({
    data: {
      id: ID, name: "Abroad", email: ID, status: "ACTIVE", emailVerified: true, defaultAmount: "2000.00", amountVaries,
      approvedAt: new Date("2026-01-01T00:00:00Z"),
    },
  });
const state = async () => {
  const [r] = (await monthReport(testDb, NOW)).rows;
  return [r.status, r.paid.toFixed(2), r.outstanding.toFixed(2)];
};

beforeEach(async () => {
  await resetDb();
  admin = await makeUser({ role: "ADMIN" });
  accountId = (await testDb.fundAccount.create({ data: { name: "Bank", type: "BANK" } })).id;
});
afterAll(() => testDb.$disconnect());

describe("a donor whose amount varies", () => {
  beforeEach(async () => {
    await donor(true);
    await generateMonth(testDb);
  });

  it("starts unpaid with nothing due, and is still reminded, without an amount", async () => {
    expect(await state()).toEqual(["UNPAID", "0.00", "0.00"]);
    const [d] = await unpaidDonors(testDb, NOW);
    expect(d).toMatchObject({ id: ID, amountVaries: true });
    for (const kind of ["due", "reminder", "last"] as const) {
      const mail = reminderEmail(kind, { ...d, month: "December 2026" });
      expect(JSON.stringify([reminderMessage(kind, { ...d, month: "December 2026" }), mail])).not.toContain("৳");
    }
  });

  it("is fully paid by any verified amount; undoing it makes the month unpaid again", async () => {
    const c = await confirmDonation(testDb, ID);
    const { credit } = await verifyConfirmation(testDb, admin.id, c.id, input("1620.00"));
    expect(credit.toFixed(2)).toBe("0.00");
    expect(await state()).toEqual(["PAID", "1620.00", "0.00"]);
    expect(await unpaidDonors(testDb, NOW)).toEqual([]);
    const { month } = await fundSummary(testDb);
    expect([month.due, month.collected, month.toCollect].map((d) => d.toFixed(2))).toEqual(["1620.00", "1620.00", "0.00"]);

    await undoVerification(testDb, admin.id, c.id, "not received");
    expect(await state()).toEqual(["UNPAID", "0.00", "0.00"]);
  });

  it("counts more than usual and second payments in full, and voids only what was voided", async () => {
    const first = await pay("2100.00");
    const second = await pay("300.00");
    expect(first.credit.toFixed(2) + second.credit.toFixed(2)).toBe("0.000.00");
    expect(await state()).toEqual(["PAID", "2400.00", "0.00"]);
    await voidReceipt(testDb, admin.id, first.receipt.id, "wrong");
    expect(await state()).toEqual(["PAID", "300.00", "0.00"]);
  });

  it("handles two payments saved at the same moment", async () => {
    await Promise.all([pay("100.00"), pay("200.00")]);
    expect(await state()).toEqual(["PAID", "300.00", "0.00"]);
  });

  it("has no fixed amount to change", async () => {
    const m = await testDb.monthlyContribution.findFirstOrThrow({ where: { userId: ID } });
    await expect(overrideExpected(testDb, admin.id, m.id, "500.00", "test")).rejects.toThrow(/varies/);
  });
});

describe("switching the setting", () => {
  it("clears this month's due when turned on, restores it when turned off, and leaves older months alone", async () => {
    await donor(false);
    const old = new Date(Date.UTC(NOW.getUTCFullYear(), NOW.getUTCMonth() - 1, 1));
    await generateMonth(testDb, { period: old });
    await generateMonth(testDb);
    await pay("1620.00");
    expect(await state()).toEqual(["PARTIAL", "1620.00", "380.00"]);

    await setAmountVaries(testDb, admin.id, ID, true);
    expect(await state()).toEqual(["PAID", "1620.00", "0.00"]);
    const before = (await donorMonths(testDb, ID)).find((m) => m.period.getTime() === old.getTime())!;
    expect([before.amountVaries, before.expected.toFixed(2)]).toEqual([false, "2000.00"]);
    await expect(setAmountVaries(testDb, admin.id, ID, true)).rejects.toThrow(/already be on/);

    await setAmountVaries(testDb, admin.id, ID, false);
    expect(await state()).toEqual(["PARTIAL", "1620.00", "380.00"]);
    expect(await testDb.auditLog.count({ where: { action: "AMOUNT_VARIES_CHANGED" } })).toBe(2);
  });

  it("never expects less than what is already paid when turned off", async () => {
    await donor(true);
    await generateMonth(testDb);
    await pay("2500.00");
    await setAmountVaries(testDb, admin.id, ID, false);
    expect(await state()).toEqual(["PAID", "2500.00", "0.00"]);
  });

  it("takes all of an older credit when applied to a varying month", async () => {
    await donor(false);
    await generateMonth(testDb);
    const { receipt } = await pay("2300.00");
    const next = new Date(Date.UTC(NOW.getUTCFullYear(), NOW.getUTCMonth() + 1, 1));
    await setAmountVaries(testDb, admin.id, ID, true);
    await generateMonth(testDb, { period: next });
    expect((await applyCredit(testDb, admin.id, receipt.id, next)).toFixed(2)).toBe("300.00");
  });

  it("refuses admins and donors who aren't active", async () => {
    await expect(setAmountVaries(testDb, admin.id, admin.id, true)).rejects.toThrow(/active donor/);
  });
});

describe("approval", () => {
  it("saves the checkbox, which is off when unticked", async () => {
    expect(approveSchema.parse({ userId: "x", defaultAmount: "2000" }).amountVaries).toBe(false);
    await donor(false);
    await testDb.user.update({ where: { id: ID }, data: { status: "PENDING_APPROVAL" } });
    const i = approveSchema.parse({ userId: ID, defaultAmount: "2000", amountVaries: "on" });
    await approveUser(testDb, admin.id, i.userId, i.defaultAmount, i.amountVaries);
    expect((await testDb.user.findUniqueOrThrow({ where: { id: ID } })).amountVaries).toBe(true);
  });
});
