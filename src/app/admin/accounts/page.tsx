import { ActionForm, Field, Select, TextInput } from "@/components/action-form";
import { formatTaka } from "@/lib/money";
import { createAccountAction, setAccountActiveAction } from "@/server/actions/ledger";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { accountCollections, totalCollected } from "@/server/services/ledger";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

const TYPES = [{ value: "BKASH", label: "bKash" }, { value: "BANK", label: "Bank" }, { value: "CASH", label: "Cash" }, { value: "OTHER", label: "Other" }];

export default async function AccountsPage() {
  await requireAdmin();
  const accounts = await accountCollections(db);

  return (
    <div className="grid gap-8">
      <section className="grid gap-3">
        <h1 className="text-2xl font-bold sm:text-3xl">Fund accounts</h1>
        <div className="glass overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-ink/5 text-left text-xs tracking-wide text-muted-foreground uppercase"><tr><th className="p-2">Account</th><th className="p-2">Type</th><th className="p-2 text-right">Collected</th><th className="p-2" /></tr></thead>
            <tbody className="divide-y">
              {accounts.map((b) => (
                <tr key={b.id} className={b.active ? "" : "text-muted-foreground"}>
                  <td className="p-2">{b.name}{b.active ? "" : " (inactive)"}</td>
                  <td className="p-2">{TYPES.find((t) => t.value === b.type)?.label}</td>
                  <td className="p-2 text-right tabular-nums">{formatTaka(b.collected.toFixed(2))}</td>
                  <td className="p-2 text-right">
                    <ActionForm action={setAccountActiveAction} submit={b.active ? "Deactivate" : "Reactivate"} destructive={b.active}
                      hidden={{ accountId: b.id, active: String(!b.active) }} />
                  </td>
                </tr>
              ))}
              <tr className="font-semibold"><td className="p-2" colSpan={2}>Total</td><td className="p-2 text-right tabular-nums">{formatTaka(totalCollected(accounts).toFixed(2))}</td><td /></tr>
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">Shows how much donation money came in through each account (voided receipts ignored). Expenses are paid from the fund as a whole, so they are not taken from any account here.</p>
        <ActionForm action={createAccountAction} submit="Add account">
          <Field label="New account name"><TextInput name="name" placeholder="e.g. bKash (Rahim)" className="w-48" /></Field>
          <Field label="Type"><Select name="type" options={TYPES} /></Field>
        </ActionForm>
      </section>
    </div>
  );
}
