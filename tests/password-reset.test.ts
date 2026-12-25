import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { auth } from "@/server/auth/auth";
import { outbox } from "@/server/email";

import { createAdmin } from "../scripts/create-admin-core";

import { resetDb, testDb } from "./helpers/db";

const BASE = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const OLD = "old password 123";
const NEW = "brand new pass 456";

let ip = 0; // a fresh client per request keeps these tests clear of the rate limits (except where tested)
const call = (method: "GET" | "POST", path: string, body?: unknown, fixedIp?: string) =>
  auth.handler(
    new Request(path.startsWith("http") ? path : `${BASE}/api/auth${path}`, {
      method,
      headers: { "content-type": "application/json", origin: BASE, "x-forwarded-for": fixedIp ?? `198.18.0.${++ip}` },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
  );
const signIn = (password: string) => call("POST", "/sign-in/email", { email: "a@example.test", password });
const requestReset = (email = "a@example.test", fixedIp?: string) =>
  call("POST", "/request-password-reset", { email, redirectTo: "/reset-password" }, fixedIp);

/** The link from the newest reset email, and the token Better Auth puts in the page URL after following it. */
async function emailedToken() {
  const mail = outbox.findLast((m) => m.subject === "Reset your CareFund password")!;
  const link = mail.text.match(/https?:\/\/\S+\/reset-password\/\S+/)![0];
  const res = await call("GET", link);
  expect(res.status).toBe(302);
  const location = new URL(res.headers.get("location")!, BASE);
  expect(location.pathname).toBe("/reset-password");
  return location.searchParams.get("token")!;
}

let userId: string;
beforeEach(async () => {
  outbox.length = 0;
  await resetDb();
  userId = (await createAdmin(testDb, { name: "Asha Admin", email: "a@example.test", password: OLD })).id;
});
afterAll(() => testDb.$disconnect());

describe("forgot password", () => {
  it("emails a link; the new password works, the old one stops, every session ends", async () => {
    expect((await signIn(OLD)).status).toBe(200);
    expect(await testDb.session.count()).toBe(1);

    expect((await requestReset()).status).toBe(200);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ to: "a@example.test", subject: "Reset your CareFund password" });
    expect(outbox[0].text).toContain("1 hour");

    const token = await emailedToken();
    expect((await call("POST", "/reset-password", { newPassword: NEW, token })).status).toBe(200);

    expect(await testDb.session.count()).toBe(0);
    expect((await signIn(OLD)).status).toBe(401);
    expect((await signIn(NEW)).status).toBe(200);
    expect(await testDb.auditLog.findFirst({ where: { action: "PASSWORD_RESET" } })).toMatchObject({ actorId: userId, entityId: userId });
    expect(outbox.at(-1)).toMatchObject({ to: "a@example.test", subject: "Your CareFund password was changed" });
  });

  it("answers the same for an unknown email, and sends nothing", async () => {
    const res = await requestReset("nobody@example.test");
    expect(res.status).toBe(200);
    expect(outbox).toHaveLength(0);
  });

  it("works only once", async () => {
    await requestReset();
    const token = await emailedToken();
    expect((await call("POST", "/reset-password", { newPassword: NEW, token })).status).toBe(200);
    const again = await call("POST", "/reset-password", { newPassword: "another pass 789", token });
    expect(again.status).toBe(400);
    expect((await again.json()).code).toBe("INVALID_TOKEN");
  });

  it("refuses an expired link (after 1 hour) and a made-up one", async () => {
    await requestReset();
    const mail = outbox[0];
    await testDb.verification.updateMany({ where: { identifier: { startsWith: "reset-password:" } }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const link = mail.text.match(/https?:\/\/\S+\/reset-password\/\S+/)![0];
    const res = await call("GET", link);
    expect(res.headers.get("location")).toContain("error=INVALID_TOKEN");
    const token = link.split("/reset-password/")[1].split("?")[0];
    expect((await call("POST", "/reset-password", { newPassword: NEW, token })).status).toBe(400);
    expect((await call("POST", "/reset-password", { newPassword: NEW, token: "made-up-token" })).status).toBe(400);
    expect((await signIn(OLD)).status).toBe(200);
  });

  it("sets the link to expire in 1 hour", async () => {
    await requestReset();
    const v = await testDb.verification.findFirstOrThrow({ where: { identifier: { startsWith: "reset-password:" } } });
    const minutes = (v.expiresAt.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(58);
    expect(minutes).toBeLessThanOrEqual(60);
  });

  it("refuses a too-short password and keeps the old one", async () => {
    await requestReset();
    const token = await emailedToken();
    expect((await call("POST", "/reset-password", { newPassword: "short", token })).status).toBe(400);
    expect((await signIn(OLD)).status).toBe(200);
  });

  it("counts the email as confirmed after a reset", async () => {
    await testDb.user.update({ where: { id: userId }, data: { emailVerified: false } });
    await requestReset();
    await call("POST", "/reset-password", { newPassword: NEW, token: await emailedToken() });
    expect((await testDb.user.findUniqueOrThrow({ where: { id: userId } })).emailVerified).toBe(true);
  });

  it("allows 3 reset requests per 10 minutes from one client", async () => {
    for (let i = 0; i < 3; i++) expect((await requestReset("a@example.test", "203.0.113.50")).status).toBe(200);
    expect((await requestReset("a@example.test", "203.0.113.50")).status).toBe(429);
    expect(outbox).toHaveLength(3);
  });
});
