"use server";

import { headers } from "next/headers";

import { pushSubscriptionSchema } from "@/lib/validation/push";
import { requireActiveDonor } from "@/server/auth/guards";
import { db } from "@/server/db";
import { sendPush } from "@/server/push";
import { removePushSubscription, savePushSubscription } from "@/server/services/push-subscriptions";

import type { ActionState } from "./shared";

/** Donor turned notifications on: save this device and send a "you're all set" notification. */
export async function enablePushAction(subscription: unknown): Promise<ActionState> {
  const { user } = await requireActiveDonor();
  const parsed = pushSubscriptionSchema.safeParse(subscription);
  if (!parsed.success) return { ok: false, message: "This browser sent an invalid subscription. Please try again." };
  await savePushSubscription(db, user.id, parsed.data, (await headers()).get("user-agent"));
  await sendPush(db, user.id, {
    title: "Notifications are on ✓",
    body: "CareFund will remind you when a donation is due and tell you when a payment is received.",
    url: "/donor",
    tag: "welcome",
  }, { endpoint: parsed.data.endpoint });
  return { ok: true };
}

/** Donor turned notifications off on this device. */
export async function disablePushAction(endpoint: unknown): Promise<ActionState> {
  const { user } = await requireActiveDonor();
  if (typeof endpoint !== "string" || endpoint.length > 1000) return { ok: false };
  await removePushSubscription(db, user.id, endpoint);
  return { ok: true };
}
