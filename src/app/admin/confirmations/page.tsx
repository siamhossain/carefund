import { ActionForm, Field, ReceiptFields, TextInput } from "@/components/action-form";
import { formatTaka } from "@/lib/money";
import { periodLabel, todayInDhaka } from "@/lib/period";
import { rejectConfirmationAction, verifyConfirmationAction } from "@/server/actions/receipts";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { donorMonths } from "@/server/services/contributions";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function ConfirmationsPage() {
  await requireAdmin();
  const [pending, accounts] = await Promise.all([
    db.donationConfirmation.findMany({
      where: { status: "PENDING" },
      orderBy: { submittedAt: "asc" },
      select: { id: true, period: true, submittedAt: true, user: { select: { id: true, name: true, phone: true } } },
    }),
    db.fundAccount.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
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
        <ul className="glass divide-y divide-white/10 overflow-hidden">
          {await Promise.all(pending.map(async (c) => {
            const month = (await donorMonths(db, c.user.id)).find((m) => m.period.getTime() === c.period.getTime());
            const owed = month ? month.expected.minus(month.paid) : null;
            return (
              <li key={c.id} className="grid gap-3 p-3">
                <div>
                  <span className="font-medium">{c.user.name}</span>{" "}
                  <span className="text-sm text-muted-foreground">
                    {c.user.phone} · {periodLabel(c.period)} · owes {owed ? formatTaka(owed.toFixed(2)) : "—"} · confirmed{" "}
                    {c.submittedAt.toLocaleDateString("en-GB", { timeZone: "Asia/Dhaka" })}
                  </span>
                </div>
                {accounts.length > 0 && (
                  <ActionForm action={verifyConfirmationAction} submit="Verify" hidden={{ confirmationId: c.id }}>
                    <ReceiptFields accounts={accounts} amount={owed && owed.gt(0) ? owed.toFixed(2) : ""} today={today} />
                  </ActionForm>
                )}
                <ActionForm action={rejectConfirmationAction} submit="Reject" destructive hidden={{ confirmationId: c.id }}>
                  <Field label="Reason (shown to the donor)">
                    <TextInput name="reason" placeholder="e.g. No matching transaction found" className="w-72" />
                  </Field>
                </ActionForm>
              </li>
            );
          }))}
        </ul>
      )}
    </div>
  );
}
