import { z } from "zod";

import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/auth-rules";
import { normalizeMoney } from "@/lib/money";

/** Shared by the browser forms, the sign-up hook and the admin actions. */

/** "+880 1712-345678" / "8801712345678" / "01712345678" → "01712345678" */
export function normalizePhone(input: string): string {
  const digits = input.replace(/[\s()-]/g, "").replace(/^\+?88(?=01)/, "");
  return digits;
}

/** 11 digits starting with 013–019 (after normalizePhone). */
export const isBdMobile = (v: string) => /^01[3-9]\d{8}$/.test(v);

export const phoneSchema = z
  .string()
  .transform(normalizePhone)
  .refine(isBdMobile, "Enter a Bangladeshi mobile number: 11 digits starting with 01");

export const amountSchema = z.string().transform((value, ctx) => {
  const amount = normalizeMoney(value);
  if (!amount) {
    ctx.addIssue({ code: "custom", message: "Enter an amount in taka, e.g. 1000 or 1000.50" });
    return z.NEVER;
  }
  return amount;
});

export const nameSchema = z.string().trim().min(2, "Enter your full name").max(100);

export const reasonSchema = z.string().trim().min(3, "Give a short reason").max(500);

/** A checkbox: "on" when ticked, absent when not. */
const checkbox = z.literal("on").optional().transform((v) => v === "on");

export const registrationSchema = z.object({
  name: nameSchema,
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
  phone: phoneSchema,
  proposedAmount: amountSchema,
  amountVaries: checkbox, // only a request: the admin decides at approval
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `At least ${MIN_PASSWORD_LENGTH} characters`)
    .max(MAX_PASSWORD_LENGTH, `At most ${MAX_PASSWORD_LENGTH} characters`),
});

export const approveSchema = z.object({
  userId: z.string().min(1),
  defaultAmount: amountSchema,
  amountVaries: checkbox,
});
export const amountVariesSchema = z.object({
  userId: z.string().min(1),
  amountVaries: z.enum(["true", "false"]).transform((v) => v === "true"),
});
export const userReasonSchema = z.object({ userId: z.string().min(1), reason: reasonSchema });

/** First message per field, for showing next to inputs. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}
