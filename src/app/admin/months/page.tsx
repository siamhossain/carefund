import Link from "next/link";

import { ActionForm, TextInput } from "@/components/action-form";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { CsvLink } from "@/components/ui-kit";
import { formatTaka } from "@/lib/money";
import { currentPeriod, formatPeriod, periodLabel } from "@/lib/period";
import { periodSchema } from "@/lib/validation/receipts";
import { beforeStart, startLabel } from "@/lib/start-month";
import { VariesBadge } from "@/components/varies-badge";
import { overrideExpectedAction } from "@/server/actions/reports";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { monthReport } from "@/server/services/reports";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

const t = (d: { toFixed(n: number): string }) => formatTaka(d.toFixed(2));

export default async function MonthPage({ searchParams }: PageProps<"/admin/months">) {
  await requireAdmin();
  const q = await searchParams;
  const parsed = periodSchema.safeParse(typeof q.period === "string" ? q.period : "");
  const period = parsed.success ? parsed.data : currentPeriod();
  const { rows, totals, counts } = await monthReport(db, period);
  const value = formatPeriod(period);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold sm:text-3xl">{periodLabel(period)}</h1>
        <div className="flex flex-wrap items-end gap-2">
          <form className="flex items-end gap-2">
            <TextInput key={value} name="period" type="month" defaultValue={value} aria-label="Month" />
            <Button type="submit" size="sm" variant="outline">Show</Button>
          </form>
          <CsvLink href={`/api/export/month?period=${value}`} />
        </div>
      </div>

      <div className="grid gap-2 text-sm sm:grid-cols-3">
        <Stat label="Total donation" value={t(totals.expected)} />
        <Stat label="Collected" value={t(totals.paid)} />
        <Stat label="Due" value={t(totals.outstanding)} />
      </div>
      <p className="text-sm text-muted-foreground">{counts.PAID} paid · {counts.PARTIAL} partial · {counts.UNPAID} unpaid</p>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{beforeStart(period) ? `The fund starts in ${startLabel()}, so nothing is due for this month.` : "No obligations for this month."}</p>
      ) : (
        <ul className="glass divide-y divide-ink/10 overflow-hidden">
          {rows.map((r) => (
            <li key={r.contributionId} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
              <div>
                <Link href={`/admin/users/${r.userId}`} className="font-medium hover:text-teal-300 hover:underline">{r.donor}{r.donorStatus !== "ACTIVE" ? " (inactive)" : ""}</Link>
                <div className="tabular-nums text-muted-foreground">
                  donation {r.amountVaries ? "varies" : t(r.expected)} · paid {t(r.paid)} · due {t(r.outstanding)}
                  {r.confirmation ? ` · confirmation ${r.confirmation.toLowerCase()}` : ""}
                </div>
                {r.overrideReason && <div className="text-muted-foreground">Adjusted: {r.overrideReason}</div>}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <StatusBadge status={r.status} />
                {r.amountVaries ? <VariesBadge /> : (
                <ActionForm action={overrideExpectedAction} submit="Change amount" hidden={{ contributionId: r.contributionId }}>
                  <TextInput name="amount" defaultValue={r.expected.toFixed(2)} inputMode="decimal" aria-label="New amount" className="w-24" />
                  <TextInput name="reason" placeholder="Reason" aria-label="Reason" className="w-40" />
                </ActionForm>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="glass p-4">
      <div className="text-muted-foreground">{label}</div>
      <div className="font-display mt-1 text-2xl font-semibold tabular-nums">{value}</div>
    </div>
  );
}
