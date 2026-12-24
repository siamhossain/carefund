import { randomUUID } from "node:crypto";

import { createPrismaClient } from "@/server/prisma-client";

/** Client for integration tests; tests/setup.ts has already pointed DATABASE_URL at carefund_test. */
export const testDb = createPrismaClient();

/** Empty every table. TRUNCATE bypasses the row-level immutability triggers. */
export async function resetDb() {
  await testDb.$executeRawUnsafe(`
    TRUNCATE "AuditLog", "ReceiptAllocation", "Receipt", "Expense", "Transfer",
             "DonationConfirmation", "MonthlyContribution", "FundAccount",
             "ReminderLog", "PushSubscription", "Session", "Account", "Verification", "RateLimit", "User"
    RESTART IDENTITY CASCADE`);
}

export async function makeUser(overrides: { role?: "ADMIN" | "DONOR" } = {}) {
  const id = randomUUID();
  return testDb.user.create({
    data: { id, name: `User ${id.slice(0, 4)}`, email: `${id}@example.test`, status: "ACTIVE", role: overrides.role ?? "DONOR" },
  });
}

export const DEC_2026 = new Date(Date.UTC(2026, 11, 1));
