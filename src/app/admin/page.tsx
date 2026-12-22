import { ActionButton } from "@/components/action-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { currentPeriod, periodLabel } from "@/lib/period";
import { generateMonthAction } from "@/server/actions/contributions";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { generateMonth } from "@/server/services/contributions";
import { accountBalances, totalBalance } from "@/server/services/ledger";
import { formatTaka } from "@/lib/money";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function AdminDashboard() {
  const { user } = await requireAdmin(); // layouts don't protect pages on their own
  const period = currentPeriod();
  await generateMonth(db, { period, actorId: user.id }); // auto-generate; idempotent

  const [activeDonors, obligations, pendingConfirmations, pendingUsers, balances] = await Promise.all([
    db.user.count({ where: { role: "DONOR", status: "ACTIVE" } }),
    db.monthlyContribution.count({ where: { period } }),
    db.donationConfirmation.count({ where: { status: "PENDING" } }),
    db.user.count({ where: { status: "PENDING_APPROVAL" } }),
    accountBalances(db),
  ]);

  return (
    <div className="grid gap-6 sm:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{periodLabel(period)}</CardTitle>
          <CardDescription>{obligations} of {activeDonors} active donors have this month&apos;s obligation.</CardDescription>
        </CardHeader>
        <CardContent>
          <ActionButton action={generateMonthAction} label="Generate this month" pendingLabel="Generating…" size="sm" />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{formatTaka(totalBalance(balances).toFixed(2))}</CardTitle>
          <CardDescription>
            Fund balance · {balances.filter((b) => b.active).map((b) => `${b.name} ${formatTaka(b.balance.toFixed(2))}`).join(" · ") || "no accounts yet"}
          </CardDescription>
        </CardHeader>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Waiting for you</CardTitle>
          <CardDescription>
            {pendingConfirmations} donation confirmation(s) to verify · {pendingUsers} registration(s) to review
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
