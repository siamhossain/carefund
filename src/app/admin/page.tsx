import {
  Activity, ArrowUpRight, BadgeCheck, CalendarRange, ChartColumn, HandCoins, Landmark, PiggyBank, TrendingUp,
  TriangleAlert, UserPlus, Users, Wallet,
} from "lucide-react";
import Link from "next/link";

import { ActionButton } from "@/components/action-button";
import { Panel, PageHeader, ProgressRing, StatTile } from "@/components/ui-kit";
import { formatTaka } from "@/lib/money";
import { currentPeriod, periodLabel } from "@/lib/period";
import { generateMonthAction } from "@/server/actions/contributions";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { generateMonth } from "@/server/services/contributions";
import { accountBalances, totalBalance } from "@/server/services/ledger";
import { monthReport } from "@/server/services/reports";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

const t = (d: { toFixed(n: number): string }) => formatTaka(d.toFixed(2));
const when = (d: Date) => d.toLocaleString("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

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

  const [month, balances, confirmations, registrations, activeDonors, activity] = await Promise.all([
    monthReport(db, period),
    accountBalances(db),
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
  const total = totalBalance(balances);
  const expected = month.totals.expected;
  const ratio = expected.gt(0) ? Number(month.totals.paid.div(expected).toFixed(4)) : 0;
  const waiting = confirmations.length + registrations.length;

  return (
    <>
      <PageHeader eyebrow={periodLabel(period)} title={`${greeting()}, ${user.name.split(" ")[0]}`} description="Here is where the fund stands today.">
        <ActionButton action={generateMonthAction} label="Generate this month" pendingLabel="Generating…" size="sm" />
      </PageHeader>

      {/* Hero: balance + collection */}
      <div className="grid gap-4 lg:grid-cols-5">
        <section className="bg-brand relative overflow-hidden rounded-3xl p-6 text-white shadow-2xl shadow-blue-500/30 lg:col-span-3">
          <div className="pointer-events-none absolute -top-16 -right-10 size-56 rounded-full bg-white/15 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-20 left-10 size-56 rounded-full bg-teal-300/25 blur-3xl" />
          <div className="relative flex items-center gap-2 text-sm text-white/80"><PiggyBank className="size-4" /> Total fund balance</div>
          <div className="font-display relative mt-2 text-4xl font-bold tabular-nums sm:text-5xl">{t(total)}</div>
          <div className="relative mt-6 flex flex-wrap gap-2">
            {balances.filter((b) => b.active).map((b) => (
              <span key={b.id} className="rounded-full bg-white/15 px-3 py-1 text-sm backdrop-blur">
                {b.name} · <span className="font-semibold tabular-nums">{t(b.balance)}</span>
              </span>
            ))}
            {balances.length === 0 && (
              <Link href="/admin/accounts" className="rounded-full bg-white/20 px-3 py-1 text-sm">Add your first fund account →</Link>
            )}
          </div>
        </section>

        <section className="glass flex items-center gap-5 p-6 lg:col-span-2">
          <ProgressRing value={ratio} label={`${Math.round(ratio * 100)}%`} sublabel="collected" />
          <div className="grid gap-2 text-sm">
            <div className="text-muted-foreground">{periodLabel(period)}</div>
            <div className="font-display text-lg font-semibold tabular-nums">{t(month.totals.paid)}</div>
            <div className="text-xs text-muted-foreground">of {t(expected)} due</div>
            <div className="mt-1 grid gap-1 text-xs">
              <span className="flex items-center gap-2"><i className="size-2 rounded-full bg-green-400" />{month.counts.PAID} paid</span>
              <span className="flex items-center gap-2"><i className="size-2 rounded-full bg-amber-400" />{month.counts.PARTIAL} partial</span>
              <span className="flex items-center gap-2"><i className="size-2 rounded-full bg-rose-400" />{month.counts.UNPAID} unpaid</span>
            </div>
          </div>
        </section>
      </div>

      {/* KPI tiles */}
      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile icon={HandCoins} tone="green" label="Collected this month" value={t(month.totals.paid)} />
        <StatTile icon={TrendingUp} tone="blue" label="Still outstanding" value={t(month.totals.outstanding)} />
        <StatTile icon={Users} tone="sky" label="Active donors" value={String(activeDonors)} />
        <StatTile icon={TriangleAlert} tone="teal" label="Waiting for you" value={String(waiting)} hint="confirmations + registrations" />
      </div>

      {/* Attention + activity */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title="Needs your attention" action={<Link href="/admin/confirmations" className="text-xs text-muted-foreground hover:text-foreground">View all →</Link>}>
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
