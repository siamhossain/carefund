import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { auth } from "@/server/auth/auth";
import { homeFor } from "@/server/auth/guards";
import { outbox } from "@/server/email";

import { createAdmin } from "../scripts/create-admin-core";
import { resetPassword } from "../scripts/reset-password-core";

import { resetDb, testDb } from "./helpers/db";

const BASE = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const PASSWORD = "correct horse battery";

beforeEach(async () => {
  outbox.length = 0;
  await resetDb();
});
afterAll(() => testDb.$disconnect());

/** A real HTTP request through Better Auth's handler (the path the browser uses; rate limited). */
function post(path: string, body: unknown, ip = "203.0.113.7") {
  return auth.handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE, "x-forwarded-for": ip },
      body: JSON.stringify(body),
    }),
  );
}

describe("admin:create", () => {
  it("creates an ACTIVE admin who can sign in with Better Auth", async () => {
    await createAdmin(testDb, { name: "First Admin", email: "  Admin@Example.TEST ", password: PASSWORD });

    const res = await post("/sign-in/email", { email: "admin@example.test", password: PASSWORD });
    expect(res.status).toBe(200);
    const session = await auth.api.getSession({ headers: new Headers({ cookie: res.headers.get("set-cookie") ?? "" }) });
    expect(session?.user).toMatchObject({ email: "admin@example.test", role: "ADMIN", status: "ACTIVE" });

    expect(await testDb.auditLog.count({ where: { action: "ADMIN_CREATED" } })).toBe(1);
  });

  it("rejects duplicate emails and short passwords", async () => {
    await createAdmin(testDb, { name: "A", email: "a@example.test", password: PASSWORD });
    await expect(createAdmin(testDb, { name: "B", email: "A@example.test", password: PASSWORD })).rejects.toThrow(/already exists/);
    await expect(createAdmin(testDb, { name: "C", email: "c@example.test", password: "short" })).rejects.toThrow(/at least 8/);
  });

  it("rejects a wrong password", async () => {
    await createAdmin(testDb, { name: "A", email: "a@example.test", password: PASSWORD });
    expect((await post("/sign-in/email", { email: "a@example.test", password: "wrong password!" })).status).toBe(401);
  });
});

describe("sign-up", () => {
  it("cannot make itself an active admin", async () => {
    const res = await post("/sign-up/email", {
      name: "Mallory", email: "mallory@example.test", password: PASSWORD, phone: "01712345678", proposedAmount: "100",
      role: "ADMIN", status: "ACTIVE",
    });
    const user = await testDb.user.findUnique({ where: { email: "mallory@example.test" } });
    if (res.ok) {
      expect(user).toMatchObject({ role: "DONOR", status: "PENDING_APPROVAL" });
    } else {
      expect(res.status).toBe(400); // rejected outright is also acceptable
      expect(user).toBeNull();
    }
  });

  it("starts new users as pending donors with no session", async () => {
    const res = await post("/sign-up/email", { name: "Dina", email: "dina@example.test", password: PASSWORD, phone: "01812345678", proposedAmount: "500" });
    expect(res.status).toBe(200);
    const user = await testDb.user.findUniqueOrThrow({ where: { email: "dina@example.test" } });
    expect(user).toMatchObject({ role: "DONOR", status: "PENDING_APPROVAL" });
    expect(await testDb.session.count({ where: { userId: user.id } })).toBe(0);
  });
});

describe("email verification", () => {
  const linkIn = (text: string) => text.match(/https?:\/\/\S+\/verify-email\?\S+/)?.[0] ?? "";

  it("emails a link on sign-up, blocks sign-in until it is opened, then lets the user in", async () => {
    const signUp = await post("/sign-up/email", {
      name: "Dina", email: "dina@example.test", password: PASSWORD, phone: "01812345678", proposedAmount: "500",
      callbackURL: "/email-verified",
    }, "192.0.2.20");
    expect(signUp.status).toBe(200);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ to: "dina@example.test", subject: "Confirm your email for CareFund" });
    const link = linkIn(outbox[0].text);
    expect(link).not.toBe("");

    // Signing in first is refused, and a fresh link is sent.
    const early = await post("/sign-in/email", { email: "dina@example.test", password: PASSWORD }, "192.0.2.21");
    expect(early.status).toBe(403);
    expect((await early.json()).code).toBe("EMAIL_NOT_VERIFIED");
    expect(outbox).toHaveLength(2);
    expect(decodeURIComponent(linkIn(outbox[1].text))).toContain("callbackURL=/email-verified");
    expect(await testDb.session.count()).toBe(0);

    // A wrong password does not trigger a resend.
    await post("/sign-in/email", { email: "dina@example.test", password: "wrong password!" }, "192.0.2.22");
    expect(outbox).toHaveLength(2);

    const open = await auth.handler(new Request(link));
    expect(open.status).toBe(302);
    expect(open.headers.get("location")).toContain("/email-verified");
    expect(open.headers.get("location")).not.toContain("error");
    expect((await testDb.user.findUniqueOrThrow({ where: { email: "dina@example.test" } })).emailVerified).toBe(true);

    const ok = await post("/sign-in/email", { email: "dina@example.test", password: PASSWORD }, "192.0.2.23");
    expect(ok.status).toBe(200);
    expect((await ok.json()).redirect).toBe(false); // the form then goes to the dashboard, not a callback page
  });

  it("redirects a broken link with an error", async () => {
    const res = await auth.handler(new Request(`${BASE}/api/auth/verify-email?token=nope&callbackURL=/email-verified`));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toMatch(/\/email-verified\?error=/);
  });
});

