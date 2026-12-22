"use server";

import { revalidatePath } from "next/cache";

import { requireActiveDonor, requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { confirmDonation, generateMonth } from "@/server/services/contributions";
import { ServiceError } from "@/server/services/errors";

import type { ActionState } from "./users";

function failure(err: unknown): ActionState {
  if (err instanceof ServiceError) return { ok: false, message: err.message };
  console.error(err);
  return { ok: false, message: "Something went wrong. Please try again." };
}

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
