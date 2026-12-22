import { ArrowLeft, CalendarCheck2, HandCoins, PiggyBank, Wallet } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Field, TextInput } from "@/components/action-form";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { PageHeader, Panel, ProgressBar, StatTile } from "@/components/ui-kit";
import { Prisma } from "@/generated/prisma/client";
import { formatTaka } from "@/lib/money";
import { addMonths, currentPeriod, formatPeriod, periodLabel } from "@/lib/period";
import { periodSchema } from "@/lib/validation/receipts";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { donorHistory } from "@/server/services/reports";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

const t = (d: { toFixed(n: number): string }) => formatTaka(d.toFixed(2));
const day = (d: Date | null) => (d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" }) : "—");
const month = (v: string | string[] | undefined) => {
  const r = periodSchema.safeParse(typeof v === "string" ? v : "");
  return r.success ? r.data : undefined;
};

const USER_STATUS: Record<string, string> = {
  ACTIVE: "bg-green-400/15 text-green-300 ring-green-400/30",
  PENDING_APPROVAL: "bg-amber-400/15 text-amber-300 ring-amber-400/30",
  INACTIVE: "bg-white/10 text-muted-foreground ring-white/15",
  REJECTED: "bg-rose-400/15 text-rose-300 ring-rose-400/30",
};
const CONFIRMATION: Record<string, string> = { PENDING: "text-amber-300", VERIFIED: "text-green-300", REJECTED: "text-rose-300" };

export default async function DonorDetailPage({ params, searchParams }: PageProps<"/admin/users/[id]">) {
  await requireAdmin();
  const [{ id }, q] = await Promise.all([params, searchParams]);

  let from = month(q.from);
  let to = month(q.to);
  if (from && to && from > to) [from, to] = [to, from];

  const data = await donorHistory(db, id, { from, to });
  if (!data) notFound();
  const { user, months, receipts, totals } = data;

  const now = currentPeriod();
  const base = `/admin/users/${user.id}`;
  const link = (f?: Date, tt?: Date) => {
    const p = new URLSearchParams();
    if (f) p.set("from", formatPeriod(f));
    if (tt) p.set("to", formatPeriod(tt));
    return p.size ? `${base}?${p}` : base;
  };
  const presets = [
    { label: "All time", href: link() },
    { label: "This month", href: link(now, now) },
    { label: "Last 3 months", href: link(addMonths(now, -2), now) },
    { label: "Last 6 months", href: link(addMonths(now, -5), now) },
    { label: "This year", href: link(new Date(Date.UTC(now.getUTCFullYear(), 0, 1)), now) },
  ];
  const current = link(from, to);
  const rangeLabel = !from && !to ? "All time"
    : from && to && from.getTime() === to.getTime() ? periodLabel(from)
    : `${from ? periodLabel(from) : "Start"} – ${to ? periodLabel(to) : "now"}`;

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
        {user.defaultAmount ? `${t(user.defaultAmount)} per month` : `Offered ${user.proposedAmount ? t(user.proposedAmount) : "—"}`}
        {" · "}registered {day(user.createdAt)}
        {user.approvedAt && <> · donor since {day(user.approvedAt)}</>}
      </p>

      {/* Month filter */}
      <Panel className="mb-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <form className="flex flex-wrap items-end gap-2">
            <Field label="From month"><TextInput name="from" type="month" defaultValue={from ? formatPeriod(from) : ""} /></Field>
            <Field label="To month"><TextInput name="to" type="month" defaultValue={to ? formatPeriod(to) : ""} /></Field>
            <Button type="submit" size="sm">Apply</Button>
          </form>
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <Link
                key={p.label}
                href={p.href}
                className={`rounded-full px-3 py-1 text-xs font-medium ring-1 transition ${
                  p.href === current ? "bg-teal-400/15 text-teal-200 ring-teal-300/40" : "text-muted-foreground ring-white/10 hover:text-foreground hover:ring-white/20"
                }`}
              >
                {p.label}
              </Link>
            ))}
          </div>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Showing: <span className="text-foreground">{rangeLabel}</span></p>
      </Panel>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile icon={Wallet} tone="sky" label="Due" value={t(totals.expected)} />
        <StatTile icon={HandCoins} tone="green" label="Paid" value={t(totals.paid)} />
        <StatTile icon={PiggyBank} tone="blue" label="Outstanding" value={t(totals.outstanding)}
          hint={totals.credit.gt(0) ? `${t(totals.credit)} unapplied credit` : undefined} />
        <StatTile icon={CalendarCheck2} tone="teal" label="Months fully paid" value={`${totals.fullyPaid} of ${months.length}`} />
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
                  <th className="px-3 py-2 text-right font-medium">Due</th>
                  <th className="px-3 py-2 text-right font-medium">Paid</th>
                  <th className="px-3 py-2 text-right font-medium">Owes</th>
                  <th className="w-28 px-3 py-2 font-medium">Progress</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-5 py-2 font-medium">Confirmation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {months.map((m) => (
                  <tr key={m.period.toISOString()} className="hover:bg-white/[0.03]">
                    <td className="px-5 py-2.5 font-medium">
                      <Link href={`/admin/months?period=${formatPeriod(m.period)}`} className="hover:text-teal-300">{periodLabel(m.period)}</Link>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{t(m.expected)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{t(m.paid)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{m.outstanding.gt(0) ? t(m.outstanding) : "—"}</td>
                    <td className="px-3 py-2.5"><ProgressBar value={m.expected.gt(0) ? Number(m.paid.div(m.expected).toFixed(4)) : 1} /></td>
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
                <li key={r.id} className={`flex flex-wrap items-start justify-between gap-3 rounded-xl bg-white/[0.03] p-3 text-sm ${r.voidedAt ? "opacity-60" : ""}`}>
                  <div className="min-w-0">
                    <div className={`font-display font-semibold tabular-nums ${r.voidedAt ? "line-through" : ""}`}>{t(r.amount)}</div>
                    <div className="text-xs text-muted-foreground">
                      {day(r.receivedAt)} · {r.account.name} · {r.channel === "BKASH" ? "bKash" : "Bank"}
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
