import { ArrowLeft, CalendarCheck2, HandCoins, PiggyBank, Wallet } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { StatusBadge } from "@/components/status-badge";
import { VariesBadge } from "@/components/varies-badge";
import { MonthRangeFilter, parseMonthRange } from "@/components/month-range-filter";
import { PageHeader, Panel, ProgressBar, StatTile } from "@/components/ui-kit";
import { Prisma } from "@/generated/prisma/client";
import { formatDate } from "@/lib/date";
import { formatTaka } from "@/lib/money";
import { currentPeriod, formatPeriod, periodLabel } from "@/lib/period";
import { notBeforeStart } from "@/lib/start-month";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { paidRatio } from "@/server/services/contributions";
import { donorHistory } from "@/server/services/reports";

import { AmountVariesCard } from "./amount-varies-card";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

const t = (d: { toFixed(n: number): string }) => formatTaka(d.toFixed(2));
const day = (d: Date | null) => (d ? formatDate(d) : "—");

const USER_STATUS: Record<string, string> = {
  ACTIVE: "bg-green-400/15 text-green-300 ring-green-400/30",
  PENDING_APPROVAL: "bg-amber-400/15 text-amber-300 ring-amber-400/30",
  INACTIVE: "bg-ink/10 text-muted-foreground ring-ink/15",
  REJECTED: "bg-rose-400/15 text-rose-300 ring-rose-400/30",
};
const CONFIRMATION: Record<string, string> = { PENDING: "text-amber-300", VERIFIED: "text-green-300", REJECTED: "text-rose-300" };

export default async function DonorDetailPage({ params, searchParams }: PageProps<"/admin/users/[id]">) {
  await requireAdmin();
  const [{ id }, q] = await Promise.all([params, searchParams]);

  const range = parseMonthRange(q);

  const data = await donorHistory(db, id, range);
  if (!data) notFound();
  const { user, months, receipts, totals } = data;

  return (
    <>
      <Link href="/admin/users" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-teal-300">
        <ArrowLeft className="size-4" /> All donors
      </Link>

      <PageHeader
        eyebrow="Donor history"
        title={user.name}
        description={`${user.email} · ${user.phone ?? "no phone"}`}
      >
        <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ring-1 ${USER_STATUS[user.status]}`}>
          {user.status === "PENDING_APPROVAL" ? "Pending approval" : user.status.charAt(0) + user.status.slice(1).toLowerCase()}
        </span>
      </PageHeader>

      <p className="-mt-3 mb-6 text-sm text-muted-foreground">
        {user.defaultAmount ? `${user.amountVaries ? "About " : ""}${t(user.defaultAmount)} per month` : `Offered ${user.proposedAmount ? t(user.proposedAmount) : "—"}`}
        {" · "}registered {day(user.createdAt)}
        {user.approvedAt && <> · donor since {day(user.approvedAt)}</>}
      </p>

      {user.status === "ACTIVE" && <AmountVariesCard userId={user.id} on={user.amountVaries} />}

      <MonthRangeFilter base={`/admin/users/${user.id}`} range={range} start={user.approvedAt && notBeforeStart(currentPeriod(user.approvedAt))} className="mb-4" />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile icon={Wallet} tone="sky" label="Total donation" value={t(totals.expected)} />
        <StatTile icon={HandCoins} tone="green" label="Paid" value={t(totals.paid)} />
        <StatTile icon={PiggyBank} tone="blue" label="Due" value={t(totals.outstanding)}
          hint={totals.credit.gt(0) ? `${t(totals.credit)} unapplied credit` : undefined} />
        <StatTile icon={CalendarCheck2} tone="teal" label="Months paid in full" value={String(totals.fullyPaid)}
          hint={`out of ${months.length} month${months.length === 1 ? "" : "s"} shown`} />
      </div>

      <Panel title="Months" className="mt-4">
        {months.length === 0 ? (
          <p className="text-sm text-muted-foreground">No months in this range.</p>
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground uppercase">
                  <th className="px-5 py-2 font-medium">Month</th>
                  <th className="px-3 py-2 text-right font-medium">Donation</th>
                  <th className="px-3 py-2 text-right font-medium">Paid</th>
                  <th className="px-3 py-2 text-right font-medium">Due</th>
                  <th className="w-28 px-3 py-2 font-medium">Progress</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-5 py-2 font-medium">Confirmation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/5">
                {months.map((m) => (
                  <tr key={m.period.toISOString()} className="hover:bg-ink/[0.03]">
                    <td className="px-5 py-2.5 font-medium">
                      <Link href={`/admin/months?period=${formatPeriod(m.period)}`} className="hover:text-teal-300">{periodLabel(m.period)}</Link>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{m.amountVaries ? <VariesBadge /> : t(m.expected)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{t(m.paid)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{m.outstanding.gt(0) ? t(m.outstanding) : "—"}</td>
                    <td className="px-3 py-2.5"><ProgressBar value={paidRatio(m)} /></td>
                    <td className="px-3 py-2.5"><StatusBadge status={m.status} /></td>
                    <td className="px-5 py-2.5 text-xs">
                      {m.confirmation ? (
                        <span className={CONFIRMATION[m.confirmation.status]} title={m.confirmation.rejectReason ?? undefined}>
                          {m.confirmation.status.toLowerCase()}
                        </span>
                      ) : <span className="text-muted-foreground">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Receipts" className="mt-4">
        {receipts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No receipts in this range.</p>
        ) : (
          <ul className="grid gap-2">
            {receipts.map((r) => {
              const applied = r.allocations.reduce((s, a) => s.plus(a.amount), new Prisma.Decimal(0));
              const left = r.amount.minus(applied);
              return (
                <li key={r.id} className={`flex flex-wrap items-start justify-between gap-3 rounded-xl bg-ink/[0.03] p-3 text-sm ${r.voidedAt ? "opacity-60" : ""}`}>
                  <div className="min-w-0">
                    <div className={`font-display font-semibold tabular-nums ${r.voidedAt ? "line-through" : ""}`}>{t(r.amount)}</div>
                    <div className="text-xs text-muted-foreground">
                      {day(r.receivedAt)} · {r.account.name}
                      {r.reference && <> · ref {r.reference}</>}
                    </div>
                    {r.allocations.length > 0 && (
                      <div className="mt-1 text-xs text-muted-foreground">
                        Applied to {r.allocations.map((a) => `${periodLabel(a.contribution.period)} (${t(a.amount)})`).join(", ")}
                      </div>
                    )}
                    {r.voidedAt && <div className="mt-1 text-xs text-rose-300">Voided: {r.voidReason}</div>}
                  </div>
                  {!r.voidedAt && left.gt(0) && (
                    <span className="rounded-full bg-sky-400/15 px-2.5 py-0.5 text-xs font-medium text-sky-200 ring-1 ring-sky-300/30">
                      {t(left)} credit
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}
