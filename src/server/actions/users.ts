"use server";

import { revalidatePath } from "next/cache";

import { approveSchema, fieldErrors, userReasonSchema } from "@/lib/validation/users";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { ServiceError } from "@/server/services/errors";
import { approveUser, deactivateUser, rejectUser } from "@/server/services/users";

export type ActionState = { ok: boolean; message?: string; errors?: Record<string, string> } | null;

/** Guard → validate → service → refresh. Unexpected errors are logged, never shown raw. */
async function run<T>(
  schema: { safeParse(input: unknown): { success: true; data: T } | { success: false; error: import("zod").ZodError } },
  formData: FormData,
  work: (actorId: string, input: T) => Promise<unknown>,
  done: string,
): Promise<ActionState> {
  const { user } = await requireAdmin();
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };
  try {
    await work(user.id, parsed.data);
  } catch (err) {
    if (err instanceof ServiceError) return { ok: false, message: err.message };
    console.error(err);
    return { ok: false, message: "Something went wrong. Please try again." };
  }
  revalidatePath("/admin/users");
  return { ok: true, message: done };
}

export async function approveUserAction(_: ActionState, formData: FormData) {
  return run(approveSchema, formData, (actor, i) => approveUser(db, actor, i.userId, i.defaultAmount), "Approved.");
}

export async function rejectUserAction(_: ActionState, formData: FormData) {
  return run(userReasonSchema, formData, (actor, i) => rejectUser(db, actor, i.userId, i.reason), "Rejected.");
}

export async function deactivateUserAction(_: ActionState, formData: FormData) {
  return run(userReasonSchema, formData, (actor, i) => deactivateUser(db, actor, i.userId, i.reason), "Deactivated.");
}
