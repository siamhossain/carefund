import { ChartColumn, ChevronRight, Clock, HandHeart, ReceiptText, Users } from "lucide-react";
import Link from "next/link";

import { ActionButton } from "@/components/action-button";
import { FundSummaryCards } from "@/components/fund-summary";
import { StatusBadge } from "@/components/status-badge";
import { Prisma } from "@/generated/prisma/client";
import { formatTaka } from "@/lib/money";
import { currentPeriod, periodLabel } from "@/lib/period";
import { confirmDonationAction } from "@/server/actions/contributions";
import { requireActiveDonor } from "@/server/auth/guards";
import { db } from "@/server/db";
import { type DonorMonth, donorMonths, generateMonth } from "@/server/services/contributions";
import { fundSummary } from "@/server/services/reports";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

const t = (d: { toFixed(n: number): string }) => formatTaka(d.toFixed(2));

/** Donor home: this month's donation, shortcuts to every screen, then the fund's balances. */
export default async function DonorHome() {
  const { user } = await requireActiveDonor(); // layouts don't protect pages on their own
  await generateMonth(db, { userId: user.id }); // idempotent: make sure this month exists
  const [months, summary] = await Promise.all([donorMonths(db, user.id), fundSummary(db)]);
  const period = currentPeriod();
  const thisMonth = months.find((m) => m.period.getTime() === period.getTime());
  const given = months.reduce((s, m) => s.plus(m.paid), new Prisma.Decimal(0));

  const shortcuts = [
    { href: `/donor/donors/${user.id}`, label: "My payments", hint: `${t(given)} given`, icon: ReceiptText, tone: "text-teal-300 bg-teal-400/12 ring-teal-300/30" },
    { href: "/donor/donors", label: "Donors", hint: "Who has paid", icon: Users, tone: "text-sky-300 bg-sky-400/12 ring-sky-300/30" },
    { href: "/donor/fund", label: "Fund history", hint: "Month by month", icon: ChartColumn, tone: "text-blue-300 bg-blue-500/15 ring-blue-300/30" },
  ];

  return (
    <>
      <div className="mb-4">
        <div className="text-xs font-semibold tracking-widest text-teal-300 uppercase">{periodLabel(period)}</div>
        <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Hello, {user.name.split(" ")[0]} 👋</h1>
      </div>

      {/* Your donation this month: one slim line */}
      {thisMonth ? <ThisMonth month={thisMonth} /> : <p className="glass p-4 text-sm">No donation is due this month.</p>}

      {/* Shortcuts, like app icons */}
      <nav aria-label="Donor menu" className="mt-4 grid grid-cols-3 gap-3">
        {shortcuts.map(({ href, label, hint, icon: Icon, tone }) => (
          <Link key={href} href={href}
            className="glass group flex flex-col items-center gap-2 p-3 text-center transition hover:bg-white/[0.08] active:scale-95 sm:flex-row sm:p-4 sm:text-left">
            <span className={`grid size-11 shrink-0 place-items-center rounded-2xl ring-1 ${tone}`}><Icon className="size-5" /></span>
            <span className="min-w-0 sm:flex-1">
              <span className="block text-sm font-medium">{label}</span>
              <span className="block truncate text-[11px] text-muted-foreground sm:text-xs">{hint}</span>
            </span>
            <ChevronRight className="hidden size-4 text-muted-foreground transition group-hover:translate-x-0.5 sm:block" />
          </Link>
        ))}
      </nav>

      {/* The fund, same cards the admin sees */}
      <h2 className="mt-7 mb-3 text-sm font-semibold tracking-wide text-muted-foreground uppercase">The fund</h2>
      <FundSummaryCards summary={summary} />
    </>
  );
}

function ThisMonth({ month }: { month: DonorMonth }) {
  const c = month.confirmation;
  const due = month.expected.minus(month.paid);
  return (
    <section className="glass flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
      <div className="flex items-center gap-3 text-sm whitespace-nowrap sm:gap-4">
        <HandHeart className="hidden size-5 shrink-0 text-teal-300 sm:block" />
        <span><span className="text-xs text-muted-foreground sm:text-sm">Donation</span><b className="font-display ml-1 tabular-nums">{t(month.expected)}</b></span>
        <span><span className="text-xs text-muted-foreground sm:text-sm">Due</span><b className={`font-display ml-1 tabular-nums ${due.gt(0) ? "text-amber-200" : "text-green-300"}`}>{t(due.isNeg() ? new Prisma.Decimal(0) : due)}</b></span>
        <StatusBadge status={month.status} />
      </div>
      {month.status === "PAID" ? (
        <span className="text-xs text-green-300">Thank you! 💜</span>
      ) : c?.status === "PENDING" ? (
        <span className="flex items-center gap-1.5 text-xs text-teal-200"><Clock className="size-3.5" /> Awaiting admin check</span>
      ) : c?.status === "VERIFIED" ? (
        <span className="text-xs text-muted-foreground">Verified by admin</span>
      ) : (
        <div className="flex items-center gap-2">
          {c?.status === "REJECTED" && <span className="text-xs text-rose-300" title={c.rejectReason ?? undefined}>Not accepted: {c.rejectReason}</span>}
          <ActionButton action={confirmDonationAction} label="Confirm donation" pendingLabel="Confirming…" size="sm" />
        </div>
      )}
    </section>
  );
}
