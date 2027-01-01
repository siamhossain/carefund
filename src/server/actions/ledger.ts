"use server";

import { accountActiveSchema, accountSchema, expenseSchema, idSchema, updateAccountSchema } from "@/lib/validation/ledger";
import { db } from "@/server/db";
import { createAccount, deleteAccount, deleteExpense, recordExpense, setAccountActive, updateAccount } from "@/server/services/ledger";

import { type ActionState, adminAction } from "./shared";

const paths = ["/admin/accounts", "/admin/expenses", "/admin/receipts", "/admin/confirmations", "/admin"];

export async function createAccountAction(_: ActionState, f: FormData) {
  return adminAction(accountSchema, f, (actor, i) => createAccount(db, actor, i), "Account added.", paths);
}
export async function updateAccountAction(_: ActionState, f: FormData) {
  return adminAction(updateAccountSchema, f, (actor, { accountId, ...i }) => updateAccount(db, actor, accountId, i), "Saved.", paths);
}
export async function setAccountActiveAction(_: ActionState, f: FormData) {
  return adminAction(accountActiveSchema, f, (actor, i) => setAccountActive(db, actor, i.accountId, i.active), "Updated.", paths);
}
export async function deleteAccountAction(_: ActionState, f: FormData) {
  return adminAction(idSchema, f, (actor, i) => deleteAccount(db, actor, i.id), "Account deleted.", paths);
}
export async function recordExpenseAction(_: ActionState, f: FormData) {
  return adminAction(expenseSchema, f, (actor, i) => recordExpense(db, actor, i), "Expense recorded.", paths);
}
export async function deleteExpenseAction(_: ActionState, f: FormData) {
  return adminAction(idSchema, f, (actor, i) => deleteExpense(db, actor, i.id), "Expense deleted.", paths);
}
