import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

import { TextInput } from "@/components/action-form";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { ScreenHeader } from "@/components/screen-header";
import { Panel, ProgressBar } from "@/components/ui-kit";
import { formatTaka } from "@/lib/money";
import { addMonths, currentPeriod, formatPeriod, periodLabel } from "@/lib/period";
import { periodSchema } from "@/lib/validation/receipts";
import { beforeStart, startLabel } from "@/lib/start-month";
import { requireActiveDonor } from "@/server/auth/guards";
import { db } from "@/server/db";
import { paidRatio } from "@/server/services/contributions";
import { monthReport } from "@/server/services/reports";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

const t = (d: { toFixed(n: number): string }) => formatTaka(d.toFixed(2));
const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

/** Read-only: who has paid for a month. Names and amounts only, no contact details. */
export default async function DonorsPage({ searchParams }: PageProps<"/donor/donors">) {
  const { user } = await requireActiveDonor();
  const q = await searchParams;
  const parsed = periodSchema.safeParse(typeof q.period === "string" ? q.period : "");
  const now = currentPeriod();
  const period = parsed.success && parsed.data <= now ? parsed.data : now;
  const { rows, totals, counts } = await monthReport(db, period);
  const href = (p: Date) => `/donor/donors?period=${formatPeriod(p)}`;
  const ratio = totals.expected.gt(0) ? Number(totals.paid.div(totals.expected).toFixed(4)) : 0;

  return (
    <>
      <ScreenHeader title="Donors" subtitle={`Who has paid in ${periodLabel(period)} · view only`} />
      {/* Phone: month picker on top, Previous / Next below. Wider screens: one row. */}
      <div className="glass mb-4 grid grid-cols-2 gap-1.5 p-1.5 sm:flex sm:items-center sm:justify-between">
        <form action="/donor/donors" className="col-span-2 flex items-center justify-center gap-1.5 sm:order-2">
          <TextInput key={formatPeriod(period)} name="period" type="month" defaultValue={formatPeriod(period)} max={formatPeriod(now)} aria-label="Month" />
          <Button type="submit" size="sm" variant="outline">Go</Button>
        </form>
        <Link href={href(addMonths(period, -1))} aria-label={`Previous month (${periodLabel(addMonths(period, -1))})`}
          className="flex h-9 items-center justify-center gap-1 rounded-lg px-3 text-sm font-medium ring-1 ring-ink/10 hover:bg-ink/5 sm:order-1">
          <ChevronLeft className="size-4" /> Previous month
        </Link>
        {period < now ? (
          <Link href={href(addMonths(period, 1))} aria-label={`Next month (${periodLabel(addMonths(period, 1))})`}
            className="flex h-9 items-center justify-center gap-1 rounded-lg px-3 text-sm font-medium ring-1 ring-ink/10 hover:bg-ink/5 sm:order-3">
            Next month <ChevronRight className="size-4" />
          </Link>
        ) : (
          <span className="flex h-9 items-center justify-center rounded-lg px-3 text-sm text-muted-foreground sm:order-3 sm:w-[7.6rem]">This month</span>
        )}
      </div>

      <Panel>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-xs text-muted-foreground">Collected</div>
            <div className="font-display text-2xl font-semibold tabular-nums">{t(totals.paid)} <span className="text-sm font-normal text-muted-foreground">of {t(totals.expected)}</span></div>
          </div>
          <div className="flex flex-wrap gap-3 text-xs">
            <span className="flex items-center gap-1.5"><i className="size-2 rounded-full bg-green-400" />{counts.PAID} paid</span>
            <span className="flex items-center gap-1.5"><i className="size-2 rounded-full bg-amber-400" />{counts.PARTIAL} partial</span>
            <span className="flex items-center gap-1.5"><i className="size-2 rounded-full bg-rose-400" />{counts.UNPAID} unpaid</span>
          </div>
        </div>
        <div className="mt-3"><ProgressBar value={ratio} /></div>
      </Panel>

      <Panel title={`${rows.length} donor${rows.length === 1 ? "" : "s"}`} className="mt-4">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{beforeStart(period) ? `Donations start in ${startLabel()}. Donors will be listed here then.` : "No donations were due this month."}</p>
        ) : (
          <ul className="grid gap-2">
            {rows.map((r) => {
              const me = r.userId === user.id;
              return (
                <li key={r.contributionId}>
                  <Link
                    href={`/donor/donors/${r.userId}`}
                    className={`flex items-center gap-3 rounded-xl p-3 transition sm:gap-4 hover:bg-ink/[0.07] ${me ? "bg-teal-400/10 ring-1 ring-teal-300/25" : "bg-ink/[0.03]"}`}
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ink/10 text-xs font-semibold">{initials(r.donor)}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{r.donor}{me && <span className="ml-2 text-xs text-teal-300">You</span>}</div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        {r.amountVaries ? (r.paid.gt(0) ? `paid ${t(r.paid)}` : "not paid yet") : `paid ${t(r.paid)} of ${t(r.expected)}`}{r.outstanding.gt(0) ? ` · due ${t(r.outstanding)}` : ""}
                      </div>
                    </div>
                    <div className="hidden w-24 sm:block"><ProgressBar value={paidRatio(r)} /></div>
                    <StatusBadge status={r.status} />
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}
