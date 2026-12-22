import { ArrowLeft, CalendarCheck2, HandCoins, PiggyBank, Wallet } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { MonthRangeFilter, parseMonthRange } from "@/components/month-range-filter";
import { StatusBadge } from "@/components/status-badge";
import { PageHeader, Panel, ProgressBar, StatTile } from "@/components/ui-kit";
import { formatDate } from "@/lib/date";
import { formatTaka } from "@/lib/money";
import { periodLabel } from "@/lib/period";
import { requireActiveDonor } from "@/server/auth/guards";
import { db } from "@/server/db";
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

  const data = await donorHistory(db, id, range);
  // Only members of the group: never pending or rejected registrations.
  if (!data || !["ACTIVE", "INACTIVE"].includes(data.user.status)) notFound();
  const { user, months, receipts, totals } = data;
  const me = user.id === viewer.id;
  const payments = receipts.filter((r) => !r.voidedAt);

  return (
    <>
      <Link href="/donor/donors" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-teal-300">
        <ArrowLeft className="size-4" /> All donors
      </Link>

      <PageHeader
        eyebrow={me ? "Your payments" : "Donor"}
        title={me ? `${user.name} (you)` : user.name}
        description={[
          user.defaultAmount ? `${t(user.defaultAmount)} per month` : null,
          user.approvedAt ? `donor since ${periodLabel(user.approvedAt)}` : null,
          user.status === "INACTIVE" ? "no longer active" : null,
        ].filter(Boolean).join(" · ")}
      />

      <MonthRangeFilter base={`/donor/donors/${user.id}`} range={range} />

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile icon={Wallet} tone="sky" label="Due" value={t(totals.expected)} />
        <StatTile icon={HandCoins} tone="green" label="Paid" value={t(totals.paid)} />
        <StatTile icon={PiggyBank} tone="blue" label="Still owed" value={t(totals.outstanding)} />
        <StatTile icon={CalendarCheck2} tone="teal" label="Months fully paid" value={`${totals.fullyPaid} of ${months.length}`} />
      </div>

      <Panel title="Months" className="mt-4">
        {months.length === 0 ? (
          <p className="text-sm text-muted-foreground">No months in this range.</p>
        ) : (
          <ul className="grid gap-2">
            {months.map((m) => (
              <li key={m.period.toISOString()} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-white/[0.03] p-3">
                <div className="min-w-32 flex-1">
                  <div className="text-sm font-medium">{periodLabel(m.period)}</div>
                  <div className="text-xs text-muted-foreground tabular-nums">
                    paid {t(m.paid)} of {t(m.expected)}{m.outstanding.gt(0) ? ` · owes ${t(m.outstanding)}` : ""}
                  </div>
                </div>
                <div className="w-28"><ProgressBar value={m.expected.gt(0) ? Number(m.paid.div(m.expected).toFixed(4)) : 1} /></div>
                <StatusBadge status={m.status} />
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Payments received" className="mt-4">
        {payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No payments in this range.</p>
        ) : (
          <ul className="divide-y divide-white/5">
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
