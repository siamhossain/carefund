import { ActionForm, Field, Select, TextInput } from "@/components/action-form";
import { formatTaka } from "@/lib/money";
import { todayInDhaka } from "@/lib/period";
import { createAccountAction, recordTransferAction, setAccountActiveAction, voidTransferAction } from "@/server/actions/ledger";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { accountBalances, totalBalance } from "@/server/services/ledger";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

const TYPES = [{ value: "BKASH", label: "bKash" }, { value: "BANK", label: "Bank" }, { value: "OTHER", label: "Other (cash…)" }];
const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

export default async function AccountsPage() {
  await requireAdmin();
  const [balances, transfers] = await Promise.all([
    accountBalances(db),
    db.transfer.findMany({
      orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 30,
      select: {
        id: true, amount: true, date: true, note: true, voidedAt: true, voidReason: true,
        fromAccount: { select: { name: true } }, toAccount: { select: { name: true } },
      },
    }),
  ]);
  const active = balances.filter((b) => b.active).map((b) => ({ value: b.id, label: `${b.name} (${formatTaka(b.balance.toFixed(2))})` }));
  const today = todayInDhaka();

  return (
    <div className="grid gap-8">
      <section className="grid gap-3">
        <h1 className="text-2xl font-bold sm:text-3xl">Fund accounts</h1>
        <div className="glass overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-white/5 text-left text-xs tracking-wide text-muted-foreground uppercase"><tr><th className="p-2">Account</th><th className="p-2">Type</th><th className="p-2 text-right">Balance</th><th className="p-2" /></tr></thead>
            <tbody className="divide-y">
              {balances.map((b) => (
                <tr key={b.id} className={b.active ? "" : "text-muted-foreground"}>
                  <td className="p-2">{b.name}{b.active ? "" : " (inactive)"}</td>
                  <td className="p-2">{TYPES.find((t) => t.value === b.type)?.label}</td>
                  <td className={`p-2 text-right tabular-nums ${b.balance.lt(0) ? "text-destructive" : ""}`}>{formatTaka(b.balance.toFixed(2))}</td>
                  <td className="p-2 text-right">
                    <ActionForm action={setAccountActiveAction} submit={b.active ? "Deactivate" : "Reactivate"} destructive={b.active}
                      hidden={{ accountId: b.id, active: String(!b.active) }} />
                  </td>
                </tr>
              ))}
              <tr className="font-semibold"><td className="p-2" colSpan={2}>Total</td><td className="p-2 text-right tabular-nums">{formatTaka(totalBalance(balances).toFixed(2))}</td><td /></tr>
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">Balances are calculated from receipts, expenses and transfers; voided entries are ignored.</p>
        <ActionForm action={createAccountAction} submit="Add account">
          <Field label="New account name"><TextInput name="name" placeholder="e.g. bKash (Rahim)" className="w-48" /></Field>
          <Field label="Type"><Select name="type" options={TYPES} /></Field>
        </ActionForm>
      </section>

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">Move money between accounts</h2>
        {active.length < 2 ? (
          <p className="text-sm text-muted-foreground">Add a second active account to record transfers.</p>
        ) : (
          <ActionForm action={recordTransferAction} submit="Record transfer">
            <Field label="From"><Select name="fromAccountId" options={active} /></Field>
            <Field label="To"><Select name="toAccountId" options={active} defaultValue={active[1].value} /></Field>
            <Field label="Amount (৳)"><TextInput name="amount" inputMode="decimal" className="w-24" required /></Field>
            <Field label="Date"><TextInput name="date" type="date" defaultValue={today} max={today} required /></Field>
            <Field label="Note"><TextInput name="note" className="w-40" /></Field>
          </ActionForm>
        )}
        <ul className="glass divide-y divide-white/10 overflow-hidden">
          {transfers.length === 0 && <li className="p-3 text-sm text-muted-foreground">No transfers yet.</li>}
          {transfers.map((t) => (
            <li key={t.id} className={`flex flex-wrap items-start justify-between gap-2 p-3 text-sm ${t.voidedAt ? "opacity-60" : ""}`}>
              <div>
                <span className={`tabular-nums font-medium ${t.voidedAt ? "line-through" : ""}`}>{formatTaka(t.amount)}</span>{" "}
                {t.fromAccount.name} → {t.toAccount.name} · {dateOnly(t.date)}{t.note ? ` · ${t.note}` : ""}
                {t.voidedAt && <div className="text-destructive">Voided: {t.voidReason}</div>}
              </div>
              {!t.voidedAt && (
                <ActionForm action={voidTransferAction} submit="Void" destructive hidden={{ id: t.id }}>
                  <TextInput name="reason" placeholder="Void reason" aria-label="Void reason" className="w-40" />
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
