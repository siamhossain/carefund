/**
 * Reset a user's password:  npm run user:reset-password
 * Tell the user their new password in person or by phone; they are signed out everywhere.
 */
import "dotenv/config";

import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";

import { z } from "zod";

import { createPrismaClient } from "@/server/prisma-client";

import { askHidden } from "./prompt";
import { resetPassword } from "./reset-password-core";

async function main() {
  if (!stdin.isTTY) throw new Error("Run this in an interactive terminal.");
  const rl = createInterface({ input: stdin, output: stdout });
  const email = await rl.question("User email: ");
  rl.close();
  const password = await askHidden("New password (hidden): ");
  if (password !== (await askHidden("Confirm password: "))) throw new Error("Passwords do not match");

  const db = createPrismaClient();
  try {
    await resetPassword(db, { email, password });
    console.log(`\nPassword reset for ${email.trim().toLowerCase()}. They have been signed out everywhere.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => {
  const message = err instanceof z.ZodError ? err.issues.map((i) => i.message).join("; ") : (err as Error).message;
  console.error(`\nCould not reset password: ${message}`);
  process.exitCode = 1;
});
