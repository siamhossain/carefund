import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { auth } from "@/server/auth/auth";
import { approveUser, deactivateUser, deleteDonor, rejectUser } from "@/server/services/users";

import { DEC_2026, makeUser, resetDb, testDb } from "./helpers/db";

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

  it("stores the donor's 'amount may change' request, off unless they ticked it", async () => {
    const phone = "01712345678";
    expect((await signUp({ phone, proposedAmount: "2000", amountVaries: true })).status).toBe(200);
    expect((await signUp({ email: "b@example.test", phone: "01812345678", proposedAmount: "2000" })).status).toBe(200);
    const saved = await testDb.user.findMany({ orderBy: { email: "asc" }, select: { amountVaries: true, status: true } });
    expect(saved).toEqual([
      { amountVaries: false, status: "PENDING_APPROVAL" },
      { amountVaries: true, status: "PENDING_APPROVAL" },
    ]);
  });

  it("lets the admin untick the request when approving", async () => {
    await signUp({ phone: "01712345678", proposedAmount: "2000", amountVaries: true });
    const u = await testDb.user.update({ where: { email: "rina@example.test" }, data: { emailVerified: true } });
    const boss = await makeUser({ role: "ADMIN" });
    await approveUser(testDb, boss.id, u.id, "2000.00", false);
    expect(await testDb.user.findUnique({ where: { id: u.id } })).toMatchObject({ status: "ACTIVE", amountVaries: false });
  });

  it("gives a signed-in donor no way to change it themselves", async () => {
    await signUp({ phone: "01712345678", proposedAmount: "2000" });
    await testDb.user.update({ where: { email: "rina@example.test" }, data: { emailVerified: true, status: "ACTIVE" } });
    const call = (path: string, body: unknown, cookie = "") =>
      auth.handler(new Request(`${BASE}/api/auth${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: BASE, cookie, "x-forwarded-for": `198.51.100.${++ip}` },
        body: JSON.stringify(body),
      }));
    const login = await call("/sign-in/email", { email: "rina@example.test", password: PASSWORD });
    expect(login.status).toBe(200);
    const res = await call("/update-user", { amountVaries: true, phone: "01999999999" }, login.headers.get("set-cookie") ?? "");
    expect(res.status).toBe(404);
    expect(await testDb.user.findUnique({ where: { email: "rina@example.test" } })).toMatchObject({ amountVaries: false, phone: "01712345678" });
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
      data: { id: "donor-1", name: "D", email: "d@example.test", emailVerified: true, status: "PENDING_APPROVAL", proposedAmount: "800.00" },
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

  it("refuses to approve a donor who hasn't confirmed their email", async () => {
    await testDb.user.update({ where: { id: donor.id }, data: { emailVerified: false } });
    await expect(approveUser(testDb, admin.id, donor.id, "1000.00")).rejects.toThrow(/confirmed their email/);
    expect(await testDb.user.findUniqueOrThrow({ where: { id: donor.id } })).toMatchObject({ status: "PENDING_APPROVAL" });
  });

  it("lets an approved donor (with money columns set) sign in", async () => {
    const res = await signUp({ email: "rina@example.test", phone: "01712345678", proposedAmount: "800" });
    expect(res.status).toBe(200);
    const rina = await testDb.user.update({ where: { email: "rina@example.test" }, data: { emailVerified: true } });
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

describe("deleteDonor", () => {
  async function donorWithHistory() {
    const admin = await makeUser({ role: "ADMIN" });
    const donor = await makeUser();
    const account = await testDb.fundAccount.create({ data: { name: "bKash", type: "BKASH" } });
    const month = await testDb.monthlyContribution.create({ data: { userId: donor.id, period: DEC_2026, expectedAmount: "500.00" } });
    const confirmation = await testDb.donationConfirmation.create({ data: { userId: donor.id, period: DEC_2026 } });
    const receipt = await testDb.receipt.create({
      data: {
        userId: donor.id, accountId: account.id, amount: "700.00", receivedAt: new Date(), channel: "BKASH",
        confirmationId: confirmation.id, recordedById: admin.id,
      },
    });
    await testDb.receiptAllocation.create({ data: { receiptId: receipt.id, contributionId: month.id, amount: "500.00" } });
    await testDb.auditLog.create({ data: { actorId: donor.id, action: "DONATION_CONFIRMED", entityType: "DonationConfirmation", entityId: confirmation.id } });
    await testDb.session.create({ data: { id: "s1", token: "t1", userId: donor.id, expiresAt: new Date(Date.now() + 60_000) } });
    return { admin, donor, receipt };
  }

  it("refuses active donors (deactivate first) and admins", async () => {
    const { admin, donor } = await donorWithHistory();
    await expect(deleteDonor(testDb, admin.id, donor.id, "x")).rejects.toThrow(/Deactivate .* first/);
    await expect(deleteDonor(testDb, admin.id, admin.id, "x")).rejects.toThrow(/Admin accounts/);
    expect(await testDb.user.count()).toBe(2);
  });

  it("erases a deactivated donor with their money history, keeping the audit trail", async () => {
    const { admin, donor } = await donorWithHistory();
    await deactivateUser(testDb, admin.id, donor.id, "Left the group");
    await deleteDonor(testDb, admin.id, donor.id, "Asked to be removed");

    expect(await testDb.user.findUnique({ where: { id: donor.id } })).toBeNull();
    expect(await testDb.receipt.count()).toBe(0);
    expect(await testDb.receiptAllocation.count()).toBe(0);
    expect(await testDb.donationConfirmation.count()).toBe(0);
    expect(await testDb.monthlyContribution.count()).toBe(0);
    expect(await testDb.session.count()).toBe(0);
    // The donor's own audit entry stays, without the link to the erased account.
    expect(await testDb.auditLog.findFirst({ where: { action: "DONATION_CONFIRMED" } })).toMatchObject({ actorId: null });
    expect(await testDb.auditLog.findFirst({ where: { action: "USER_DELETED" } })).toMatchObject({
      actorId: admin.id, entityId: donor.id, reason: "Asked to be removed",
      before: { name: donor.name, status: "INACTIVE", receipts: 1, receivedTotal: "700.00", confirmations: 1 },
    });
  });

  it("deletes a rejected sign-up", async () => {
    const admin = await makeUser({ role: "ADMIN" });
    const pending = await testDb.user.create({ data: { id: "p1", name: "P", email: "p@x.test", status: "PENDING_APPROVAL" } });
    await rejectUser(testDb, admin.id, pending.id, "Not a member");
    await deleteDonor(testDb, admin.id, pending.id, "Clean up");
    expect(await testDb.user.findUnique({ where: { id: pending.id } })).toBeNull();
  });

  it("keeps the database protections on outside a delete", async () => {
    const { admin, donor, receipt } = await donorWithHistory();
    await deactivateUser(testDb, admin.id, donor.id, "Left");
    await expect(testDb.receipt.delete({ where: { id: receipt.id } })).rejects.toThrow(/cannot be deleted/);
    await expect(testDb.auditLog.updateMany({ data: { actorId: null } })).rejects.toThrow(/append-only/);
    await expect(testDb.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('carefund.erase_donor', 'on', true)`;
      await tx.auditLog.deleteMany({});
    })).rejects.toThrow(/AuditLog rows are kept/);
  });
});