describe("sign in with a mobile number", () => {
  async function verifiedDonor(phone = "01812345678") {
    await post("/sign-up/email", { name: "Dina", email: "dina@example.test", password: PASSWORD, phone, proposedAmount: "500" }, "192.0.2.30");
    await testDb.user.update({ where: { email: "dina@example.test" }, data: { emailVerified: true } });
  }

  it("signs in with the mobile number in any common format", async () => {
    await verifiedDonor();
    for (const [i, typed] of ["01812345678", "+880 1812-345678", " 8801812345678 "].entries()) {
      const res = await post("/sign-in/email", { email: typed, password: PASSWORD }, `192.0.2.4${i}`);
      expect(res.status).toBe(200);
      expect((await res.json()).user.email).toBe("dina@example.test");
    }
  });

  it("refuses a wrong password, an unknown number and a number shared by two accounts", async () => {
    await verifiedDonor();
    expect((await post("/sign-in/email", { email: "01812345678", password: "wrong password!" }, "192.0.2.50")).status).toBe(401);
    expect((await post("/sign-in/email", { email: "01999999999", password: PASSWORD }, "192.0.2.51")).status).toBe(401);
    await createAdmin(testDb, { name: "A", email: "a@example.test", password: PASSWORD });
    await testDb.user.update({ where: { email: "a@example.test" }, data: { phone: "01812345678" } }); // older data
    expect((await post("/sign-in/email", { email: "01812345678", password: PASSWORD }, "192.0.2.52")).status).toBe(401);
    expect(await testDb.session.count()).toBe(0);
  });

  it("won't register a mobile number that is already used", async () => {
    await verifiedDonor();
    const res = await post("/sign-up/email", {
      name: "Other", email: "other@example.test", password: PASSWORD, phone: "+8801812345678", proposedAmount: "500",
    }, "192.0.2.53");
    expect(res.status).toBe(400);
    expect((await res.json()).message).toMatch(/already registered/);
    expect(await testDb.user.count({ where: { email: "other@example.test" } })).toBe(0);
  });
});

describe("deactivated users", () => {
  it("cannot sign in", async () => {
    const admin = await createAdmin(testDb, { name: "A", email: "a@example.test", password: PASSWORD });
    await testDb.user.update({ where: { id: admin.id }, data: { status: "INACTIVE" } });
    const res = await post("/sign-in/email", { email: "a@example.test", password: PASSWORD });
    expect(res.status).toBe(403);
    expect(await testDb.session.count()).toBe(0);
  });
});

describe("user:reset-password", () => {
  it("sets a new password, revokes sessions and audits", async () => {
    await createAdmin(testDb, { name: "A", email: "a@example.test", password: PASSWORD });
    expect((await post("/sign-in/email", { email: "a@example.test", password: PASSWORD })).status).toBe(200);
    expect(await testDb.session.count()).toBe(1);

    await resetPassword(testDb, { email: "A@example.test", password: "a brand new password" });
    expect(await testDb.session.count()).toBe(0);
    expect((await post("/sign-in/email", { email: "a@example.test", password: PASSWORD }, "192.0.2.10")).status).toBe(401);
    expect((await post("/sign-in/email", { email: "a@example.test", password: "a brand new password" }, "192.0.2.11")).status).toBe(200);
    expect(await testDb.auditLog.count({ where: { action: "PASSWORD_RESET" } })).toBe(1);
  });

  it("rejects unknown emails and short passwords", async () => {
    await expect(resetPassword(testDb, { email: "x@example.test", password: "long enough pw" })).rejects.toThrow(/No user/);
    await createAdmin(testDb, { name: "A", email: "a@example.test", password: PASSWORD });
    await expect(resetPassword(testDb, { email: "a@example.test", password: "short" })).rejects.toThrow(/at least 8/);
  });
});

describe("rate limiting", () => {
  it("allows 5 sign-in attempts per minute per IP, then returns 429", async () => {
    const attempt = (ip?: string) => post("/sign-in/email", { email: "nobody@example.test", password: "whatever-123" }, ip);
    for (let i = 0; i < 5; i++) expect((await attempt()).status).toBe(401);
    const blocked = await attempt();
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("x-retry-after"))).toBeGreaterThan(0);
    // A different client is unaffected.
    expect((await attempt("198.51.100.9")).status).toBe(401);
  });
});

describe("homeFor", () => {
  it("routes each user to the right place", () => {
    expect(homeFor({ role: "ADMIN", status: "ACTIVE" })).toBe("/admin");
    expect(homeFor({ role: "DONOR", status: "ACTIVE" })).toBe("/donor");
    expect(homeFor({ role: "DONOR", status: "PENDING_APPROVAL" })).toBe("/pending");
    expect(homeFor({ role: "DONOR", status: "REJECTED" })).toBe("/rejected");
    expect(homeFor({ role: "DONOR", status: "INACTIVE" })).toBe("/login");
  });
});
