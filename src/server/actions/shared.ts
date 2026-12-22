import "server-only";

import { revalidatePath } from "next/cache";
import type { z } from "zod";

import { fieldErrors } from "@/lib/validation/users";
import { requireAdmin } from "@/server/auth/guards";
import { ServiceError } from "@/server/services/errors";

export type ActionState = { ok: boolean; message?: string; errors?: Record<string, string> } | null;

export function failure(err: unknown): ActionState {
  if (err instanceof ServiceError) return { ok: false, message: err.message };
  console.error(err);
  return { ok: false, message: "Something went wrong. Please try again." };
}

/** Admin Server Action pipeline: guard → validate → service → refresh pages. */
export async function adminAction<S extends z.ZodType>(
  schema: S,
  formData: FormData,
  work: (actorId: string, input: z.output<S>) => Promise<unknown>,
  done: string | ((result: unknown) => string),
  paths: string[],
): Promise<ActionState> {
  const { user } = await requireAdmin();
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };
  let result: unknown;
  try {
    result = await work(user.id, parsed.data);
  } catch (err) {
    return failure(err);
  }
  for (const p of paths) revalidatePath(p);
  return { ok: true, message: typeof done === "function" ? done(result) : done };
}
