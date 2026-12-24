import { timingSafeEqual } from "node:crypto";

import { db } from "@/server/db";
import { runReminders } from "@/server/reminders";

/**
 * Daily at 03:00 UTC (9:00 Dhaka), see vercel.json. Vercel sends `Authorization: Bearer $CRON_SECRET`;
 * anything else is refused. Sends only on reminder days, and never the same reminder twice.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return new Response("Unauthorized", { status: 401 });
  }
  return Response.json(await runReminders(db));
}
