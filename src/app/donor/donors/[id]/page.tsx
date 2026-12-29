import { CalendarDays, CalendarRange, HandCoins, PiggyBank } from "lucide-react";
import { notFound } from "next/navigation";

import { MonthRangeFilter, parseMonthRange } from "@/components/month-range-filter";
import { StatusBadge } from "@/components/status-badge";
import { ScreenHeader } from "@/components/screen-header";
import { Panel, ProgressBar, StatTile } from "@/components/ui-kit";
import { Prisma } from "@/generated/prisma/client";
import { formatDate } from "@/lib/date";
import { formatTaka } from "@/lib/money";
import { currentPeriod, periodLabel } from "@/lib/period";
import { beforeStart, notBeforeStart, startLabel } from "@/lib/start-month";
import { requireActiveDonor } from "@/server/auth/guards";
import { db } from "@/server/db";
import { donorMonths, paidRatio } from "@/server/services/contributions";
import { donorHistory } from "@/server/services/reports";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

const t = (d: { toFixed(n: number): string }) => formatTaka(d.toFixed(2));

/**
 * Read-only payment history of any donor in the group, for transparency.
 * Shows names and amounts only: no email, phone, account or transaction references.
 */
export default async function DonorHistoryPage({ params, searchParams }: PageProps<"/donor/donors/[id]">) {
  const { user: viewer } = await requireActiveDonor();
  const [{ id }, q] = await Promise.all([params, searchParams]);
  const range = parseMonthRange(q);

  const [data, allMonths] = await Promise.all([donorHistory(db, id, range), donorMonths(db, id)]);
  // Only members of the group: never pending or rejected registrations.
  if (!data || !["ACTIVE", "INACTIVE"].includes(data.user.status)) notFound();
  const { user, months, receipts, totals } = data;
  const me = user.id === viewer.id;
  const payments = receipts.filter((r) => !r.voidedAt);

  // This month and this year ignore the chosen range.
  const now = currentPeriod();
  const dueOf = (m: { expected: Prisma.Decimal; paid: Prisma.Decimal }) => Prisma.Decimal.max(m.expected.minus(m.paid), 0);
  const sum = (xs: typeof allMonths, f: (m: (typeof allMonths)[number]) => Prisma.Decimal) => xs.reduce((a, m) => a.plus(f(m)), new Prisma.Decimal(0));
  const thisMonth = allMonths.find((m) => m.period.getTime() === now.getTime());
  const year = allMonths.filter((m) => m.period.getUTCFullYear() === now.getUTCFullYear());
  const thisMonthDue = thisMonth ? dueOf(thisMonth) : new Prisma.Decimal(0);

  // Say which months each figure covers. `months` is newest first.
  const short = (p: Date) => p.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }); // "Nov 2026"
  const first = months.at(-1)?.period;
  const last = months[0]?.period;
  const span = !first || !last ? "no months" : first.getTime() === last.getTime() ? periodLabel(last)
    : first.getUTCFullYear() === last.getUTCFullYear()
      ? `${first.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })} – ${short(last)}` // "Oct – Dec 2026"
      : `${short(first)} – ${short(last)}`;
  const dueMonths = months.filter((m) => m.outstanding.gt(0));
  const dueList = dueMonths.slice(0, 3).map((m) => `${short(m.period)}: ${t(m.outstanding)}`).join("\n")
    + (dueMonths.length > 3 ? `\n+${dueMonths.length - 3} more months` : "");

  return (
    <>
      <ScreenHeader
        back={me ? "/donor" : "/donor/donors"}
        title={me ? "My payments" : user.name}
        subtitle={[
          user.amountVaries ? "amount varies" : user.defaultAmount ? `${t(user.defaultAmount)} per month` : null,
          user.approvedAt ? `donor since ${periodLabel(user.approvedAt)}` : null,
          user.status === "INACTIVE" ? "no longer active" : null,
        ].filter(Boolean).join(" · ")}
      />

      <MonthRangeFilter base={`/donor/donors/${user.id}`} range={range} start={user.approvedAt && notBeforeStart(currentPeriod(user.approvedAt))} />

      <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatTile detail icon={CalendarDays} tone="teal" valueClass="text-teal-300" label={`${periodLabel(now)} donation`}
          value={!thisMonth ? "—" : thisMonth.amountVaries && thisMonth.paid.lte(0) ? "Varies" : t(thisMonth.expected)}
          hint={!thisMonth ? (beforeStart(now) ? `Starts in ${startLabel()}` : "No donation this month")
            : thisMonth.status === "PAID" ? "Paid in full ✓"
            : thisMonth.paid.gt(0) ? `Paid ${t(thisMonth.paid)}\nDue ${t(thisMonthDue)}`
            : thisMonth.amountVaries ? "Not paid yet"
            : `Not paid yet\nDue ${t(thisMonthDue)}`} />
        <StatTile detail icon={HandCoins} tone="green" valueClass="text-green-300" label="Paid" value={t(totals.paid)}
          hint={months.length ? `${span}\nof ${t(totals.expected)} donation` : "Nothing yet"} />
        <StatTile detail icon={PiggyBank} tone="blue" valueClass={totals.outstanding.gt(0) ? "text-amber-300" : "text-green-300"} label="Due" value={t(totals.outstanding)}
          hint={dueMonths.length ? dueList : months.length ? `Nothing due for ${span}` : "Nothing due"} />
        <StatTile detail icon={CalendarRange} tone="sky" valueClass="text-sky-300" label={`Year ${now.getUTCFullYear()} total`} value={t(sum(year, (m) => m.paid))}
          hint={`paid of ${t(sum(year, (m) => m.expected))} donation`} />
      </div>

      <Panel title="Months" className="mt-4">
        {months.length === 0 ? (
          <p className="text-sm text-muted-foreground">No months in this range.</p>
        ) : (
          <ul className="grid gap-2">
            {months.map((m) => (
              <li key={m.period.toISOString()} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-ink/[0.03] p-3">
                <div className="min-w-32 flex-1">
                  <div className="text-sm font-medium">{periodLabel(m.period)}</div>
                  <div className="text-xs text-muted-foreground tabular-nums">{m.amountVaries ? (m.paid.gt(0) ? `paid ${t(m.paid)}` : "not paid yet") : `paid ${t(m.paid)} of ${t(m.expected)}`}</div>

                </div>
                <div className="w-28"><ProgressBar value={paidRatio(m)} /></div>
                <div className="flex items-center gap-2">
                  {m.outstanding.gt(0) && (
                    <span className="rounded-full bg-amber-400/12 px-2.5 py-0.5 text-xs font-semibold text-amber-300 tabular-nums ring-1 ring-amber-400/30">
                      Due {t(m.outstanding)}
                    </span>
                  )}
                  <StatusBadge status={m.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Payments received" className="mt-4">
        {payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No payments in this range.</p>
        ) : (
          <ul className="divide-y divide-ink/5">
            {payments.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-4 py-2.5 text-sm">
                <div className="min-w-0">
                  <div className="font-medium">{formatDate(r.receivedAt)}</div>
                  {r.allocations.length > 0 && (
                    <div className="text-xs text-muted-foreground">
                      for {r.allocations.map((a) => periodLabel(a.contribution.period)).join(", ")}
                    </div>
                  )}
                </div>
                <div className="font-display shrink-0 font-semibold tabular-nums">{t(r.amount)}</div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
