import { ActionForm, DateInput, Field, Select, TextInput } from "@/components/action-form";
import { formatTaka } from "@/lib/money";
import { todayInDhaka } from "@/lib/period";
import { EXPENSE_CATEGORIES } from "@/lib/validation/ledger";
import { recordExpenseAction } from "@/server/actions/ledger";
import { startPeriod } from "@/lib/start-month";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { Pagination, pageFrom } from "@/components/ui-kit";
import { formatDate } from "@/lib/date";

import { DeleteExpense } from "./delete-expense";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

const PER_PAGE = 15;

export default async function ExpensesPage({ searchParams }: PageProps<"/admin/expenses">) {
  await requireAdmin();
  const total = await db.expense.count({ where: { voidedAt: null } });
  const { page, pages, skip } = pageFrom(await searchParams, total, PER_PAGE);
  const expenses = await db.expense.findMany({
    where: { voidedAt: null }, // older voided rows don't count anywhere, so they aren't listed
    orderBy: [{ date: "desc" }, { createdAt: "desc" }, { id: "desc" }], skip, take: PER_PAGE,
    select: { id: true, amount: true, date: true, description: true, category: true, reference: true },
  });
  const today = todayInDhaka();

  return (
    <div className="grid gap-8">
      <section className="grid gap-3">
        <h1 className="text-2xl font-bold sm:text-3xl">Record an expense</h1>
        <ActionForm action={recordExpenseAction} submit="Record expense">
          <Field label="Amount (৳)"><TextInput name="amount" inputMode="decimal" placeholder="e.g. 1500" className="w-28" required /></Field>
          <Field label="Date"><DateInput name="date" defaultValue={today} max={today} required /></Field>
          <Field label="Category"><Select name="category" options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c }))} /></Field>
          <Field label="Description"><TextInput name="description" placeholder="What, for whom" className="w-56" required /></Field>
          <Field label="Reference"><TextInput name="reference" placeholder="Invoice / TrxID" className="w-32" /></Field>
        </ActionForm>
      </section>

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">Recent expenses <span className="text-sm font-normal text-muted-foreground">({total})</span></h2>
        <ul className="glass divide-y divide-ink/10 overflow-hidden">
          {expenses.length === 0 && <li className="p-3 text-sm text-muted-foreground">None yet.</li>}
          {expenses.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <div>
                <span className="tabular-nums font-medium">{formatTaka(e.amount)}</span> {e.description}
                <div className="text-muted-foreground">
                  {formatDate(e.date, "UTC")} · {e.category}{e.reference ? ` · ${e.reference}` : ""}
                  {e.date < startPeriod() && <span className="text-amber-300"> · before the start, not counted</span>}
                </div>
              </div>
              <DeleteExpense id={e.id} summary={`${formatTaka(e.amount)} · ${e.description}`} />
            </li>
          ))}
        </ul>
        <Pagination base="/admin/expenses" page={page} pages={pages} />
      </section>
    </div>
  );
}
