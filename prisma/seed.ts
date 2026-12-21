/**
 * Fictional development data. Wipes and refills carefund_dev only.
 * Run with: npm run db:seed   (or automatically after `prisma migrate reset`)
 *
 * Seeded users have no passwords and cannot log in; create a real admin with
 * `npm run admin:create` (Phase 2). All names, phones and references are invented.
 */
import "dotenv/config";

import { randomUUID } from "node:crypto";

import type { Prisma, UserStatus } from "@/generated/prisma/client";
import { addMonths, currentPeriod } from "@/lib/period";
import { createPrismaClient } from "@/server/prisma-client";

const url = process.env.DATABASE_URL ?? "";
if (!new URL(url).pathname.endsWith("_dev")) {
  throw new Error(`Refusing to seed: DATABASE_URL must point at a *_dev database, got ${url}`);
}

const db = createPrismaClient(url);

const THIS_MONTH = currentPeriod();
const LAST_MONTH = addMonths(THIS_MONTH, -1);
const TWO_AGO = addMonths(THIS_MONTH, -2);

/** A timestamp a few days into a period (UTC; fine for fake data). */
const dayIn = (period: Date, day: number) => new Date(period.getTime() + (day - 1) * 86_400_000 + 10 * 3_600_000);

type SeedUser = {
  name: string;
  email: string;
  status: UserStatus;
  role?: "ADMIN" | "DONOR";
  phone?: string;
  proposed?: string;
  amount?: string;
  approved?: Date;
};

const users: SeedUser[] = [
  { name: "Seed Admin", email: "admin@carefund.test", status: "ACTIVE", role: "ADMIN", approved: TWO_AGO },
  { name: "Rafiq Demo", email: "rafiq@carefund.test", status: "ACTIVE", phone: "01700000001", amount: "1000.00", approved: TWO_AGO },
  { name: "Nusrat Sample", email: "nusrat@carefund.test", status: "ACTIVE", phone: "01700000002", amount: "1500.00", approved: TWO_AGO },
  { name: "Tanvir Example", email: "tanvir@carefund.test", status: "ACTIVE", phone: "01700000003", amount: "500.00", approved: TWO_AGO },
  { name: "Farzana Test", email: "farzana@carefund.test", status: "ACTIVE", phone: "01700000004", amount: "2000.00", approved: LAST_MONTH },
  { name: "Imran Placeholder", email: "imran@carefund.test", status: "ACTIVE", phone: "01700000005", amount: "1000.00", approved: THIS_MONTH },
  { name: "Sadia Pending", email: "sadia@carefund.test", status: "PENDING_APPROVAL", phone: "01700000006", proposed: "800.00" },
  { name: "Arif Pending", email: "arif@carefund.test", status: "PENDING_APPROVAL", phone: "01700000007", proposed: "1200.00" },
  { name: "Mitu Rejected", email: "mitu@carefund.test", status: "REJECTED", phone: "01700000008", proposed: "300.00" },
  { name: "Kamal Inactive", email: "kamal@carefund.test", status: "INACTIVE", phone: "01700000009", amount: "1000.00", approved: TWO_AGO },
];

