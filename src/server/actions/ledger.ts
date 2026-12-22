"use server";

import { accountActiveSchema, accountSchema, expenseSchema, transferSchema, voidSchema } from "@/lib/validation/ledger";
import { db } from "@/server/db";
import {
  createAccount, recordExpense, recordTransfer, setAccountActive, voidExpense, voidTransfer,
} from "@/server/services/ledger";

import { type ActionState, adminAction } from "./shared";

const paths = ["/admin/accounts", "/admin/expenses", "/admin/receipts", "/admin/confirmations", "/admin"];

export async function createAccountAction(_: ActionState, f: FormData) {
  return adminAction(accountSchema, f, (actor, i) => createAccount(db, actor, i), "Account added.", paths);
}
export async function setAccountActiveAction(_: ActionState, f: FormData) {
  return adminAction(accountActiveSchema, f, (actor, i) => setAccountActive(db, actor, i.accountId, i.active), "Updated.", paths);
}
export async function recordExpenseAction(_: ActionState, f: FormData) {
  return adminAction(expenseSchema, f, (actor, i) => recordExpense(db, actor, i), "Expense recorded.", paths);
}
export async function voidExpenseAction(_: ActionState, f: FormData) {
  return adminAction(voidSchema, f, (actor, i) => voidExpense(db, actor, i.id, i.reason), "Voided.", paths);
}
export async function recordTransferAction(_: ActionState, f: FormData) {
  return adminAction(transferSchema, f, (actor, i) => recordTransfer(db, actor, i), "Transfer recorded.", paths);
}
export async function voidTransferAction(_: ActionState, f: FormData) {
  return adminAction(voidSchema, f, (actor, i) => voidTransfer(db, actor, i.id, i.reason), "Voided.", paths);
}
