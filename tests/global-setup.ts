import "dotenv/config";

import { execFileSync } from "node:child_process";

/** Bring carefund_test up to the latest migrations once per `vitest` run. */
export default function setup() {
  const testUrl = process.env.TEST_DATABASE_URL;
  if (!testUrl || !new URL(testUrl).pathname.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must point at a *_test database (see .env.example)");
  }
  // dotenv never overrides variables already set, so prisma.config.ts sees the test URL.
  execFileSync("npx", ["--no-install", "prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: testUrl },
    stdio: "inherit",
  });
}
