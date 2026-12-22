import { CalendarCheck2, Clock, HandHeart, HeartHandshake } from "lucide-react";

import { ActionButton } from "@/components/action-button";
import { StatusBadge } from "@/components/status-badge";
import { PageHeader, Panel, ProgressBar, StatTile } from "@/components/ui-kit";
import { Prisma } from "@/generated/prisma/client";
import { formatTaka } from "@/lib/money";
import { currentPeriod, periodLabel } from "@/lib/period";
import { confirmDonationAction } from "@/server/actions/contributions";
import { requireActiveDonor } from "@/server/auth/guards";
import { db } from "@/server/db";
import { type DonorMonth, donorMonths, generateMonth } from "@/server/services/contributions";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

const t = (d: { toFixed(n: number): string }) => formatTaka(d.toFixed(2));

export default async function DonorDashboard() {
  const { user } = await requireActiveDonor(); // layouts don't protect pages on their own
  await generateMonth(db, { userId: user.id }); // idempotent: make sure this month exists
  const months = await donorMonths(db, user.id);
  const period = currentPeriod();
  const thisMonth = months.find((m) => m.period.getTime() === period.getTime());
  const given = months.reduce((s, m) => s.plus(m.paid), new Prisma.Decimal(0));
  const fullyPaid = months.filter((m) => m.status === "PAID").length;

  return (
    <>
      <PageHeader eyebrow="Your giving" title={`Hello, ${user.name.split(" ")[0]}`} description="Thank you for supporting the group's medical fund." />

      <section className="relative overflow-hidden rounded-3xl p-[1px] shadow-2xl shadow-sky-500/10">
        <div className="bg-brand absolute inset-0 opacity-80" />
        <div className="relative rounded-[calc(1.5rem-1px)] bg-background/85 p-6 backdrop-blur-xl">
          <div className="pointer-events-none absolute -top-24 -right-16 size-64 rounded-full bg-teal-500/15 blur-3xl" />
          {thisMonth ? <ThisMonth month={thisMonth} /> : <p className="relative text-sm">No donation is due this month.</p>}
        </div>
      </section>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <StatTile icon={HeartHandshake} tone="teal" label="Total you have given" value={t(given)} />
        <StatTile icon={CalendarCheck2} tone="green" label="Months fully paid" value={`${fullyPaid} of ${months.length}`} />
      </div>

      <Panel title="History" className="mt-4">
        {months.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing yet.</p>
        ) : (
          <ul className="grid gap-2">
            {months.map((m) => (
              <li key={m.period.toISOString()} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-white/[0.03] p-3">
                <div className="min-w-32 flex-1">
                  <div className="text-sm font-medium">{periodLabel(m.period)}</div>
                  <div className="text-xs text-muted-foreground tabular-nums">paid {t(m.paid)} of {t(m.expected)}</div>
                </div>
                <div className="w-32"><ProgressBar value={m.expected.gt(0) ? Number(m.paid.div(m.expected).toFixed(4)) : 1} /></div>
                <StatusBadge status={m.status} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

function ThisMonth({ month }: { month: DonorMonth }) {
  const c = month.confirmation;
  const ratio = month.expected.gt(0) ? Number(month.paid.div(month.expected).toFixed(4)) : 1;
  return (
    <div className="relative grid gap-5 sm:grid-cols-[1fr_auto] sm:items-end">
      <div className="grid gap-3">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <HandHeart className="size-4 text-teal-300" /> {periodLabel(month.period)}
          <StatusBadge status={month.status} />
        </div>
        <div className="font-display text-4xl font-bold tabular-nums sm:text-5xl"><span className="gradient-text">{t(month.expected)}</span></div>
        <div className="grid max-w-md gap-1.5">
          <ProgressBar value={ratio} />
          <div className="text-xs text-muted-foreground tabular-nums">{t(month.paid)} received</div>
        </div>
      </div>

      <div className="grid gap-2 sm:max-w-80 sm:justify-items-end sm:text-right">
        {month.status === "PAID" ? (
          <p className="text-sm text-green-300">Fully paid. Thank you! 💜</p>
        ) : c?.status === "PENDING" ? (
          <p className="flex items-center gap-2 text-sm text-teal-200"><Clock className="size-4" /> Confirmed. An admin will verify it soon.</p>
        ) : c?.status === "VERIFIED" ? (
          <p className="text-sm">Your confirmation was verified. The admin recorded what was received.</p>
        ) : (
          <>
            {c?.status === "REJECTED" && <p className="text-sm text-rose-300">Last confirmation not accepted: {c.rejectReason}</p>}
            <p className="text-xs text-muted-foreground">Sent it by bKash or bank? Let the admin know:</p>
            <ActionButton action={confirmDonationAction} label="Confirm My Donation" pendingLabel="Confirming…" size="lg" />
          </>
        )}
      </div>
    </div>
  );
}
