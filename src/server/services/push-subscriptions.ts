import type { PrismaClient } from "@/generated/prisma/client";
import type { PushSubscriptionInput } from "@/lib/validation/push";

type Db = Pick<PrismaClient, "pushSubscription">;

/**
 * Remember a device that allowed notifications. The endpoint is unique per browser install; if it
 * was saved for someone else (a shared phone, another login), it now belongs to this user.
 */
export async function savePushSubscription(db: Db, userId: string, sub: PushSubscriptionInput, userAgent: string | null) {
  await db.pushSubscription.upsert({
    where: { endpoint: sub.endpoint },
    create: { userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent: userAgent?.slice(0, 300) ?? null },
    update: { userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent: userAgent?.slice(0, 300) ?? null },
  });
}

/** Forget a device (the donor turned notifications off). Only their own. */
export async function removePushSubscription(db: Db, userId: string, endpoint: string) {
  await db.pushSubscription.deleteMany({ where: { userId, endpoint } });
}
