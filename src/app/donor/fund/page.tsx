import { ArrowDownLeft, ArrowUpRight, CircleDollarSign, PiggyBank, Receipt, Scale } from "lucide-react";

import { MonthRangeFilter, parseMonthRange, rangeLabel } from "@/components/month-range-filter";
import { PageHeader, Panel, ProgressBar, StatTile } from "@/components/ui-kit";
import { Prisma } from "@/generated/prisma/client";
import { formatDate } from "@/lib/date";
import { formatTaka } from "@/lib/money";
import { periodLabel } from "@/lib/period";
import { requireActiveDonor } from "@/server/auth/guards";
import { db } from "@/server/db";
import { fundOverview } from "@/server/services/reports";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

const t = (d: { toFixed(n: number): string }) => formatTaka(d.toFixed(2));
const signed = (d: Prisma.Decimal) => `${d.isNeg() ? "−" : "+"}${t(d.abs())}`;
const pct = (part: Prisma.Decimal, whole: Prisma.Decimal) => (whole.gt(0) ? Number(part.div(whole).toFixed(4)) : 0);

/** Read-only: how much the group raised and spent, all time and month by month. */
export default async function FundPage({ searchParams }: PageProps<"/donor/fund">) {
  await requireActiveDonor();
  const range = parseMonthRange(await searchParams);
  const fund = await fundOverview(db, range);
  const peak = fund.months.reduce((m, x) => Prisma.Decimal.max(m, x.raised, x.expensed), new Prisma.Decimal(0));

  return (
    <>
      <PageHeader
        eyebrow="Fund overview"
        title="Where the money goes"
        description={fund.since ? `Everything raised and spent since ${periodLabel(fund.since)}. View only.` : "Nothing has been recorded yet."}
      />

      {/* All time */}
      <section className="bg-brand relative overflow-hidden rounded-3xl p-6 text-white shadow-2xl shadow-blue-500/30">
        <div className="pointer-events-none absolute -top-16 -right-10 size-56 rounded-full bg-white/15 blur-2xl" />
        <div className="relative flex items-center gap-2 text-sm text-white/85"><PiggyBank className="size-4" /> In the fund now</div>
        <div className="font-display relative mt-1 text-4xl font-bold tabular-nums sm:text-5xl">{t(fund.allTime.balance)}</div>
        <div className="relative mt-5 grid gap-3 sm:grid-cols-2">
          <HeroGroup title="Since the start" raised={fund.allTime.raised} spent={fund.allTime.expensed} />
          <HeroGroup title={`This month · ${periodLabel(fund.thisMonth.period)}`} raised={fund.thisMonth.raised} spent={fund.thisMonth.expensed} />
        </div>
      </section>

      <MonthRangeFilter base="/donor/fund" range={range} className="mt-6" />

      {/* Selected range */}
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile icon={ArrowDownLeft} tone="green" label="Raised" value={t(fund.range.raised)} hint={rangeLabel(range)} />
        <StatTile icon={ArrowUpRight} tone="blue" label="Expensed" value={t(fund.range.expensed)} hint={rangeLabel(range)} />
        <StatTile icon={Scale} tone="teal" label="Net" value={signed(fund.range.net)} hint={fund.range.net.isNeg() ? "spent more than raised" : "added to the fund"} />
        <StatTile icon={CircleDollarSign} tone="sky" label="Monthly dues collected" value={`${Math.round(pct(fund.range.collected, fund.range.due) * 100)}%`}
          hint={`${t(fund.range.collected)} of ${t(fund.range.due)}`} />
      </div>

      {/* Month by month */}
      <Panel title="Month by month" className="mt-4">
        {fund.months.length === 0 ? (
          <p className="text-sm text-muted-foreground">No months in this range.</p>
        ) : (
          <ul className="grid gap-2">
            {fund.months.map((m) => (
              <li key={m.period.toISOString()} className="grid gap-3 rounded-xl bg-white/[0.03] p-3 sm:grid-cols-[9rem_1fr_8rem] sm:items-center">
                <div>
                  <div className="text-sm font-medium">{periodLabel(m.period)}</div>
                  <div className={`text-xs tabular-nums ${m.net.isNeg() ? "text-rose-300" : "text-green-300"}`}>{signed(m.net)}</div>
                </div>
                <div className="grid gap-1.5 text-xs">
                  <Bar label="Raised" value={m.raised} peak={peak} className="from-green-400 to-teal-400" />
                  <Bar label="Spent" value={m.expensed} peak={peak} className="from-sky-400 to-blue-500" />
                </div>
                <div className="grid gap-1 text-xs text-muted-foreground sm:text-right">
                  <span>Dues {Math.round(pct(m.collected, m.due) * 100)}% collected</span>
                  <ProgressBar value={pct(m.collected, m.due)} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {/* Expenses */}
      <Panel title={`Expenses · ${rangeLabel(range)}`} className="mt-4">
        {fund.expenses.length === 0 ? (
          <p className="text-sm text-muted-foreground">No expenses in this range.</p>
        ) : (
          <ul className="divide-y divide-white/5">
            {fund.expenses.map((e) => (
              <li key={e.id} className="flex items-start justify-between gap-4 py-2.5 text-sm">
                <div className="flex min-w-0 items-start gap-3">
                  <Receipt className="mt-0.5 size-4 shrink-0 text-sky-300" />
                  <div className="min-w-0">
                    <div className="font-medium">{e.description}</div>
                    <div className="text-xs text-muted-foreground">{formatDate(e.date, "UTC")} · {e.category}</div>
                  </div>
                </div>
                <div className="font-display shrink-0 font-semibold tabular-nums">{t(e.amount)}</div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

function Bar({ label, value, peak, className }: { label: string; value: Prisma.Decimal; peak: Prisma.Decimal; className: string }) {
  const width = peak.gt(0) ? Number(value.div(peak).toFixed(4)) * 100 : 0;
  return (
    <div className="grid grid-cols-[3.5rem_1fr_6.5rem] items-center gap-2">
      <span className="text-muted-foreground">{label}</span>
      <div className="h-2 overflow-hidden rounded-full bg-white/10">
        <div className={`h-full rounded-full bg-gradient-to-r ${className}`} style={{ width: `${width}%` }} />
      </div>
      <span className="text-right tabular-nums">{t(value)}</span>
    </div>
  );
}

function HeroGroup({ title, raised, spent }: { title: string; raised: Prisma.Decimal; spent: Prisma.Decimal }) {
  return (
    <div className="rounded-2xl bg-white/12 p-4 ring-1 ring-white/15 backdrop-blur">
      <div className="text-xs font-medium text-white/85">{title}</div>
      <div className="mt-2 grid grid-cols-2 gap-3">
        <div>
          <div className="flex items-center gap-1 text-xs text-white/75"><ArrowDownLeft className="size-3.5" /> Raised</div>
          <div className="font-display text-lg font-semibold tabular-nums sm:text-xl">{t(raised)}</div>
        </div>
        <div>
          <div className="flex items-center gap-1 text-xs text-white/75"><ArrowUpRight className="size-3.5" /> Spent</div>
          <div className="font-display text-lg font-semibold tabular-nums sm:text-xl">{t(spent)}</div>
        </div>
      </div>
    </div>
  );
}
