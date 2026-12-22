import {
  Activity, ArrowDownLeft, ArrowUpRight, BadgeCheck, CalendarRange, ChartColumn, HandCoins, Hourglass, Landmark, PiggyBank,
  UserPlus, Wallet,
} from "lucide-react";
import Link from "next/link";

import { ActionButton } from "@/components/action-button";
import { Panel, PageHeader, ProgressRing } from "@/components/ui-kit";
import { Prisma } from "@/generated/prisma/client";
import { formatDateTime } from "@/lib/date";
import { formatTaka } from "@/lib/money";
import { currentPeriod, formatPeriod, periodLabel } from "@/lib/period";
import { generateMonthAction } from "@/server/actions/contributions";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { generateMonth } from "@/server/services/contributions";
import { fundOverview, monthReport, rangeReport } from "@/server/services/reports";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

const t = (d: { toFixed(n: number): string }) => formatTaka(d.toFixed(2));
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

  // Calendar month in Asia/Dhaka, as the inclusive "YYYY-MM-DD" range the Reports page uses.
  const monthFrom = `${formatPeriod(period)}-01`;
  const monthTo = new Date(Date.UTC(period.getUTCFullYear(), period.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);

  const [month, flow, fund, confirmations, registrations, activeDonors, activity] = await Promise.all([
    monthReport(db, period),
    rangeReport(db, monthFrom, monthTo),
    fundOverview(db),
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
  const expected = month.totals.expected;
  const ratio = expected.gt(0) ? Number(month.totals.paid.div(expected).toFixed(4)) : 0;
  const waiting = confirmations.length + registrations.length;

  return (
    <>
      <PageHeader eyebrow={periodLabel(period)} title={`${greeting()}, ${user.name.split(" ")[0]}`} description="Here is where the fund stands today.">
        <ActionButton action={generateMonthAction} label="Generate this month" pendingLabel="Generating…" size="sm" />
      </PageHeader>

      <CashFlow
        label={periodLabel(period)}
        collected={month.totals.paid} toCollect={month.totals.outstanding} due={expected}
        owing={month.counts.PARTIAL + month.counts.UNPAID}
        spent={flow.totals.out} expenses={flow.expenses.length}
        topCategories={flow.byCategory.slice(0, 3)}
        reportHref={`/admin/reports?from=${monthFrom}&to=${monthTo}`}
      />

      {/* Since the start: total collected and total expenses */}
      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        <section className="bg-brand relative overflow-hidden rounded-3xl p-6 text-white shadow-2xl shadow-blue-500/30 lg:col-span-3">
          <div className="pointer-events-none absolute -top-16 -right-10 size-56 rounded-full bg-white/15 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-20 left-10 size-56 rounded-full bg-teal-300/25 blur-3xl" />
          <div className="relative flex items-center gap-2 text-sm text-white/85">
            <PiggyBank className="size-4" /> {fund.since ? `Since ${periodLabel(fund.since)}` : "Since the start"}
          </div>
          <div className="relative mt-4 grid gap-6 sm:grid-cols-2">
            <div>
              <div className="flex items-center gap-1.5 text-sm text-white/80"><ArrowDownLeft className="size-4" /> Total collection</div>
              <div className="font-display mt-1 text-3xl font-bold tabular-nums sm:text-4xl">{t(fund.allTime.raised)}</div>
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-sm text-white/80"><ArrowUpRight className="size-4" /> Total expenses</div>
              <div className="font-display mt-1 text-3xl font-bold tabular-nums sm:text-4xl">{t(fund.allTime.expensed)}</div>
            </div>
          </div>
          <Link href="/admin/accounts" className="relative mt-6 inline-flex items-center gap-1 text-xs text-white/80 hover:text-white">
            Balance by account <ArrowUpRight className="size-3.5" />
          </Link>
        </section>

        <section className="glass flex items-center gap-5 p-6 lg:col-span-2">
          <ProgressRing value={ratio} label={`${Math.round(ratio * 100)}%`} sublabel="collected" />
          <div className="grid gap-2 text-sm">
            <div className="text-muted-foreground">{periodLabel(period)} collection</div>
            <div className="mt-1 grid gap-1.5 text-sm">
              <span className="flex items-center gap-2"><i className="size-2 rounded-full bg-green-400" />{month.counts.PAID} paid</span>
              <span className="flex items-center gap-2"><i className="size-2 rounded-full bg-amber-400" />{month.counts.PARTIAL} partial</span>
              <span className="flex items-center gap-2"><i className="size-2 rounded-full bg-rose-400" />{month.counts.UNPAID} unpaid</span>
            </div>
          </div>
        </section>
      </div>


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

/**
 * This month: what donors paid toward this month's dues, what is still to collect, what was
 * spent this month, and what is left in hand after those expenses (collected − expenses).
 */
function CashFlow({ label, collected, toCollect, due, owing, spent, expenses, topCategories, reportHref }: {
  label: string; collected: Prisma.Decimal; toCollect: Prisma.Decimal; due: Prisma.Decimal; owing: number;
  spent: Prisma.Decimal; expenses: number; topCategories: [string, Prisma.Decimal][]; reportHref: string;
}) {
  const inHand = collected.minus(spent);
  const both = collected.plus(spent);
  const inShare = both.gt(0) ? Number(collected.div(both).toFixed(4)) * 100 : 50;
  return (
    <Panel
      title={`${label} cash flow`}
      action={<Link href={reportHref} className="text-xs text-muted-foreground hover:text-teal-300">Full report →</Link>}
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Figure icon={ArrowDownLeft} tone="text-green-300 bg-green-400/12 ring-green-300/30" label="Collected"
          value={t(collected)} hint={`of ${t(due)} due`} />
        <Figure icon={Hourglass} tone="text-amber-300 bg-amber-400/12 ring-amber-300/30" label="Still to collect"
          value={t(toCollect)} hint={`${owing} donor${owing === 1 ? "" : "s"} yet to pay in full`} />
        <Figure icon={ArrowUpRight} tone="text-rose-300 bg-rose-400/12 ring-rose-300/30" label="Expenses"
          value={t(spent)} hint={`${expenses} expense${expenses === 1 ? "" : "s"}`} />
        <Figure icon={Wallet} tone="text-teal-300 bg-teal-400/12 ring-teal-300/30" label="In hand after expenses"
          value={`${inHand.isNeg() ? "−" : ""}${t(inHand.abs())}`}
          hint="collected − expenses" valueClass={inHand.isNeg() ? "text-rose-300" : "text-teal-200"} />
      </div>

      <div className="mt-5 flex h-2.5 overflow-hidden rounded-full bg-white/10" aria-hidden>
        {both.gt(0) && <>
          <div className="h-full bg-gradient-to-r from-green-400 to-teal-400" style={{ width: `${inShare}%` }} />
          <div className="h-full bg-gradient-to-r from-rose-400 to-rose-500" style={{ width: `${100 - inShare}%` }} />
        </>}
      </div>
      <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <span>{both.gt(0) ? `${Math.round(inShare)}% collected · ${Math.round(100 - inShare)}% spent` : "No money moved yet this month"}</span>
        {topCategories.length > 0 && (
          <span>Top spending: {topCategories.map(([c, a]) => `${c} ${t(a)}`).join(" · ")}</span>
        )}
      </div>
    </Panel>
  );
}

function Figure({ icon: Icon, tone, label, value, hint, valueClass = "" }: {
  icon: typeof Wallet; tone: string; label: string; value: string; hint: string; valueClass?: string;
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl bg-white/[0.03] p-4">
      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ring-1 ${tone}`}><Icon className="size-5" /></span>
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className={`font-display mt-0.5 truncate text-xl font-semibold tabular-nums ${valueClass}`}>{value}</div>
        <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>
      </div>
    </div>
  );
}
