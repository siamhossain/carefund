import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { GET } from "@/app/api/cron/reminders/route";
import { outbox } from "@/server/email";
import { runReminders, unpaidDonors } from "@/server/reminders";
import { recordReceipt } from "@/server/services/receipts";

import { makeUser, resetDb, testDb } from "./helpers/db";

const DEC = new Date(Date.UTC(2026, 11, 1));
/** 9:00 in Dhaka (03:00 UTC) on the given December day. */
const dec = (day: number) => new Date(Date.UTC(2026, 11, day, 3));

let admin: { id: string };
let accountId: string;

async function donor(id: string, opts: { status?: "ACTIVE" | "INACTIVE" } = {}) {
  await testDb.user.create({
    data: {
      id, name: `${id} Donor`, email: `${id}@x.test`, status: opts.status ?? "ACTIVE", emailVerified: true,
      defaultAmount: "1000.00", approvedAt: new Date(Date.UTC(2026, 9, 1)),
    },
  });
  await testDb.monthlyContribution.create({ data: { userId: id, period: DEC, expectedAmount: "1000.00" } });
}
const pay = (id: string, amount: string) =>
  recordReceipt(testDb, admin.id, id, DEC, { amount, accountId, receivedAt: dec(1), reference: null });

beforeEach(async () => {
  outbox.length = 0;
  await resetDb();
  admin = await makeUser({ role: "ADMIN" });
  accountId = (await testDb.fundAccount.create({ data: { name: "bKash", type: "BKASH" } })).id;
  await donor("unpaid");
  await donor("paid");
  await donor("partial");
  await donor("waiting");
  await donor("gone", { status: "INACTIVE" });
  await pay("paid", "1000.00");
  await pay("partial", "600.00");
  await testDb.donationConfirmation.create({ data: { userId: "waiting", period: DEC } });
  outbox.length = 0;
});
afterAll(() => testDb.$disconnect());

describe("who gets reminded", () => {
  it("only active donors who still owe and haven't confirmed", async () => {
    const list = await unpaidDonors(testDb, DEC);
    expect(list.map((d) => [d.id, d.outstanding])).toEqual([
      ["partial", "400.00"],
      ["unpaid", "1000.00"],
    ]);
  });
});

describe("scheduled reminders", () => {
  it("emails on the 1st, once, with the amount still due", async () => {
    const run = await runReminders(testDb, { now: dec(1) });
    expect(run).toMatchObject({ period: "2026-12", slot: "day-1", donors: 2, sent: { EMAIL: 2 }, failed: 0 });
    expect(outbox.map((m) => [m.to, m.subject]).sort()).toEqual([
      ["partial@x.test", "December 2026 donation is due: ৳400.00 left"],
      ["unpaid@x.test", "December 2026 donation is due: ৳1,000.00"],
    ]);
    expect(outbox.find((m) => m.to === "partial@x.test")!.text).toContain("Still due: ৳400.00 (of ৳1,000.00)");

    // Running again the same day (cron retry, overlap) sends nothing new.
    const again = await runReminders(testDb, { now: new Date(dec(1).getTime() + 3_600_000) });
    expect(again).toMatchObject({ sent: { EMAIL: 0 }, alreadySent: 2 });
    expect(outbox).toHaveLength(2);
    expect(await testDb.auditLog.count({ where: { action: "REMINDERS_SENT" } })).toBe(1);
  });

  it("stops reminding a donor once they pay", async () => {
    await runReminders(testDb, { now: dec(1) });
    await pay("unpaid", "1000.00");
    outbox.length = 0;
    await runReminders(testDb, { now: dec(10) });
    expect(outbox.map((m) => m.to)).toEqual(["partial@x.test"]);
    expect(outbox[0].subject).toBe("Last reminder: December 2026 donation (৳400.00 left)");
  });

  it("sends no email on the 5th and 8th (phone only) or on other days", async () => {
    for (const day of [2, 5, 8, 9, 11, 20]) await runReminders(testDb, { now: dec(day) });
    expect(outbox).toHaveLength(0);
    expect((await runReminders(testDb, { now: dec(20) })).slot).toBeNull();
  });

  it("uses Dhaka's date: 20:00 UTC on 30 Nov is already the 1st in Dhaka", async () => {
    const run = await runReminders(testDb, { now: new Date(Date.UTC(2026, 10, 30, 20)) });
    expect(run).toMatchObject({ period: "2026-12", slot: "day-1" });
  });
});

describe("admin: send reminders now", () => {
  it("sends on any day, at most once per day, and is audited with the admin", async () => {
    const run = await runReminders(testDb, { now: dec(15), manualBy: admin.id });
    expect(run).toMatchObject({ slot: "manual-2026-12-15", sent: { EMAIL: 2 } });
    expect(outbox[0].subject).toMatch(/^Reminder: December 2026 donation/);
    expect((await runReminders(testDb, { now: dec(15), manualBy: admin.id })).alreadySent).toBe(2);
    expect((await runReminders(testDb, { now: dec(16), manualBy: admin.id })).sent.EMAIL).toBe(2);
    expect(await testDb.auditLog.findFirst({ where: { action: "REMINDERS_SENT" } })).toMatchObject({ actorId: admin.id });
  });
});

describe("cron route", () => {
  const call = (auth?: string) =>
    GET(new Request("http://localhost/api/cron/reminders", { headers: auth ? { authorization: auth } : {} }));

  it("refuses requests without the secret", async () => {
    process.env.CRON_SECRET = "test-cron-secret";
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
  });

  it("refuses everything when CRON_SECRET is not set", async () => {
    delete process.env.CRON_SECRET;
    expect((await call("Bearer undefined")).status).toBe(401);
  });

  it("runs with the secret", async () => {
    process.env.CRON_SECRET = "test-cron-secret";
    const res = await call("Bearer test-cron-secret");
    expect(res.status).toBe(200);
    expect(await res.json()).toHaveProperty("period");
  });
});
