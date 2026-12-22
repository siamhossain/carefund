import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { auth } from "@/server/auth/auth";
import { approveUser, deactivateUser, rejectUser } from "@/server/services/users";

import { makeUser, resetDb, testDb } from "./helpers/db";

const BASE = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const PASSWORD = "correct horse battery";

beforeEach(resetDb);
afterAll(() => testDb.$disconnect());

let ip = 0; // a fresh IP per request keeps these tests clear of the sign-up rate limit
const signUp = (body: Record<string, unknown>) =>
  auth.handler(
    new Request(`${BASE}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE, "x-forwarded-for": `198.51.100.${++ip}` },
      body: JSON.stringify({ name: "Rina Akter", email: "rina@example.test", password: PASSWORD, ...body }),
    }),
  );

describe("registration", () => {
  it("stores a normalized phone and amount on a pending donor", async () => {
    const res = await signUp({ phone: "+880 1712-345678", proposedAmount: "1,500.5" });
    expect(res.status).toBe(200);
    const user = await testDb.user.findUniqueOrThrow({ where: { email: "rina@example.test" } });
    expect(user).toMatchObject({ phone: "01712345678", role: "DONOR", status: "PENDING_APPROVAL" });
    expect(user.proposedAmount?.toString()).toBe("1500.5");
  });

  it("does not return phone or amount in the sign-up response", async () => {
    const body = await (await signUp({ phone: "01712345678", proposedAmount: "1000" })).json();
    expect(body.user).not.toHaveProperty("phone");
    expect(body.user).not.toHaveProperty("proposedAmount");
  });

  it.each([
    [{ phone: "12345", proposedAmount: "1000" }, /mobile number/],
    [{ phone: "01712345678", proposedAmount: "0" }, /amount/],
    [{ phone: "01712345678", proposedAmount: "-10" }, /amount/],
    [{ proposedAmount: "1000" }, /mobile number/],
    [{ phone: "01712345678" }, /amount/],
  ])("rejects invalid input %j", async (body, message) => {
    const res = await signUp(body);
    expect(res.status).toBe(400);
    expect((await res.json()).message).toMatch(message);
    expect(await testDb.user.count()).toBe(0);
  });
});

describe("account lifecycle", () => {
  let admin: { id: string };
  let donor: { id: string };

  beforeEach(async () => {
    admin = await makeUser({ role: "ADMIN" });
    donor = await testDb.user.create({
      data: { id: "donor-1", name: "D", email: "d@example.test", status: "PENDING_APPROVAL", proposedAmount: "800.00" },
    });
  });

  const audit = () => testDb.auditLog.findMany({ where: { entityId: donor.id }, orderBy: { createdAt: "asc" } });

  it("approves with a default amount and approval time, audited", async () => {
    await approveUser(testDb, admin.id, donor.id, "1000.00");
    const user = await testDb.user.findUniqueOrThrow({ where: { id: donor.id } });
    expect(user.status).toBe("ACTIVE");
    expect(user.defaultAmount?.toString()).toBe("1000");
    expect(user.approvedAt).toBeInstanceOf(Date);
    expect(await audit()).toMatchObject([
      { action: "USER_APPROVED", actorId: admin.id, before: { status: "PENDING_APPROVAL" }, after: { status: "ACTIVE", defaultAmount: "1000.00" } },
    ]);
  });

  it("rejects with a reason, audited", async () => {
    await rejectUser(testDb, admin.id, donor.id, "Not part of the group");
    expect((await testDb.user.findUniqueOrThrow({ where: { id: donor.id } })).status).toBe("REJECTED");
    expect(await audit()).toMatchObject([{ action: "USER_REJECTED", reason: "Not part of the group" }]);
  });

  it("deactivates an active donor and revokes their sessions", async () => {
    await approveUser(testDb, admin.id, donor.id, "1000.00");
    await testDb.session.create({ data: { id: "s1", token: "t1", userId: donor.id, expiresAt: new Date(Date.now() + 1e6) } });
    await deactivateUser(testDb, admin.id, donor.id, "Left the group");
    expect((await testDb.user.findUniqueOrThrow({ where: { id: donor.id } })).status).toBe("INACTIVE");
    expect(await testDb.session.count({ where: { userId: donor.id } })).toBe(0);
    expect((await audit()).map((a) => a.action)).toEqual(["USER_APPROVED", "USER_DEACTIVATED"]);
  });

  it("refuses transitions from the wrong state, without auditing", async () => {
    await rejectUser(testDb, admin.id, donor.id, "No");
    await expect(approveUser(testDb, admin.id, donor.id, "1000.00")).rejects.toThrow(/rejected/);
    await expect(deactivateUser(testDb, admin.id, donor.id, "No")).rejects.toThrow(/rejected/);
    expect(await audit()).toHaveLength(1);
  });

  it("lets only one of two simultaneous decisions win", async () => {
    const results = await Promise.allSettled([
      approveUser(testDb, admin.id, donor.id, "1000.00"),
      rejectUser(testDb, admin.id, donor.id, "Duplicate click"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await audit()).toHaveLength(1);
  });

  it("lets an approved donor (with money columns set) sign in", async () => {
    const res = await signUp({ email: "rina@example.test", phone: "01712345678", proposedAmount: "800" });
    expect(res.status).toBe(200);
    const rina = await testDb.user.findUniqueOrThrow({ where: { email: "rina@example.test" } });
    await approveUser(testDb, admin.id, rina.id, "1000.00");
    const signIn = await auth.handler(
      new Request(`${BASE}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: BASE, "x-forwarded-for": "192.0.2.50" },
        body: JSON.stringify({ email: "rina@example.test", password: PASSWORD }),
      }),
    );
    expect(signIn.status).toBe(200);
    const session = await auth.api.getSession({ headers: new Headers({ cookie: signIn.headers.get("set-cookie") ?? "" }) });
    expect(session?.user).toMatchObject({ status: "ACTIVE", role: "DONOR" });
  });

  it("never changes admin accounts", async () => {
    await expect(deactivateUser(testDb, admin.id, admin.id, "oops")).rejects.toThrow(/Admin accounts/);
  });
});
