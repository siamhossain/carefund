import { ActionForm, Field, ReceiptFields, Select, TextInput } from "@/components/action-form";
import { Prisma } from "@/generated/prisma/client";
import { formatTaka } from "@/lib/money";
import { addMonths, currentPeriod, formatPeriod, periodLabel, todayInDhaka } from "@/lib/period";
import { periodSchema } from "@/lib/validation/receipts";
import { Button } from "@/components/ui/button";
import { Pagination, pageFrom } from "@/components/ui-kit";
import { ConfirmDelete } from "@/components/confirm-delete";
import { EditDialog } from "@/components/edit-dialog";
import {
  applyCreditAction, changeReceiptAccountAction, deleteVoidedReceiptAction, recordReceiptAction, voidReceiptAction,
} from "@/server/actions/receipts";
import { startInstant } from "@/lib/start-month";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { formatDate } from "@/lib/date";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

const PER_PAGE = 15;

export default async function ReceiptsPage({ searchParams }: PageProps<"/admin/receipts">) {
  await requireAdmin();
  const q = await searchParams;
  // Recent receipts: one month at a time (by the day the money was received, Asia/Dhaka).
  const parsed = periodSchema.safeParse(typeof q.month === "string" ? q.month : "");
  const month = parsed.success && parsed.data <= currentPeriod() ? parsed.data : currentPeriod();
  const inMonth = {
    receivedAt: {
      gte: new Date(`${formatPeriod(month)}-01T00:00:00+06:00`),
      lt: new Date(`${formatPeriod(addMonths(month, 1))}-01T00:00:00+06:00`),
    },
  };
  const total = await db.receipt.count({ where: inMonth });
  const { page, pages, skip } = pageFrom(q, total, PER_PAGE);
  const [donors, allAccounts, receipts] = await Promise.all([
    db.user.findMany({ where: { role: "DONOR", status: { in: ["ACTIVE", "INACTIVE"] } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.fundAccount.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, active: true } }),
    db.receipt.findMany({
      where: inMonth,
      orderBy: [{ receivedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      skip, take: PER_PAGE,
      select: {
        id: true, amount: true, receivedAt: true, channel: true, reference: true, voidedAt: true, voidReason: true,
        confirmationId: true, accountId: true, user: { select: { name: true } }, account: { select: { name: true } },
        allocations: { select: { amount: true, contribution: { select: { period: true } } } },
      },
    }),
  ]);
  const accounts = allAccounts.filter((a) => a.active); // new payments go into active accounts only
  const today = todayInDhaka();
  const thisMonth = formatPeriod(currentPeriod());

  return (
    <div className="grid gap-8">
      <section className="grid gap-3">
        <h1 className="text-2xl font-bold sm:text-3xl">Add a payment</h1>
        <p className="mb-3 text-sm text-muted-foreground">
          Use this when a donor paid but did not confirm in the app (e.g. cash, or the rest of a part payment). Any extra is kept as credit.
        </p>
        {accounts.length === 0 ? (
          <p className="text-sm text-destructive">Add a fund account first (Accounts page).</p>
        ) : (
          <ActionForm action={recordReceiptAction} submit="Add payment">
            <Field label="Donor"><Select name="userId" options={[{ value: "", label: "Choose…" }, ...donors.map((d) => ({ value: d.id, label: d.name }))]} /></Field>
            <Field label="For month"><TextInput name="period" type="month" defaultValue={thisMonth} max={thisMonth} required /></Field>
            <ReceiptFields accounts={accounts} today={today} />
          </ActionForm>
        )}
      </section>

      <section className="grid gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-lg font-semibold">
            Receipts in {periodLabel(month)} <span className="text-sm font-normal text-muted-foreground">({total})</span>
          </h2>
          <form className="flex items-end gap-2">
            <TextInput key={formatPeriod(month)} name="month" type="month" defaultValue={formatPeriod(month)} max={thisMonth} aria-label="Month" />
            <Button type="submit" size="sm" variant="outline">Show</Button>
          </form>
        </div>
        <ul className="glass divide-y divide-ink/10 overflow-hidden">
          {receipts.length === 0 && <li className="p-3 text-sm text-muted-foreground">No payments received in {periodLabel(month)}.</li>}
          {receipts.map((r) => {
            const allocated = r.allocations.reduce((s, a) => s.plus(a.amount), new Prisma.Decimal(0));
            const credit = r.amount.minus(allocated);
            const changeAccount = (
              <EditDialog action={changeReceiptAccountAction} hidden={{ receiptId: r.id }} label="Change account"
                ariaLabel={`Change account of ${r.user.name}'s payment`} title="Change account">
                <p className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">{r.user.name} · {formatTaka(r.amount)}</span> is in {r.account.name} now.
                </p>
                <Field label="Move to">
                  <Select name="accountId" defaultValue={r.accountId} options={allAccounts.map((a) => ({
                    value: a.id,
                    label: `${a.name}${a.id === r.accountId ? " (current)" : a.active ? "" : " (inactive)"}`,
                    disabled: !a.active && a.id !== r.accountId,
                  }))} />
                </Field>
                <p className="text-xs text-muted-foreground">
                  Nothing else about the payment changes, and the donor gets no email. The old entry stays in this list, crossed out.
                </p>
              </EditDialog>
            );
            return (
              <li key={r.id} className="grid gap-2 p-3">
                <div className="flex flex-wrap justify-between gap-2">
                  <div className={r.voidedAt ? "opacity-60" : ""}>
                    <span className="font-medium">{r.user.name}</span>{" "}
                    <span className={`tabular-nums ${r.voidedAt ? "line-through" : ""}`}>{formatTaka(r.amount)}</span>
                    <div className="text-sm text-muted-foreground">
                      {formatDate(r.receivedAt)} · {r.account.name}
                      {r.reference ? ` · ${r.reference}` : ""}
                      {r.receivedAt < startInstant() && <span className="text-amber-300"> · before the start, not counted</span>}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {r.allocations.length
                        ? r.allocations.map((a) => `${periodLabel(a.contribution.period)}: ${formatTaka(a.amount)}`).join(", ")
                        : "Not allocated"}
                      {!r.voidedAt && credit.gt(0) ? ` · credit ${formatTaka(credit.toFixed(2))}` : ""}
                    </div>
                    {r.voidedAt && <div className="text-sm text-destructive">Voided: {r.voidReason}</div>}
                  </div>
                  {r.voidedAt && (
                    <ConfirmDelete action={deleteVoidedReceiptAction} id={r.id} title="Delete this voided receipt?" confirmLabel="Delete receipt">
                      <span className="font-medium text-foreground">{r.user.name} · {formatTaka(r.amount)}</span> was voided and no longer
                      counts anywhere. Deleting removes it from this list. The audit log keeps a record of it.
                    </ConfirmDelete>
                  )}
                  {!r.voidedAt && (
                    <div className="grid gap-2">
                      {credit.gt(0) && (
                        <ActionForm action={applyCreditAction} submit="Apply credit" hidden={{ receiptId: r.id }}>
                          <Field label="To month"><TextInput name="period" type="month" max={thisMonth} required /></Field>
                        </ActionForm>
                      )}
                      {r.confirmationId ? (
                        // From a donor's confirmation: voiding it undoes that verification too.
                        <ActionForm action={voidReceiptAction} submit="Undo verification" destructive hidden={{ receiptId: r.id }} beside={changeAccount}>
                          <Field label="Reason (shown to the donor)"><TextInput name="reason" placeholder="e.g. payment not received" className="w-52" /></Field>
                        </ActionForm>
                      ) : (
                        <ActionForm action={voidReceiptAction} submit="Void" destructive hidden={{ receiptId: r.id }} beside={changeAccount}>
                          <Field label="Void reason"><TextInput name="reason" placeholder="e.g. wrong amount" className="w-44" /></Field>
                        </ActionForm>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <Pagination base={`/admin/receipts?month=${formatPeriod(month)}`} page={page} pages={pages} />
      </section>
    </div>
  );
}
