"use server";

import { after } from "next/server";

import { amountVariesSchema, approveSchema, userReasonSchema } from "@/lib/validation/users";
import { db } from "@/server/db";
import { sendApprovedEmail } from "@/server/notify";
import { approveUser, deactivateUser, deleteDonor, rejectUser, setAmountVaries } from "@/server/services/users";

import { type ActionState, adminAction } from "./shared";

const paths = ["/admin/users", "/admin"];

export async function approveUserAction(_: ActionState, formData: FormData) {
  return adminAction(approveSchema, formData, async (actor, i) => {
    await approveUser(db, actor, i.userId, i.defaultAmount, i.amountVaries);
    after(() => sendApprovedEmail(db, i.userId)); // once the response is sent; can't fail the approval
  }, "Approved.", paths);
}

export async function setAmountVariesAction(_: ActionState, formData: FormData) {
  return adminAction(
    amountVariesSchema, formData, (actor, i) => setAmountVaries(db, actor, i.userId, i.amountVaries), "Saved.",
    [...paths, `/admin/users/${String(formData.get("userId"))}`],
  );
}

export async function rejectUserAction(_: ActionState, formData: FormData) {
  return adminAction(userReasonSchema, formData, (actor, i) => rejectUser(db, actor, i.userId, i.reason), "Rejected.", paths);
}

export async function deactivateUserAction(_: ActionState, formData: FormData) {
  return adminAction(userReasonSchema, formData, (actor, i) => deactivateUser(db, actor, i.userId, i.reason), "Deactivated.", paths);
}

export async function deleteDonorAction(_: ActionState, formData: FormData) {
  return adminAction(userReasonSchema, formData, (actor, i) => deleteDonor(db, actor, i.userId, i.reason), "Deleted.", paths);
}
