import { randomUUID } from "node:crypto";

import { hashPassword } from "better-auth/crypto";
import { z } from "zod";

import type { PrismaClient } from "@/generated/prisma/client";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/auth-rules";

const input = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
  password: z.string().min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`).max(MAX_PASSWORD_LENGTH),
});

/**
 * Admin-run password reset (email is not configured, so there is no self-service reset).
 * Sets a new password, signs the user out everywhere, and audits it.
 */
export async function resetPassword(db: PrismaClient, raw: { email: string; password: string }) {
  const { email, password } = input.parse(raw);
  const user = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) throw new Error(`No user with email ${email}`);
  const hash = await hashPassword(password);

  await db.$transaction(async (tx) => {
    const updated = await tx.account.updateMany({ where: { userId: user.id, providerId: "credential" }, data: { password: hash } });
    if (updated.count === 0) {
      await tx.account.create({ data: { id: randomUUID(), accountId: user.id, providerId: "credential", userId: user.id, password: hash } });
    }
    await tx.session.deleteMany({ where: { userId: user.id } });
    await tx.auditLog.create({
      data: { actorId: null, action: "PASSWORD_RESET", entityType: "User", entityId: user.id, reason: "Reset with npm run user:reset-password" },
    });
  });
}
