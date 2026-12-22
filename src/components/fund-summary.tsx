import { ArrowDownLeft, ArrowUpRight, Hourglass, PiggyBank, Wallet } from "lucide-react";
import Link from "next/link";

import { Panel, ProgressRing } from "@/components/ui-kit";
import { formatTaka } from "@/lib/money";
import { periodLabel } from "@/lib/period";
import type { FundSummary } from "@/server/services/reports";

const t = (d: { toFixed(n: number): string }) => formatTaka(d.toFixed(2));

/**
 * The three balance cards, shared by the admin dashboard and the donor Fund tab so both always
 * show the same numbers: this month's cash flow, totals since the start, and the % collected ring.
 * Links are admin-only and appear only when given.
 */
export function FundSummaryCards({ summary: s, reportHref, accountsHref }: {
  summary: FundSummary; reportHref?: string; accountsHref?: string;
}) {
  const label = periodLabel(s.period);
  const ratio = s.month.due.gt(0) ? Number(s.month.collected.div(s.month.due).toFixed(4)) : 0;
  const inHand = s.month.collected.minus(s.expenses.total);
  const owing = s.month.counts.PARTIAL + s.month.counts.UNPAID;

  return (
    <>
      {/* This month */}
      <Panel
        title={`${label} cash flow`}
        action={reportHref && <Link href={reportHref} className="text-xs text-muted-foreground hover:text-teal-300">Full report →</Link>}
      >
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <Figure icon={ArrowDownLeft} tone="text-green-300 bg-green-400/12 ring-green-300/30" label="Collected"
            value={t(s.month.collected)} hint={`of ${t(s.month.due)} due`} />
          <Figure icon={Hourglass} tone="text-amber-300 bg-amber-400/12 ring-amber-300/30" label="Still to collect"
            value={t(s.month.toCollect)} hint={`${owing} donor${owing === 1 ? "" : "s"} yet to pay in full`} />
          <Figure icon={ArrowUpRight} tone="text-rose-300 bg-rose-400/12 ring-rose-300/30" label="Expenses"
            value={t(s.expenses.total)} hint={`${s.expenses.count} expense${s.expenses.count === 1 ? "" : "s"}`} />
          <Figure icon={Wallet} tone="text-teal-300 bg-teal-400/12 ring-teal-300/30" label="In hand after expenses"
            value={`${inHand.isNeg() ? "−" : ""}${t(inHand.abs())}`}
            hint="collected − expenses" valueClass={inHand.isNeg() ? "text-rose-300" : "text-teal-200"} />
        </div>
        {s.expenses.topCategories.length > 0 && (
          <p className="mt-4 text-xs text-muted-foreground">
            Top spending: {s.expenses.topCategories.map(([c, a]) => `${c} ${t(a)}`).join(" · ")}
          </p>
        )}
      </Panel>

      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        {/* Since the start */}
        <section className="bg-brand relative overflow-hidden rounded-3xl p-6 text-white shadow-2xl shadow-blue-500/30 lg:col-span-3">
          <div className="pointer-events-none absolute -top-16 -right-10 size-56 rounded-full bg-white/15 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-20 left-10 size-56 rounded-full bg-teal-300/25 blur-3xl" />
          <div className="relative flex items-center gap-2 text-sm text-white/85">
            <PiggyBank className="size-4" /> {s.since ? `Since ${periodLabel(s.since)}` : "Since the start"}
          </div>
          <div className="relative mt-4 grid gap-6 sm:grid-cols-2">
            <div>
              <div className="flex items-center gap-1.5 text-sm text-white/80"><ArrowDownLeft className="size-4" /> Total collection</div>
              <div className="font-display mt-1 text-3xl font-bold tabular-nums sm:text-4xl">{t(s.allTime.collected)}</div>
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-sm text-white/80"><ArrowUpRight className="size-4" /> Total expenses</div>
              <div className="font-display mt-1 text-3xl font-bold tabular-nums sm:text-4xl">{t(s.allTime.expenses)}</div>
            </div>
          </div>
          {accountsHref && (
            <Link href={accountsHref} className="relative mt-6 inline-flex items-center gap-1 text-xs text-white/80 hover:text-white">
              Balance by account <ArrowUpRight className="size-3.5" />
            </Link>
          )}
        </section>

        {/* % collected this month */}
        <section className="glass flex items-center gap-5 p-6 lg:col-span-2">
          <ProgressRing value={ratio} label={`${Math.round(ratio * 100)}%`} sublabel="collected" />
          <div className="grid gap-2 text-sm">
            <div className="text-muted-foreground">{label} collection</div>
            <div className="mt-1 grid gap-1.5 text-sm">
              <span className="flex items-center gap-2"><i className="size-2 rounded-full bg-green-400" />{s.month.counts.PAID} paid</span>
              <span className="flex items-center gap-2"><i className="size-2 rounded-full bg-amber-400" />{s.month.counts.PARTIAL} partial</span>
              <span className="flex items-center gap-2"><i className="size-2 rounded-full bg-rose-400" />{s.month.counts.UNPAID} unpaid</span>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

function Figure({ icon: Icon, tone, label, value, hint, valueClass = "" }: {
  icon: typeof Wallet; tone: string; label: string; value: string; hint: string; valueClass?: string;
}) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-xl bg-white/[0.03] p-3 sm:flex-row sm:gap-3 sm:p-4">
      <span className={`grid size-9 shrink-0 place-items-center rounded-xl ring-1 sm:size-10 ${tone}`}><Icon className="size-5" /></span>
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className={`font-display mt-0.5 truncate text-lg font-semibold sm:text-xl tabular-nums ${valueClass}`}>{value}</div>
        <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>
      </div>
    </div>
  );
}