async function main() {
  // TRUNCATE bypasses the row-level void-only/append-only triggers, which is what a reseed needs.
  await db.$executeRawUnsafe(`
    TRUNCATE "AuditLog", "ReceiptAllocation", "Receipt", "Expense", "Transfer",
             "DonationConfirmation", "MonthlyContribution", "FundAccount",
             "Session", "Account", "Verification", "RateLimit", "User"
    RESTART IDENTITY CASCADE`);

  // ── Users ──
  const byEmail = new Map<string, string>();
  for (const u of users) {
    const id = randomUUID();
    byEmail.set(u.email, id);
    await db.user.create({
      data: {
        id,
        name: u.name,
        email: u.email,
        emailVerified: true,
        role: u.role ?? "DONOR",
        status: u.status,
        phone: u.phone,
        proposedAmount: u.proposed ?? u.amount,
        defaultAmount: u.amount,
        approvedAt: u.approved ? dayIn(u.approved, 2) : null,
      },
    });
  }
  const id = (email: string) => byEmail.get(`${email}@carefund.test`)!;
  const admin = id("admin");

  // ── Fund accounts ──
  const bkash = await db.fundAccount.create({ data: { name: "bKash Main", type: "BKASH" } });
  const bank = await db.fundAccount.create({ data: { name: "Bank Savings", type: "BANK" } });

  // ── Monthly contributions: approval month → this month, active donors only ──
  const contributions = new Map<string, { id: string; expected: string }>(); // key: email|yyyy-mm
  const key = (email: string, p: Date) => `${email}|${p.toISOString().slice(0, 7)}`;
  for (const u of users) {
    if (u.status !== "ACTIVE" || u.role === "ADMIN" || !u.amount || !u.approved) continue;
    for (let p = u.approved; p <= THIS_MONTH; p = addMonths(p, 1)) {
      // One fictional hardship override: Tanvir pays half last month.
      const override = u.email.startsWith("tanvir") && p.getTime() === LAST_MONTH.getTime();
      const expected = override ? "250.00" : u.amount;
      const c = await db.monthlyContribution.create({
        data: {
          userId: id(u.email.split("@")[0]),
          period: p,
          expectedAmount: expected,
          overrideReason: override ? "Hardship: agreed half amount for this month" : null,
        },
      });
      contributions.set(key(u.email.split("@")[0], p), { id: c.id, expected });
    }
  }

  /** Confirmation (verified) + receipt + allocation, like the Phase 5 verify flow. */
  async function paid(email: string, period: Date, amount: string, allocate: string, opts: Partial<Prisma.ReceiptUncheckedCreateInput> = {}) {
    const contribution = contributions.get(key(email, period))!;
    const confirmation = await db.donationConfirmation.create({
      data: { userId: id(email), period, status: "VERIFIED", submittedAt: dayIn(period, 3), reviewedAt: dayIn(period, 4), reviewedById: admin },
    });
    const receipt = await db.receipt.create({
      data: {
        userId: id(email),
        accountId: bkash.id,
        amount,
        receivedAt: dayIn(period, 3),
        channel: "BKASH",
        reference: `TRX-FAKE-${Math.floor(Math.random() * 1e8)}`,
        confirmationId: confirmation.id,
        recordedById: admin,
        ...opts,
      },
    });
    await db.receiptAllocation.create({ data: { receiptId: receipt.id, contributionId: contribution.id, amount: allocate } });
    return receipt;
  }

  // Two months ago: everyone due paid in full.
  await paid("rafiq", TWO_AGO, "1000.00", "1000.00");
  await paid("nusrat", TWO_AGO, "1500.00", "1500.00", { accountId: bank.id, channel: "BANK", reference: "BANK-FAKE-0001" });
  await paid("tanvir", TWO_AGO, "500.00", "500.00");

  // Last month: Rafiq overpaid (200 stays as unallocated credit), Nusrat partial,
  // Tanvir paid his overridden 250, Farzana unpaid.
  await paid("rafiq", LAST_MONTH, "1200.00", "1000.00");
  await paid("nusrat", LAST_MONTH, "700.00", "700.00");
  await paid("tanvir", LAST_MONTH, "250.00", "250.00");

  // Voided receipt + re-record: wrong amount typed, voided, recorded again.
  const wrong = await paid("farzana", THIS_MONTH, "20000.00", "2000.00");
  await db.receipt.update({
    where: { id: wrong.id },
    data: { voidedAt: dayIn(THIS_MONTH, 5), voidedById: admin, voidReason: "Typo: entered 20000 instead of 2000" },
  });
  const redo = await db.receipt.create({
    data: {
      userId: id("farzana"), accountId: bkash.id, amount: "2000.00", receivedAt: dayIn(THIS_MONTH, 3), channel: "BKASH",
      reference: "TRX-FAKE-REDO", confirmationId: wrong.confirmationId, recordedById: admin,
    },
  });
  // Allocations are append-only: the voided receipt's allocation stays but no longer counts.
  // Re-allocating to the same month is a new row against the new receipt.
  await db.receiptAllocation.create({
    data: { receiptId: redo.id, contributionId: contributions.get(key("farzana", THIS_MONTH))!.id, amount: "2000.00" },
  });

  // This month: pending confirmations awaiting the admin.
  for (const email of ["rafiq", "imran"]) {
    await db.donationConfirmation.create({ data: { userId: id(email), period: THIS_MONTH, submittedAt: dayIn(THIS_MONTH, 2) } });
  }
  // Nusrat: rejected once (history), then resubmitted.
  await db.donationConfirmation.create({
    data: {
      userId: id("nusrat"), period: THIS_MONTH, status: "REJECTED", rejectReason: "No matching bKash transaction found",
      submittedAt: dayIn(THIS_MONTH, 1), reviewedAt: dayIn(THIS_MONTH, 2), reviewedById: admin,
    },
  });
  await db.donationConfirmation.create({ data: { userId: id("nusrat"), period: THIS_MONTH, submittedAt: dayIn(THIS_MONTH, 3) } });

  // ── Expenses and transfers ──
  await db.expense.create({
    data: { accountId: bkash.id, amount: "3500.00", date: dayIn(LAST_MONTH, 10), description: "Medicine for patient A (fictional)", category: "Medicine", recordedById: admin },
  });
  const dup = await db.expense.create({
    data: { accountId: bkash.id, amount: "3500.00", date: dayIn(LAST_MONTH, 10), description: "Medicine for patient A (fictional)", category: "Medicine", recordedById: admin },
  });
  await db.expense.update({
    where: { id: dup.id },
    data: { voidedAt: dayIn(LAST_MONTH, 11), voidedById: admin, voidReason: "Duplicate entry" },
  });
  await db.expense.create({
    data: { accountId: bank.id, amount: "1000.00", date: dayIn(THIS_MONTH, 4), description: "Diagnostic test for patient B (fictional)", category: "Diagnostics", reference: "INV-FAKE-17", recordedById: admin },
  });
  await db.transfer.create({
    data: { fromAccountId: bkash.id, toAccountId: bank.id, amount: "2000.00", date: dayIn(LAST_MONTH, 20), note: "Move surplus to savings", recordedById: admin },
  });

  await db.auditLog.create({
    data: { actorId: null, action: "SEED", entityType: "System", entityId: "seed", after: { users: users.length }, reason: "Fictional development data" },
  });

  console.log(`Seeded ${users.length} users, ${contributions.size} contributions into ${new URL(url).pathname.slice(1)}.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
