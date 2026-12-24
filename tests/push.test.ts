import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { pushSubscriptionSchema } from "@/lib/validation/push";
import { outbox } from "@/server/email";
import { sendReceiptEmail } from "@/server/notify";
import { pushOutbox, sendPush } from "@/server/push";
import { runReminders } from "@/server/reminders";
import { removePushSubscription, savePushSubscription } from "@/server/services/push-subscriptions";
import { recordReceipt } from "@/server/services/receipts";

import { makeUser, resetDb, testDb } from "./helpers/db";

const DEC = new Date(Date.UTC(2026, 11, 1));
const dec = (day: number) => new Date(Date.UTC(2026, 11, day, 3));
const sub = (n: number) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/device-${n}`, keys: { p256dh: `p${n}`, auth: `a${n}` } });

let admin: { id: string };

async function donor(id: string) {
  await testDb.user.create({
    data: { id, name: `${id} Donor`, email: `${id}@x.test`, status: "ACTIVE", emailVerified: true, defaultAmount: "1000.00", approvedAt: new Date(Date.UTC(2026, 9, 1)) },
  });
  await testDb.monthlyContribution.create({ data: { userId: id, period: DEC, expectedAmount: "1000.00" } });
}

beforeEach(async () => {
  outbox.length = 0;
  pushOutbox.length = 0;
  await resetDb();
  admin = await makeUser({ role: "ADMIN" });
  await donor("phone"); // turned notifications on
  await donor("nophone"); // did not
  await savePushSubscription(testDb, "phone", sub(1), "Android Chrome");
});
afterAll(() => testDb.$disconnect());

describe("subscriptions", () => {
  it("accepts only https endpoints with keys", () => {
    expect(pushSubscriptionSchema.safeParse(sub(1)).success).toBe(true);
    expect(pushSubscriptionSchema.safeParse({ ...sub(1), endpoint: "http://evil.test/x" }).success).toBe(false);
    expect(pushSubscriptionSchema.safeParse({ endpoint: sub(1).endpoint }).success).toBe(false);
  });

  it("saves each device once and moves a device to whoever subscribed last", async () => {
    await savePushSubscription(testDb, "phone", sub(1), "Android Chrome");
    await savePushSubscription(testDb, "phone", sub(2), null);
    expect(await testDb.pushSubscription.count({ where: { userId: "phone" } })).toBe(2);
    await savePushSubscription(testDb, "nophone", sub(2), null); // same browser, other login
    expect(await testDb.pushSubscription.findUnique({ where: { endpoint: sub(2).endpoint } })).toMatchObject({ userId: "nophone" });
  });

  it("removes only the donor's own device", async () => {
    await removePushSubscription(testDb, "nophone", sub(1).endpoint);
    expect(await testDb.pushSubscription.count()).toBe(1);
    await removePushSubscription(testDb, "phone", sub(1).endpoint);
    expect(await testDb.pushSubscription.count()).toBe(0);
  });

  it("sends to every device, or just one", async () => {
    await savePushSubscription(testDb, "phone", sub(2), null);
    expect(await sendPush(testDb, "phone", { title: "T", body: "B", url: "/donor" })).toBe(2);
    expect(await sendPush(testDb, "phone", { title: "T", body: "B", url: "/donor" }, { endpoint: sub(2).endpoint })).toBe(1);
    expect(await sendPush(testDb, "nophone", { title: "T", body: "B", url: "/donor" })).toBe(0);
  });
});

describe("reminders on the phone", () => {
  it("1st: email to everyone unpaid, notification to those with a phone", async () => {
    const run = await runReminders(testDb, { now: dec(1) });
    expect(run.sent).toEqual({ EMAIL: 2, PUSH: 1 });
    expect(pushOutbox).toHaveLength(1);
    expect(pushOutbox[0]).toMatchObject({ userId: "phone", title: "December 2026 donation is due: ৳1,000.00", url: "/donor" });
  });

  it("5th and 8th: notification only, once each", async () => {
    await runReminders(testDb, { now: dec(5) });
    await runReminders(testDb, { now: dec(5) });
    await runReminders(testDb, { now: dec(8) });
    expect(outbox).toHaveLength(0);
    expect(pushOutbox.map((p) => p.title)).toEqual([
      "Reminder: December 2026 donation (৳1,000.00) is still due",
      "Reminder: December 2026 donation (৳1,000.00) is still due",
    ]);
  });

  it("10th: last reminder by both", async () => {
    const run = await runReminders(testDb, { now: dec(10) });
    expect(run.sent).toEqual({ EMAIL: 2, PUSH: 1 });
    expect(pushOutbox[0].title).toBe("Last reminder: December 2026 donation (৳1,000.00)");
  });

  it("a payment sends a receipt notification as well as the email", async () => {
    const account = await testDb.fundAccount.create({ data: { name: "Cash box", type: "CASH" } });
    const { receipt } = await recordReceipt(testDb, admin.id, "phone", DEC, { amount: "1000.00", accountId: account.id, receivedAt: dec(2), reference: null });
    await sendReceiptEmail(testDb, receipt.id);
    expect(outbox).toHaveLength(1);
    expect(pushOutbox).toHaveLength(1);
    expect(pushOutbox[0]).toMatchObject({ title: "Payment received: ৳1,000.00 for December 2026", url: "/donor/donors/phone" });
  });
});
