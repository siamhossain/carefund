/**
 * Interactive first-admin setup:  npm run admin:create
 * Uses DATABASE_URL from .env. Password input is hidden.
 */
import "dotenv/config";

import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";

import { z } from "zod";

import { createPrismaClient } from "@/server/prisma-client";

import { createAdmin } from "./create-admin-core";

/** Read a line without echoing it (raw TTY mode). */
function askHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          cleanup();
          stdout.write("\n");
          return resolve(value);
        }
        if (ch === "\u0003") {
          cleanup();
          stdout.write("\n");
          return reject(new Error("Cancelled"));
        }
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else if (ch >= " ") value += ch;
      }
    };
    const cleanup = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
    };
    stdin.on("data", onData);
  });
}

async function main() {
  if (!stdin.isTTY) throw new Error("Run this in an interactive terminal.");

  const rl = createInterface({ input: stdin, output: stdout });
  const name = await rl.question("Admin name: ");
  const email = await rl.question("Admin email: ");
  rl.close();

  const password = await askHidden("Password (hidden): ");
  const confirm = await askHidden("Confirm password: ");
  if (password !== confirm) throw new Error("Passwords do not match");

  const db = createPrismaClient();
  try {
    const user = await createAdmin(db, { name, email, password });
    console.log(`\nAdmin created: ${user.email}. Sign in at ${process.env.BETTER_AUTH_URL ?? "http://localhost:3000"}/login`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => {
  const message = err instanceof z.ZodError ? err.issues.map((i) => i.message).join("; ") : (err as Error).message;
  console.error(`\nCould not create admin: ${message}`);
  process.exitCode = 1;
});
