"use server";

import { after } from "next/server";

import {
  applyCreditSchema, changeReceiptAccountSchema, recordReceiptSchema, rejectConfirmationSchema, verifySchema, voidReceiptSchema,
} from "@/lib/validation/receipts";
import { db } from "@/server/db";
import { sendReceiptEmail } from "@/server/notify";
import {
  applyCredit, changeReceiptAccount, deleteVoidedReceipt, recordReceipt, rejectConfirmation, undoVerification, verifyConfirmation,
  voidReceipt,
} from "@/server/services/receipts";

import { idSchema } from "@/lib/validation/ledger";

import { type ActionState, adminAction } from "./shared";

const paths = ["/admin/confirmations", "/admin/receipts", "/admin", "/donor"];

type Result = { allocated: { toFixed(n: number): string }; credit: { toFixed(n: number): string } };
/** Email the donor their receipt once the response is sent (never slows down or fails the action). */
const emailReceipt = <T extends { receipt: { id: string } }>(r: T) => {
  after(() => sendReceiptEmail(db, r.receipt.id));
  return r;
};

const summary = (verb: string) => (r: unknown) => {
  const { allocated, credit } = r as Result;
  return `${verb} ৳${allocated.toFixed(2)} to the month${Number(credit.toFixed(2)) > 0 ? `, ৳${credit.toFixed(2)} kept as credit` : ""}.`;
};

export async function verifyConfirmationAction(_: ActionState, formData: FormData) {
  return adminAction(
    verifySchema, formData,
    async (actor, { confirmationId, ...receipt }) => emailReceipt(await verifyConfirmation(db, actor, confirmationId, receipt)),
    summary("Verified:"), paths,
  );
}

export async function rejectConfirmationAction(_: ActionState, formData: FormData) {
  return adminAction(
    rejectConfirmationSchema, formData, (actor, i) => rejectConfirmation(db, actor, i.confirmationId, i.reason), "Rejected.", paths,
  );
}

export async function recordReceiptAction(_: ActionState, formData: FormData) {
  return adminAction(
    recordReceiptSchema, formData,
    async (actor, { userId, period, ...receipt }) => emailReceipt(await recordReceipt(db, actor, userId, period, receipt)),
    summary("Recorded:"), paths,
  );
}

export async function voidReceiptAction(_: ActionState, formData: FormData) {
  return adminAction(voidReceiptSchema, formData, (actor, i) => voidReceipt(db, actor, i.receiptId, i.reason), "Voided.", paths);
}

/** No receipt email: the donor's payment itself hasn't changed. */
export async function changeReceiptAccountAction(_: ActionState, formData: FormData) {
  return adminAction(
    changeReceiptAccountSchema, formData, (actor, i) => changeReceiptAccount(db, actor, i.receiptId, i.accountId),
    "Account changed.", [...paths, "/admin/accounts"],
  );
}

export async function applyCreditAction(_: ActionState, formData: FormData) {
  return adminAction(
    applyCreditSchema, formData, (actor, i) => applyCredit(db, actor, i.receiptId, i.period),
    (a) => `Applied ৳${(a as { toFixed(n: number): string }).toFixed(2)}.`, paths,
  );
}

export async function undoVerificationAction(_: ActionState, formData: FormData) {
  return adminAction(
    rejectConfirmationSchema, formData, (actor, i) => undoVerification(db, actor, i.confirmationId, i.reason),
    "Verification undone. The month is unpaid again and the donor can confirm again.", paths,
  );
}

export async function deleteVoidedReceiptAction(_: ActionState, formData: FormData) {
  return adminAction(idSchema, formData, (actor, i) => deleteVoidedReceipt(db, actor, i.id), "Receipt deleted.", paths);
}
