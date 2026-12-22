import { ActionForm, Field, ReceiptFields, Select, TextInput } from "@/components/action-form";
import { Prisma } from "@/generated/prisma/client";
import { formatTaka } from "@/lib/money";
import { currentPeriod, formatPeriod, periodLabel, todayInDhaka } from "@/lib/period";
import { applyCreditAction, recordReceiptAction, voidReceiptAction } from "@/server/actions/receipts";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function ReceiptsPage() {
  await requireAdmin();
  const [donors, accounts, receipts] = await Promise.all([
    db.user.findMany({ where: { role: "DONOR", status: { in: ["ACTIVE", "INACTIVE"] } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.fundAccount.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.receipt.findMany({
      orderBy: [{ receivedAt: "desc" }, { createdAt: "desc" }],
      take: 50,
      select: {
        id: true, amount: true, receivedAt: true, channel: true, reference: true, voidedAt: true, voidReason: true,
        user: { select: { name: true } }, account: { select: { name: true } },
        allocations: { select: { amount: true, contribution: { select: { period: true } } } },
      },
    }),
  ]);
  const today = todayInDhaka();
  const thisMonth = formatPeriod(currentPeriod());

  return (
    <div className="grid gap-8">
      <section className="grid gap-3">
        <h1 className="text-2xl font-bold sm:text-3xl">Record money received</h1>
        <p className="text-sm text-muted-foreground">
          For payments without a confirmation, e.g. the rest of a partial payment. Pays the chosen month up to what is owed; any excess is kept as credit.
        </p>
        {accounts.length === 0 ? (
          <p className="text-sm text-destructive">Add a fund account first (Accounts page).</p>
        ) : (
          <ActionForm action={recordReceiptAction} submit="Record">
            <Field label="Donor"><Select name="userId" options={[{ value: "", label: "Choose…" }, ...donors.map((d) => ({ value: d.id, label: d.name }))]} /></Field>
            <Field label="For month"><TextInput name="period" type="month" defaultValue={thisMonth} max={thisMonth} required /></Field>
            <ReceiptFields accounts={accounts} today={today} />
          </ActionForm>
        )}
      </section>

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">Recent receipts</h2>
        <ul className="glass divide-y divide-white/10 overflow-hidden">
          {receipts.length === 0 && <li className="p-3 text-sm text-muted-foreground">None yet.</li>}
          {receipts.map((r) => {
            const allocated = r.allocations.reduce((s, a) => s.plus(a.amount), new Prisma.Decimal(0));
            const credit = r.amount.minus(allocated);
            return (
              <li key={r.id} className={`grid gap-2 p-3 ${r.voidedAt ? "opacity-60" : ""}`}>
                <div className="flex flex-wrap justify-between gap-2">
                  <div>
                    <span className="font-medium">{r.user.name}</span>{" "}
                    <span className={`tabular-nums ${r.voidedAt ? "line-through" : ""}`}>{formatTaka(r.amount)}</span>
                    <div className="text-sm text-muted-foreground">
                      {r.receivedAt.toLocaleDateString("en-GB", { timeZone: "Asia/Dhaka" })} · {r.channel === "BKASH" ? "bKash" : "Bank"} → {r.account.name}
                      {r.reference ? ` · ${r.reference}` : ""}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {r.allocations.length
                        ? r.allocations.map((a) => `${periodLabel(a.contribution.period)}: ${formatTaka(a.amount)}`).join(", ")
                        : "Not allocated"}
                      {!r.voidedAt && credit.gt(0) ? ` · credit ${formatTaka(credit.toFixed(2))}` : ""}
                    </div>
                    {r.voidedAt && <div className="text-sm text-destructive">Voided: {r.voidReason}</div>}
                  </div>
                  {!r.voidedAt && (
                    <div className="grid gap-2">
                      {credit.gt(0) && (
                        <ActionForm action={applyCreditAction} submit="Apply credit" hidden={{ receiptId: r.id }}>
                          <Field label="To month"><TextInput name="period" type="month" max={thisMonth} required /></Field>
                        </ActionForm>
                      )}
                      <ActionForm action={voidReceiptAction} submit="Void" destructive hidden={{ receiptId: r.id }}>
                        <Field label="Void reason"><TextInput name="reason" placeholder="e.g. wrong amount" className="w-44" /></Field>
                      </ActionForm>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
