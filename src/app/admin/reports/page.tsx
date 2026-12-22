import { DateInput } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { formatTaka } from "@/lib/money";
import { currentPeriod, todayInDhaka } from "@/lib/period";
import { dayStringSchema } from "@/lib/validation/receipts";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { rangeReport } from "@/server/services/reports";
import { formatDayString } from "@/lib/date";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

const t = (d: { toFixed(n: number): string }) => formatTaka(d.toFixed(2));

export default async function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  await requireAdmin();
  const q = await searchParams;
  const today = todayInDhaka();
  const pick = (v: unknown, fallback: string) => {
    const r = dayStringSchema.safeParse(v);
    return r.success ? r.data : fallback;
  };
  let from = pick(q.from, currentPeriod().toISOString().slice(0, 10));
  let to = pick(q.to, today);
  if (from > to) [from, to] = [to, from];
  const r = await rangeReport(db, from, to);
  const range = `from=${from}&to=${to}`;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold sm:text-3xl">Report</h1>
        <form className="flex flex-wrap items-end gap-2">
          <DateInput name="from" defaultValue={from} aria-label="From" />
          <DateInput name="to" defaultValue={to} aria-label="To" />
          <Button type="submit" size="sm" variant="outline">Show</Button>
        </form>
      </div>
      <p className="text-sm text-muted-foreground">{formatDayString(from)} to {formatDayString(to)} (Asia/Dhaka), voided entries excluded.</p>

      <div className="grid gap-2 text-sm sm:grid-cols-3">
        {[["Money in", r.totals.in], ["Money out", r.totals.out], ["Net", r.totals.net]].map(([label, v]) => (
          <div key={String(label)} className="glass p-4">
            <div className="text-muted-foreground">{String(label)}</div>
            <div className="font-display mt-1 text-2xl font-semibold tabular-nums">{t(v as { toFixed(n: number): string })}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <Breakdown title={`Received, by donor (${r.receipts.length})`} rows={r.byDonor} csv={`/api/export/receipts?${range}`} />
        <Breakdown title={`Spent, by category (${r.expenses.length})`} rows={r.byCategory} csv={`/api/export/expenses?${range}`} />
      </div>
    </div>
  );
}

function Breakdown({ title, rows, csv }: { title: string; rows: [string, { toFixed(n: number): string }][]; csv: string }) {
  return (
    <section className="grid content-start gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        <a href={csv} className="text-sm font-medium text-teal-300 hover:text-teal-200">Download CSV</a>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing in this range.</p>
      ) : (
        <ul className="glass divide-y divide-white/10 overflow-hidden text-sm">
          {rows.map(([k, v]) => (
            <li key={k} className="flex justify-between gap-2 p-2"><span>{k}</span><span className="tabular-nums">{t(v)}</span></li>
          ))}
        </ul>
      )}
    </section>
  );
}
