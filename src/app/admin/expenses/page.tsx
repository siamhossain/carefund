import { ActionForm, DateInput, Field, Select, TextInput } from "@/components/action-form";
import { formatTaka } from "@/lib/money";
import { todayInDhaka } from "@/lib/period";
import { EXPENSE_CATEGORIES } from "@/lib/validation/ledger";
import { recordExpenseAction, voidExpenseAction } from "@/server/actions/ledger";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { accountBalances } from "@/server/services/ledger";
import { formatDate } from "@/lib/date";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function ExpensesPage() {
  await requireAdmin();
  const [balances, expenses] = await Promise.all([
    accountBalances(db),
    db.expense.findMany({
      orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 50,
      select: {
        id: true, amount: true, date: true, description: true, category: true, reference: true,
        voidedAt: true, voidReason: true, account: { select: { name: true } },
      },
    }),
  ]);
  const active = balances.filter((b) => b.active).map((b) => ({ value: b.id, label: `${b.name} (${formatTaka(b.balance.toFixed(2))})` }));
  const today = todayInDhaka();

  return (
    <div className="grid gap-8">
      <section className="grid gap-3">
        <h1 className="text-2xl font-bold sm:text-3xl">Record an expense</h1>
        {active.length === 0 ? (
          <p className="text-sm text-destructive">Add a fund account first.</p>
        ) : (
          <ActionForm action={recordExpenseAction} submit="Record expense">
            <Field label="Paid from"><Select name="accountId" options={active} /></Field>
            <Field label="Amount (৳)"><TextInput name="amount" inputMode="decimal" className="w-24" required /></Field>
            <Field label="Date"><DateInput name="date" defaultValue={today} max={today} required /></Field>
            <Field label="Category">
              <TextInput name="category" list="categories" defaultValue="Medicine" className="w-32" required />
              <datalist id="categories">{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
            </Field>
            <Field label="Description"><TextInput name="description" placeholder="What, for whom" className="w-56" required /></Field>
            <Field label="Reference"><TextInput name="reference" placeholder="Invoice / TrxID" className="w-32" /></Field>
          </ActionForm>
        )}
      </section>

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">Recent expenses</h2>
        <ul className="glass divide-y divide-white/10 overflow-hidden">
          {expenses.length === 0 && <li className="p-3 text-sm text-muted-foreground">None yet.</li>}
          {expenses.map((e) => (
            <li key={e.id} className={`flex flex-wrap items-start justify-between gap-2 p-3 text-sm ${e.voidedAt ? "opacity-60" : ""}`}>
              <div>
                <span className={`tabular-nums font-medium ${e.voidedAt ? "line-through" : ""}`}>{formatTaka(e.amount)}</span>{" "}
                {e.description}
                <div className="text-muted-foreground">
                  {formatDate(e.date, "UTC")} · {e.category} · from {e.account.name}{e.reference ? ` · ${e.reference}` : ""}
                </div>
                {e.voidedAt && <div className="text-destructive">Voided: {e.voidReason}</div>}
              </div>
              {!e.voidedAt && (
                <ActionForm action={voidExpenseAction} submit="Void" destructive hidden={{ id: e.id }}>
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
