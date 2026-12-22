import { z } from "zod";

import { amountSchema, reasonSchema } from "./users";

const id = (what: string) => z.string().min(1, `Choose ${what}`);
const optionalText = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);

/** "2026-12-05" → DATE value (UTC midnight), not in the future (Asia/Dhaka). */
export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date")
  .transform((s) => new Date(`${s}T00:00:00Z`))
  .refine((d) => !Number.isNaN(d.getTime()) && d.getTime() <= Date.now() + 6 * 3_600_000, "The date cannot be in the future");

export const accountSchema = z.object({
  name: z.string().trim().min(2, "Give the account a name").max(50),
  type: z.enum(["BANK", "BKASH", "OTHER"], "Choose a type"),
});

export const accountActiveSchema = z.object({ accountId: id("an account"), active: z.enum(["true", "false"]).transform((v) => v === "true") });

export const expenseSchema = z.object({
  accountId: id("an account"),
  amount: amountSchema,
  date: dateSchema,
  description: z.string().trim().min(3, "Describe the expense").max(200),
  category: z.string().trim().min(2, "Choose a category").max(50),
  reference: optionalText(100),
});

export const transferSchema = z
  .object({ fromAccountId: id("the source account"), toAccountId: id("the destination account"), amount: amountSchema, date: dateSchema, note: optionalText(200) })
  .refine((t) => t.fromAccountId !== t.toAccountId, { message: "Choose two different accounts", path: ["toAccountId"] });

export const voidSchema = z.object({ id: id("a row"), reason: reasonSchema });

export const EXPENSE_CATEGORIES = ["Medicine", "Hospital", "Diagnostics", "Surgery", "Transport", "Food", "Other"];
