import "server-only";

import { sendNotification, setVapidDetails } from "web-push";

import type { PrismaClient } from "@/generated/prisma/client";
import { appUrl } from "@/server/emails/layout";

export type PushMessage = { title: string; body: string; url: string; tag?: string };

/** Notifications "sent" during tests, newest last. */
export const pushOutbox: (PushMessage & { userId: string; endpoint: string })[] = [];

type Db = Pick<PrismaClient, "pushSubscription">;

let configured = false;
function configure() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return false;
  if (!configured) {
    const from = process.env.EMAIL_FROM;
    setVapidDetails(from ? `mailto:${from}` : appUrl(), publicKey, privateKey);
    configured = true;
  }
  return true;
}

/**
 * Send a phone notification to every device the user turned notifications on for. Returns how many
 * devices accepted it (`only` limits it to one device). Devices that unsubscribed or expired (404/410) are forgotten. Never throws.
 *
 * - Tests: nothing is sent; messages go to `pushOutbox`.
 * - No VAPID keys: printed to the terminal.
 */
export async function sendPush(db: Db, userId: string, message: PushMessage, only?: { endpoint: string }): Promise<number> {
  const subs = await db.pushSubscription.findMany({ where: { userId, ...(only ? { endpoint: only.endpoint } : {}) }, select: { id: true, endpoint: true, p256dh: true, auth: true } });
  if (subs.length === 0) return 0;

  if (process.env.NODE_ENV === "test") {
    for (const s of subs) pushOutbox.push({ ...message, userId, endpoint: s.endpoint });
    return subs.length;
  }
  if (!configure()) {
    console.info(`[push not configured] To user ${userId} (${subs.length} device(s)): ${message.title} | ${message.body}`);
    return 0;
  }

  const payload = JSON.stringify({ ...message, url: message.url.startsWith("http") ? message.url : `${appUrl()}${message.url}` });
  let delivered = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24, urgency: "normal", timeout: 10_000 });
        delivered++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await db.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
        } else {
          console.error(`[push] device ${s.id} failed (${status ?? "no status"}):`, err);
        }
      }
    }),
  );
  return delivered;
}
