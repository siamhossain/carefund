import { randomUUID } from "node:crypto";

import { hashPassword } from "better-auth/crypto";
import { z } from "zod";

import type { PrismaClient } from "@/generated/prisma/client";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/auth-rules";

export const adminInput = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
    .max(MAX_PASSWORD_LENGTH, `Password must be at most ${MAX_PASSWORD_LENGTH} characters`),
});

export type AdminInput = z.input<typeof adminInput>;

/**
 * Creates an ACTIVE admin with a Better Auth credential account, plus an audit entry.
 * The only way to create an admin: there is no public admin path.
 */
export async function createAdmin(db: PrismaClient, raw: AdminInput) {
  const input = adminInput.parse(raw);

  if (await db.user.findUnique({ where: { email: input.email }, select: { id: true } })) {
    throw new Error(`A user with email ${input.email} already exists`);
  }

  const passwordHash = await hashPassword(input.password); // same scrypt format Better Auth verifies
  const userId = randomUUID();

  return db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        id: userId,
        name: input.name,
        email: input.email,
        emailVerified: true,
        role: "ADMIN",
        status: "ACTIVE",
        approvedAt: new Date(),
      },
    });
    await tx.account.create({
      data: { id: randomUUID(), accountId: userId, providerId: "credential", userId, password: passwordHash },
    });
    await tx.auditLog.create({
      data: {
        actorId: null,
        action: "ADMIN_CREATED",
        entityType: "User",
        entityId: userId,
        after: { email: input.email, role: "ADMIN", status: "ACTIVE" },
        reason: "Created with npm run admin:create",
      },
    });
    return user;
  });
}
