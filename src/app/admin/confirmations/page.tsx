import { ActionForm, Field, ReceiptFields, TextInput } from "@/components/action-form";
import { formatTaka } from "@/lib/money";
import { periodLabel, todayInDhaka } from "@/lib/period";
import { rejectConfirmationAction, undoVerificationAction, verifyConfirmationAction } from "@/server/actions/receipts";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { donorMonths } from "@/server/services/contributions";
import { formatDate } from "@/lib/date";
import { StatusBadge } from "@/components/status-badge";
import { VariesBadge } from "@/components/varies-badge";
import { Phone } from "lucide-react";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function ConfirmationsPage() {
  await requireAdmin();
  const [pending, accounts, verified] = await Promise.all([
    db.donationConfirmation.findMany({
      where: { status: "PENDING" },
      orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
      select: { id: true, period: true, submittedAt: true, user: { select: { id: true, name: true, phone: true } } },
    }),
    db.fundAccount.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.donationConfirmation.findMany({
      where: { status: "VERIFIED" },
      orderBy: { reviewedAt: "desc" },
      take: 10,
      select: {
        id: true, period: true, reviewedAt: true, user: { select: { id: true, name: true, phone: true } },
        receipts: { where: { voidedAt: null }, select: { amount: true, account: { select: { name: true } } } },
      },
    }),
  ]);
  const today = todayInDhaka();

  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-bold sm:text-3xl">Donation confirmations ({pending.length})</h1>
      <p className="text-sm text-muted-foreground">
        Check each one against your bKash or bank statement. Verifying records the amount actually received.
      </p>
      {accounts.length === 0 && <p className="text-sm text-destructive">Add a fund account first (Accounts page).</p>}
      {pending.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing waiting.</p>
      ) : (
        <ul className="grid gap-3">
          {await Promise.all(pending.map(async (c) => {
            const month = (await donorMonths(db, c.user.id)).find((m) => m.period.getTime() === c.period.getTime());
            const due = month ? month.expected.minus(month.paid) : null;
            return (
              <li key={c.id} className="glass overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-ink/10 bg-ink/5 px-4 py-3">
                  <div className="grid gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-primary">{c.user.name}</p>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-2.5 py-0.5 text-xs font-medium text-amber-300 ring-1 ring-amber-400/30">
                        <span className="size-1.5 rounded-full bg-current" />
                        Waiting for check
                      </span>
                      {month?.amountVaries && <VariesBadge />}
                    </div>
                    <p className="flex items-center gap-1.5 text-sm text-sky-300">
                      <Phone className="size-3.5" />
                      {c.user.phone}
                    </p>
                  </div>
                  <dl className="grid w-full grid-cols-3 gap-x-3 text-sm sm:flex sm:w-auto sm:gap-x-8">
                    {[
                      ["Month", periodLabel(c.period)],
                      ["Due", month?.amountVaries ? "Varies" : due ? formatTaka(due.toFixed(2)) : "—"],
                      ["Confirmed on", formatDate(c.submittedAt)],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-xs text-muted-foreground">{label}</dt>
                        <dd className="font-medium">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
                <div className="grid gap-3 p-4">
                  {accounts.length > 0 && (
                    <ActionForm action={verifyConfirmationAction} submit="Verify" hidden={{ confirmationId: c.id }}>
                      <ReceiptFields accounts={accounts} amount={due && due.gt(0) ? due.toFixed(2) : ""} today={today} />
                    </ActionForm>
                  )}
                  <ActionForm action={rejectConfirmationAction} submit="Reject" destructive hidden={{ confirmationId: c.id }}>
                    <Field label="Reason (shown to the donor)">
                      <TextInput name="reason" placeholder="e.g. No matching transaction found" className="w-72" />
                    </Field>
                  </ActionForm>
                </div>
              </li>
            );
          }))}
        </ul>
      )}

      <section className="mt-4 grid gap-3">
        <div>
          <h2 className="text-lg font-semibold">Recently verified</h2>
          <p className="text-sm text-muted-foreground">
            Verified by mistake (e.g. the money never arrived)? Undo it: the payment is removed, the month becomes unpaid
            again, and the donor sees your reason and can confirm again.
          </p>
        </div>
        {verified.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing verified yet.</p>
        ) : (
          <ul className="glass divide-y divide-ink/10 overflow-hidden">
            {await Promise.all(verified.map(async (c) => {
              const month = (await donorMonths(db, c.user.id)).find((m) => m.period.getTime() === c.period.getTime());
              return (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
                <div className="grid gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-green-300">{c.user.name}</span>
                    {month && <StatusBadge status={month.status} />}
                  </div>
                  <span className="text-muted-foreground">
                    {periodLabel(c.period)} · {c.receipts.map((r) => `${formatTaka(r.amount)} into ${r.account.name}`).join(", ") || "no payment"}
                    {c.reviewedAt ? ` · verified ${formatDate(c.reviewedAt)}` : ""}
                  </span>
                </div>
                <ActionForm action={undoVerificationAction} submit="Undo verification" destructive hidden={{ confirmationId: c.id }}>
                  <TextInput name="reason" placeholder="Reason, shown to the donor" aria-label="Reason, shown to the donor" className="w-56" />
                </ActionForm>
              </li>
              );
            }))}
          </ul>
        )}
      </section>
    </div>
  );
}
