import { ActionButton } from "@/components/action-button";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatTaka } from "@/lib/money";
import { currentPeriod, periodLabel } from "@/lib/period";
import { confirmDonationAction } from "@/server/actions/contributions";
import { requireActiveDonor } from "@/server/auth/guards";
import { db } from "@/server/db";
import { type DonorMonth, donorMonths, generateMonth } from "@/server/services/contributions";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function DonorDashboard() {
  const { user } = await requireActiveDonor(); // layouts don't protect pages on their own
  await generateMonth(db, { userId: user.id }); // idempotent: make sure this month exists
  const months = await donorMonths(db, user.id);
  const period = currentPeriod();
  const thisMonth = months.find((m) => m.period.getTime() === period.getTime());

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{periodLabel(period)}</CardTitle>
          <CardDescription>Your donation this month</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {thisMonth ? <ThisMonth month={thisMonth} /> : <p className="text-sm">No donation is due this month.</p>}
        </CardContent>
      </Card>

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">History</h2>
        {months.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left">
                <tr><th className="p-2">Month</th><th className="p-2 text-right">Due</th><th className="p-2 text-right">Paid</th><th className="p-2">Status</th></tr>
              </thead>
              <tbody className="divide-y">
                {months.map((m) => (
                  <tr key={m.period.toISOString()}>
                    <td className="p-2">{periodLabel(m.period)}</td>
                    <td className="p-2 text-right tabular-nums">{formatTaka(m.expected)}</td>
                    <td className="p-2 text-right tabular-nums">{formatTaka(m.paid.toFixed(2))}</td>
                    <td className="p-2"><StatusBadge status={m.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function ThisMonth({ month }: { month: DonorMonth }) {
  const c = month.confirmation;
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <span className="text-2xl font-semibold tabular-nums">{formatTaka(month.expected)}</span>
        <span className="text-sm text-muted-foreground">paid {formatTaka(month.paid.toFixed(2))}</span>
        <StatusBadge status={month.status} />
      </div>
      {month.status === "PAID" ? (
        <p className="text-sm">Fully paid. Thank you!</p>
      ) : c?.status === "PENDING" ? (
        <p className="text-sm">You confirmed this month. An admin will verify it soon.</p>
      ) : c?.status === "VERIFIED" ? (
        <p className="text-sm">Your confirmation was verified. The admin recorded what was received.</p>
      ) : (
        <>
          {c?.status === "REJECTED" && (
            <p className="text-sm text-destructive">Your last confirmation was not accepted: {c.rejectReason}</p>
          )}
          <p className="text-sm text-muted-foreground">Sent your donation by bKash or bank? Tell the admin with one tap.</p>
          <ActionButton action={confirmDonationAction} label="Confirm My Donation" pendingLabel="Confirming…" size="lg" />
        </>
      )}
    </>
  );
}
