import { Activity, ArrowUpRight, BadgeCheck, CalendarRange, ChartColumn, HandCoins, Landmark, UserPlus, Wallet } from "lucide-react";
import Link from "next/link";

import { ActionButton } from "@/components/action-button";
import { FundSummaryCards } from "@/components/fund-summary";
import { Panel, PageHeader } from "@/components/ui-kit";
import { formatDateTime } from "@/lib/date";
import { currentPeriod, periodLabel } from "@/lib/period";
import { generateMonthAction } from "@/server/actions/contributions";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { generateMonth } from "@/server/services/contributions";
import { fundSummary } from "@/server/services/reports";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

const when = (d: Date) => formatDateTime(d);

function greeting() {
  const hour = (new Date().getUTCHours() + 6) % 24; // Asia/Dhaka
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

const ACTION_TONE: Record<string, string> = {
  CONFIRMATION_VERIFIED: "bg-green-400", RECEIPT_RECORDED: "bg-green-400", DONATION_CONFIRMED: "bg-sky-400",
  EXPENSE_RECORDED: "bg-blue-400", TRANSFER_RECORDED: "bg-blue-400", USER_APPROVED: "bg-teal-300",
};

export default async function AdminDashboard() {
  const { user } = await requireAdmin(); // layouts don't protect pages on their own
  const period = currentPeriod();
  await generateMonth(db, { period, actorId: user.id }); // auto-generate; idempotent

  const [summary, confirmations, registrations, activeDonors, activity] = await Promise.all([
    fundSummary(db),
    db.donationConfirmation.findMany({
      where: { status: "PENDING" }, orderBy: { submittedAt: "asc" }, take: 5,
      select: { id: true, period: true, submittedAt: true, user: { select: { name: true } } },
    }),
    db.user.findMany({
      where: { status: "PENDING_APPROVAL" }, orderBy: { createdAt: "asc" }, take: 3,
      select: { id: true, name: true, createdAt: true },
    }),
    db.user.count({ where: { role: "DONOR", status: "ACTIVE" } }),
    db.auditLog.findMany({
      orderBy: { createdAt: "desc" }, take: 8,
      select: { id: true, action: true, reason: true, createdAt: true, actor: { select: { name: true } } },
    }),
  ]);
  const waiting = confirmations.length + registrations.length;

  return (
    <>
      <PageHeader eyebrow={periodLabel(period)} title={`${greeting()}, ${user.name.split(" ")[0]}`} description="Here is where the fund stands today.">
        <ActionButton action={generateMonthAction} label="Generate this month" pendingLabel="Generating…" size="sm" />
      </PageHeader>

      <FundSummaryCards
        summary={summary}
        reportHref={`/admin/reports?from=${summary.range.from}&to=${summary.range.to}`}
        accountsHref="/admin/accounts"
      />

      {/* Attention + activity */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel
          title="Needs your attention"
          action={
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="hidden sm:inline">{activeDonors} active donors · {waiting} waiting</span>
              <Link href="/admin/confirmations" className="hover:text-foreground">View all →</Link>
            </div>
          }
        >
          {waiting === 0 ? (
            <p className="text-sm text-muted-foreground">All caught up. 🎉</p>
          ) : (
            <ul className="grid gap-2">
              {confirmations.map((c) => (
                <li key={c.id}>
                  <Link href="/admin/confirmations" className="flex items-center gap-3 rounded-xl bg-white/[0.03] p-3 transition hover:bg-white/[0.07]">
                    <BadgeCheck className="size-5 text-teal-300" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{c.user.name}</div>
                      <div className="text-xs text-muted-foreground">Confirmed {periodLabel(c.period)} · {when(c.submittedAt)}</div>
                    </div>
                    <ArrowUpRight className="size-4 text-muted-foreground" />
                  </Link>
                </li>
              ))}
              {registrations.map((r) => (
                <li key={r.id}>
                  <Link href="/admin/users" className="flex items-center gap-3 rounded-xl bg-white/[0.03] p-3 transition hover:bg-white/[0.07]">
                    <UserPlus className="size-5 text-sky-300" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{r.name}</div>
                      <div className="text-xs text-muted-foreground">New registration · {when(r.createdAt)}</div>
                    </div>
                    <ArrowUpRight className="size-4 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Recent activity" action={<Activity className="size-4 text-muted-foreground" />}>
          <ol className="relative grid gap-4 border-l border-white/10 pl-5">
            {activity.map((a) => (
              <li key={a.id} className="relative">
                <span className={`absolute top-1.5 -left-[25px] size-2.5 rounded-full ring-4 ring-background ${ACTION_TONE[a.action] ?? "bg-white/40"}`} />
                <div className="text-sm capitalize">{a.action.toLowerCase().replaceAll("_", " ")}{a.reason ? <span className="text-muted-foreground normal-case"> · {a.reason}</span> : null}</div>
                <div className="text-xs text-muted-foreground">{a.actor?.name ?? "System"} · {when(a.createdAt)}</div>
              </li>
            ))}
          </ol>
        </Panel>
      </div>

      {/* Quick actions */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { href: "/admin/months", label: "Month view", icon: CalendarRange },
          { href: "/admin/receipts", label: "Record money in", icon: HandCoins },
          { href: "/admin/expenses", label: "Record an expense", icon: Wallet },
          { href: "/admin/reports", label: "Reports & CSV", icon: ChartColumn },
        ].map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className="glass group flex items-center gap-3 p-4 transition hover:bg-white/[0.08]">
            <Icon className="size-5 text-teal-300 transition group-hover:text-teal-200" />
            <span className="text-sm font-medium">{label}</span>
            <ArrowUpRight className="ml-auto size-4 text-muted-foreground" />
          </Link>
        ))}
      </div>
      <p className="mt-6 flex items-center gap-2 text-xs text-muted-foreground"><Landmark className="size-3.5" /> Balances are calculated from every receipt, expense and transfer; voided entries are ignored.</p>
    </>
  );
}
