import { z } from "zod";

import { amountSchema, reasonSchema } from "./users";

const id = (what: string) => z.string().min(1, `Choose ${what}`);

/** "2026-12" → first of month (UTC midnight, the period convention). */
export const periodSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose a month")
  .transform((s) => new Date(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, 1)));

/** "2026-12-05" (a date in Asia/Dhaka) → that day's Dhaka midnight. Not in the future. */
export const receivedOnSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the date the money arrived")
  .transform((s) => new Date(`${s}T00:00:00+06:00`))
  .refine((d) => !Number.isNaN(d.getTime()) && d.getTime() <= Date.now(), "The date cannot be in the future");

const receiptFields = {
  amount: amountSchema,
  accountId: id("a fund account"),
  receivedAt: receivedOnSchema,
  reference: z.string().trim().max(100).optional().transform((v) => v || null),
};

export const verifySchema = z.object({ confirmationId: id("a confirmation"), ...receiptFields });
export const recordReceiptSchema = z.object({ userId: id("a donor"), period: periodSchema, ...receiptFields });
export const rejectConfirmationSchema = z.object({ confirmationId: id("a confirmation"), reason: reasonSchema });
export const voidReceiptSchema = z.object({ receiptId: id("a receipt"), reason: reasonSchema });
export const changeReceiptAccountSchema = z.object({ receiptId: id("a receipt"), accountId: id("a fund account") });
export const applyCreditSchema = z.object({ receiptId: id("a receipt"), period: periodSchema });

/** "2026-12-01" date-only string (report ranges). */
export const dayStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)));

/** Override amount: any normal amount, or 0 to waive the month. */
const zeroSchema = z.string().trim().regex(/^0+(\.0{1,2})?$/).transform(() => "0.00");
export const overrideSchema = z.object({
  contributionId: z.string().min(1),
  amount: z.union([zeroSchema, amountSchema], "Enter an amount in taka (0 waives the month)"),
  reason: reasonSchema,
});
