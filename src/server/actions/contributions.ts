"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { requireActiveDonor, requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { notifyAdminsConfirmation } from "@/server/notify";
import { runReminders } from "@/server/reminders";
import { cancelConfirmation, confirmDonation, generateMonth } from "@/server/services/contributions";

import { type ActionState, failure } from "./shared";

export async function confirmDonationAction(): Promise<ActionState> {
  const { user } = await requireActiveDonor();
  try {
    const { id } = await confirmDonation(db, user.id);
    after(() => notifyAdminsConfirmation(db, id));
  } catch (err) {
    return failure(err);
  }
  revalidatePath("/donor");
  return { ok: true, message: "Thanks! An admin will verify your donation." };
}

export async function cancelConfirmationAction(): Promise<ActionState> {
  const { user } = await requireActiveDonor();
  try {
    await cancelConfirmation(db, user.id);
  } catch (err) {
    return failure(err);
  }
  revalidatePath("/donor");
  revalidatePath("/admin");
  return { ok: true, message: "Cancelled. Confirm again after you pay." };
}

export async function generateMonthAction(): Promise<ActionState> {
  const { user } = await requireAdmin();
  try {
    const created = await generateMonth(db, { actorId: user.id });
    revalidatePath("/admin");
    return { ok: true, message: created ? `Created ${created} new obligation(s).` : "This month is already up to date." };
  } catch (err) {
    return failure(err);
  }
}

/** Admin "Send reminders now": email (and later notify) every donor who hasn't paid this month. Once per day. */
export async function sendRemindersNowAction(): Promise<ActionState> {
  const { user } = await requireAdmin();
  try {
    const run = await runReminders(db, { manualBy: user.id });
    revalidatePath("/admin");
    if (run.donors === 0) return { ok: true, message: "Everyone has paid or confirmed this month. No reminders needed." };
    const sent = run.sent.EMAIL + run.sent.PUSH;
    if (sent === 0 && run.failed === 0) return { ok: true, message: "Reminders were already sent today. Try again tomorrow." };
    const parts = [`Sent ${run.sent.EMAIL} reminder email${run.sent.EMAIL === 1 ? "" : "s"}`];
    if (run.sent.PUSH) parts.push(`${run.sent.PUSH} notification${run.sent.PUSH === 1 ? "" : "s"}`);
    const msg = `${parts.join(" and ")}.${run.failed ? ` ${run.failed} failed; see the server log.` : ""}`;
    return { ok: run.failed === 0, message: msg };
  } catch (err) {
    return failure(err);
  }
}

