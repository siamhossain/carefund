"use server";

import { overrideSchema } from "@/lib/validation/receipts";
import { db } from "@/server/db";
import { overrideExpected } from "@/server/services/reports";

import { type ActionState, adminAction } from "./shared";

export async function overrideExpectedAction(_: ActionState, f: FormData) {
  return adminAction(
    overrideSchema, f, (actor, i) => overrideExpected(db, actor, i.contributionId, i.amount, i.reason), "Amount updated.",
    ["/admin/months", "/admin", "/donor"],
  );
}
