"use server";

import { revalidatePath } from "next/cache";

import { requireActiveDonor, requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { confirmDonation, generateMonth } from "@/server/services/contributions";

import { type ActionState, failure } from "./shared";

export async function confirmDonationAction(): Promise<ActionState> {
  const { user } = await requireActiveDonor();
  try {
    await confirmDonation(db, user.id);
  } catch (err) {
    return failure(err);
  }
  revalidatePath("/donor");
  return { ok: true, message: "Thanks! An admin will verify your donation." };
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
