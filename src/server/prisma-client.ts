import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";

/**
 * Plain factory, safe outside Next (seed, scripts, tests). App code imports `db` from ./db.
 *
 * Neon (production on Vercel) uses Neon's serverless driver, which connects over WebSockets and
 * copes with serverless functions being frozen between requests. Plain TCP pools there failed
 * with "Authentication timed out" / "Connection terminated unexpectedly". Local Postgres (dev, test)
 * keeps the standard `pg` driver.
 */
export function createPrismaClient(connectionString = process.env.DATABASE_URL): PrismaClient {
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }
  const adapter = isNeon(connectionString)
    ? new PrismaNeon({ connectionString })
    : new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}

function isNeon(connectionString: string) {
  try {
    return new URL(connectionString).hostname.endsWith(".neon.tech");
  } catch {
    return false;
  }
}
