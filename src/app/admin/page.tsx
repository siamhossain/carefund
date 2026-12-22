import Link from "next/link";

import { ActionButton } from "@/components/action-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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

export default async function AdminDashboard() {
  const { user } = await requireAdmin(); // layouts don't protect pages on their own
  const period = currentPeriod();
  await generateMonth(db, { period, actorId: user.id }); // auto-generate; idempotent

  const [month, balances, pendingConfirmations, pendingUsers, activity] = await Promise.all([
    monthReport(db, period),
    accountBalances(db),
    db.donationConfirmation.count({ where: { status: "PENDING" } }),
    db.user.count({ where: { status: "PENDING_APPROVAL" } }),
    db.auditLog.findMany({
      orderBy: { createdAt: "desc" }, take: 10,
      select: { id: true, action: true, reason: true, createdAt: true, actor: { select: { name: true } } },
    }),
  ]);

  return (
    <div className="grid gap-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Fund balance</CardDescription>
            <CardTitle className="tabular-nums">{t(totalBalance(balances))}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {balances.filter((b) => b.active).map((b) => `${b.name} ${t(b.balance)}`).join(" · ") || "No accounts yet"}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>{periodLabel(period)}</CardDescription>
            <CardTitle className="tabular-nums">{t(month.totals.paid)} of {t(month.totals.expected)}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <span className="text-muted-foreground">
              {month.counts.PAID} paid · {month.counts.PARTIAL} partial · {month.counts.UNPAID} unpaid ·{" "}
              <Link href="/admin/months" className="underline">details</Link>
            </span>
            <ActionButton action={generateMonthAction} label="Generate this month" pendingLabel="Generating…" size="sm" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Waiting for you</CardDescription>
            <CardTitle>{pendingConfirmations + pendingUsers}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-1 text-sm">
            <Link href="/admin/confirmations" className="underline">{pendingConfirmations} confirmation(s) to verify</Link>
            <Link href="/admin/users" className="underline">{pendingUsers} registration(s) to review</Link>
          </CardContent>
        </Card>
      </div>

      <section className="grid gap-2">
        <h2 className="text-lg font-semibold">Recent activity</h2>
        <ul className="divide-y rounded-lg border text-sm">
          {activity.map((a) => (
            <li key={a.id} className="flex flex-wrap justify-between gap-2 p-2">
              <span>
                {a.action.toLowerCase().replaceAll("_", " ")}
                {a.reason ? ` · ${a.reason}` : ""}
              </span>
              <span className="text-muted-foreground">
                {a.actor?.name ?? "system"} · {a.createdAt.toLocaleString("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" })}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
