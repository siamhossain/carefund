import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { auth } from "@/server/auth/auth";
import { outbox } from "@/server/email";
import { approvedEmail } from "@/server/emails/approved";
import { notifyAdminsConfirmation, notifyAdminsNewDonor, sendApprovedEmail } from "@/server/notify";
import { pushOutbox } from "@/server/push";
import { cancelConfirmation, confirmDonation } from "@/server/services/contributions";
import { savePushSubscription } from "@/server/services/push-subscriptions";
import { approveUser } from "@/server/services/users";

import { makeUser, resetDb, testDb } from "./helpers/db";

const BASE = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const EMAIL = "karim@example.test";
const sub = (n: number) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/device-${n}`, keys: { p256dh: `p${n}`, auth: `a${n}` } });
let ip = 0;
let admins: { id: string }[];

const post = (path: string, body: unknown) =>
  auth.handler(new Request(`${BASE}/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE, "x-forwarded-for": `192.0.2.${++ip}` },
    body: JSON.stringify(body),
  }));
const register = async () => {
  const res = await post("/sign-up/email", {
    name: "Karim Ahmed", email: EMAIL, password: "donor-pass-1", phone: "01712345678", proposedAmount: "2000", callbackURL: "/email-verified",
  });
  expect(res.status).toBe(200);
  return testDb.user.findUniqueOrThrow({ where: { email: EMAIL } });
};
const linkIn = (re: RegExp) => outbox.at(-1)!.text.match(re)![0];
const adminIds = () => pushOutbox.map((p) => p.userId).sort();

beforeEach(async () => {
  outbox.length = 0;
  pushOutbox.length = 0;
  await resetDb();
  admins = [await makeUser({ role: "ADMIN" }), await makeUser({ role: "ADMIN" }), await makeUser({ role: "ADMIN" })];
  await savePushSubscription(testDb, admins[0].id, sub(1), null);
  await savePushSubscription(testDb, admins[1].id, sub(2), null); // the third never turned them on
  const other = await makeUser();
  await savePushSubscription(testDb, other.id, sub(3), null); // a donor's phone must never get admin news
});
afterAll(() => testDb.$disconnect());

describe("new donor", () => {
  it("notifies admins once, only after the email is confirmed, and sends them no email", async () => {
    const u = await register();
    expect(pushOutbox).toEqual([]);
    const link = linkIn(/https?:\/\/\S+\/verify-email\?\S+/);
    await auth.handler(new Request(link));
    expect(adminIds()).toEqual([admins[0].id, admins[1].id].sort());
    expect(pushOutbox[0]).toMatchObject({ title: "New donor: Karim Ahmed", url: "/admin/users" });
    expect(pushOutbox[0].body).toContain("৳2,000");
    await auth.handler(new Request(link)); // opened again
    expect(pushOutbox).toHaveLength(2);
    expect(outbox.every((m) => m.to === EMAIL)).toBe(true);
    expect(u.status).toBe("PENDING_APPROVAL");
  });

  it("also counts a password reset link as confirming the email", async () => {
    await register();
    await post("/request-password-reset", { email: EMAIL, redirectTo: "/reset-password" });
    const token = linkIn(/reset-password\/[^?\s]+/).split("/")[1];
    expect((await post("/reset-password", { newPassword: "brand-new-pass", token })).status).toBe(200);
    expect(pushOutbox).toHaveLength(2);
  });

  it("says nothing about donors who are already approved", async () => {
    const u = await register();
    await testDb.user.update({ where: { id: u.id }, data: { emailVerified: true, status: "ACTIVE" } });
    expect(await notifyAdminsNewDonor(testDb, u.id)).toBe(0);
  });
});

describe("payment confirmation", () => {
  it("notifies admins, unless it was already cancelled", async () => {
    await testDb.user.create({
      data: { id: "d", name: "Rina Akter", email: "d@x.test", status: "ACTIVE", defaultAmount: "1000.00", approvedAt: new Date("2026-01-01T00:00:00Z") },
    });
    const c = await confirmDonation(testDb, "d");
    expect(await notifyAdminsConfirmation(testDb, c.id)).toBe(2);
    expect(pushOutbox[0]).toMatchObject({ title: "Rina Akter confirmed a payment", url: "/admin/confirmations" });
    expect(adminIds()).toEqual([admins[0].id, admins[1].id].sort());
    expect(outbox).toEqual([]);
    await cancelConfirmation(testDb, "d");
    expect(await notifyAdminsConfirmation(testDb, c.id)).toBe(0);
  });
});

describe("approved email", () => {
  it("goes to the donor only once they are approved", async () => {
    const u = await register();
    outbox.length = 0;
    expect(await sendApprovedEmail(testDb, u.id)).toBe(false);
    await testDb.user.update({ where: { id: u.id }, data: { emailVerified: true } });
    await approveUser(testDb, admins[0].id, u.id, "2000.00");
    expect(await sendApprovedEmail(testDb, u.id)).toBe(true);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ to: EMAIL, subject: "You're approved: welcome to CareFund" });
  });

  it("mentions the start month only before it", () => {
    vi.stubEnv("FUND_START_MONTH", "2027-01");
    expect(approvedEmail("Karim", new Date("2026-12-30T00:00:00Z")).text).toContain("first donation is for January 2027. Nothing is due now");
    expect(approvedEmail("Karim", new Date("2027-01-05T00:00:00Z")).text).not.toContain("Nothing is due");
    vi.unstubAllEnvs();
  });
});
