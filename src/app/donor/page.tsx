import { ArrowRight, CalendarClock, ChartColumn, ChevronRight, CircleCheck, Clock, HandHeart, Info, ReceiptText, Send, Users } from "lucide-react";
import Link from "next/link";

import { ActionButton } from "@/components/action-button";
import { FundSummaryCards } from "@/components/fund-summary";
import { InstallApp } from "@/components/install-app";
import { NotificationToggle } from "@/components/notification-toggle";
import { StatusBadge } from "@/components/status-badge";
import { ProgressBar } from "@/components/ui-kit";
import { Prisma } from "@/generated/prisma/client";
import { formatTaka } from "@/lib/money";
import { currentPeriod, periodLabel } from "@/lib/period";
import { beforeStart, startLabel } from "@/lib/start-month";
import { confirmDonationAction } from "@/server/actions/contributions";
import { requireDonorView } from "@/server/auth/guards";
import { db } from "@/server/db";
import { type DonorMonth, donorMonths, generateMonth, paidRatio } from "@/server/services/contributions";
import { fundSummary } from "@/server/services/reports";

import { CancelConfirmation } from "./cancel-confirmation";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

const t = (d: { toFixed(n: number): string }) => formatTaka(d.toFixed(2));

/** Donor home: this month's donation, shortcuts to every screen, then the fund's balances. */
export default async function DonorHome() {
  const { user, preview } = await requireDonorView(); // layouts don't protect pages on their own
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

      {/* Your donation this month. An admin preview (`inert`) shows the buttons but can't press them. */}
      {thisMonth ? <div inert={preview}><ThisMonth month={thisMonth} /></div> : beforeStart(period) ? (
        <section className="glass flex items-start gap-4 p-4 sm:p-5">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-teal-400/12 text-teal-300 ring-1 ring-teal-300/30">
            <CalendarClock className="size-5" />
          </span>
          <div>
            <h2 className="text-lg font-semibold">Starts in {startLabel()}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Your first donation is for {startLabel().split(" ")[0]}. Nothing is due now.
            </p>
          </div>
        </section>
      ) : <p className="glass p-4 text-sm">No donation is due this month.</p>}

      {/* Shortcuts, like app icons */}
      <nav aria-label="Donor menu" className="mt-4 grid grid-cols-3 gap-3">
        {shortcuts.map(({ href, label, hint, icon: Icon, tone }) => (
          <Link key={href} href={href}
            className="glass group flex flex-col items-center gap-2 p-3 text-center transition hover:bg-ink/[0.08] active:scale-95 sm:flex-row sm:p-4 sm:text-left">
            <span className={`grid size-11 shrink-0 place-items-center rounded-2xl ring-1 ${tone}`}><Icon className="size-5" /></span>
            <span className="min-w-0 sm:flex-1">
              <span className="block text-sm font-medium">{label}</span>
              <span className="block truncate text-[11px] text-muted-foreground sm:text-xs">{hint}</span>
            </span>
            <ChevronRight className="hidden size-4 text-muted-foreground transition group-hover:translate-x-0.5 sm:block" />
          </Link>
        ))}
      </nav>

      {/* Shown only after the page loads (browser checks), so they sit below the tiles: nothing visible jumps. */}
      <div inert={preview} className="mt-4 grid gap-4 empty:hidden">
        <InstallApp />
        {process.env.VAPID_PUBLIC_KEY && <NotificationToggle publicKey={process.env.VAPID_PUBLIC_KEY} preview={preview} />}
      </div>

      {/* The fund, same cards the admin sees */}
      <h2 className="mt-7 mb-3 text-sm font-semibold tracking-wide text-muted-foreground uppercase">The fund</h2>
      <FundSummaryCards summary={summary} />
    </>
  );
}

function ThisMonth({ month }: { month: DonorMonth }) {
  const c = month.confirmation;
  const due = Prisma.Decimal.max(month.expected.minus(month.paid), 0);
  const name = periodLabel(month.period).split(" ")[0];
  const paidInFull = month.status === "PAID";
  const partly = month.paid.gt(0); // part paid: the button is for the rest

  return (
    <section className="glass p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <HandHeart className="size-4 text-teal-300" /> Your {name} donation
          </p>
          <p className={`font-display mt-1 text-3xl font-bold tabular-nums ${paidInFull ? "text-green-300" : "text-amber-300"}`}>
            {month.amountVaries && !paidInFull ? "Not paid yet" : (
              <>
                {t(paidInFull ? month.paid : due)}
                <span className="ml-1.5 text-base font-medium text-muted-foreground">{paidInFull ? "paid" : "due"}</span>
              </>
            )}
          </p>
        </div>
        <StatusBadge status={month.status} />
      </div>

      {!month.amountVaries && (
        <div className="mt-3 grid gap-1.5">
          <ProgressBar value={paidRatio(month)} />
          <p className="text-xs text-muted-foreground">Paid {t(month.paid)} of {t(month.expected)}</p>
        </div>
      )}

      <div className="mt-4">
        {paidInFull ? (
          <Note tone="bg-green-400/10 text-green-300 ring-green-400/25" icon={CircleCheck}>
            Thank you! Your {name} donation is complete.
          </Note>
        ) : c?.status === "PENDING" ? (
          <>
            <Note tone="bg-amber-400/10 text-amber-300 ring-amber-400/25" icon={Clock}>
              Confirmation sent. The admin will check your payment and mark {name} as paid. Nothing else to do.
            </Note>
            <CancelConfirmation month={name} />
          </>
        ) : (
          <div className="bg-brand rounded-2xl p-4 text-white shadow-md">
            <p className="flex items-center gap-2 font-semibold">
              <Send className="size-4" /> {partly ? "Paid the rest?" : "Sent your donation?"}
            </p>
            <p className="mt-1 text-sm text-white/85">
              {partly
                ? `The admin received ${t(month.paid)}; ${t(due)} is still due. After you pay the rest, tap the button so the admin can check it.`
                : `After you pay by bKash, bank or cash, tap the button. It tells the admin to check your payment and mark ${name} as paid.`}
            </p>
            {c?.status === "REJECTED" && (
              <p className="mt-3 rounded-xl bg-white/15 px-3 py-2 text-sm">
                Last time it was not accepted: <b>{c.rejectReason}</b>. Please check, then confirm again.
              </p>
            )}
            <div className="mt-4">
              <ActionButton
                action={confirmDonationAction}
                label={partly ? `Confirm the rest (${t(due)})` : `Confirm my ${name} donation`}
                pendingLabel="Sending…"
                size="lg"
                icon={
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#0F766E] text-white shadow-sm">
                    <CircleCheck className="size-[18px]" />
                  </span>
                }
                trailingIcon={<ArrowRight className="size-5 shrink-0 transition-transform group-hover/button:translate-x-1" />}
                className="cta-glow h-auto min-h-14 w-full justify-start gap-3 rounded-2xl whitespace-normal bg-white py-2.5 pr-4 pl-2.5 text-left text-base leading-snug font-bold text-[#0F766E] hover:bg-white hover:brightness-100 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
                messageClassName="text-white/90"
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Note({ tone, icon: Icon, children }: { tone: string; icon: typeof Info; children: React.ReactNode }) {
  return (
    <p className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm ring-1 ${tone}`}>
      <Icon className="mt-0.5 size-4 shrink-0" /> <span>{children}</span>
    </p>
  );
}
