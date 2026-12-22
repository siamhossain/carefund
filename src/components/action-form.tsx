"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import type { ActionState } from "@/server/actions/shared";

type Props = {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  submit: string;
  hidden?: Record<string, string>;
  destructive?: boolean;
  className?: string;
  children?: React.ReactNode;
};

/** A form bound to an admin Server Action, with inline success/error feedback. */
export function ActionForm({ action, submit, hidden = {}, destructive, className = "flex flex-wrap items-end gap-2", children }: Props) {
  const [state, run, pending] = useActionState(action, null);
  const errors = state?.errors ? Object.values(state.errors) : [];
  return (
    <form action={run} className="grid gap-1">
      {Object.entries(hidden).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <div className={className}>
        {children}
        <Button type="submit" size="sm" variant={destructive ? "destructive" : "default"} disabled={pending}>{submit}</Button>
      </div>
      {(state?.message || errors.length > 0) && (
        <p role={state?.ok ? "status" : "alert"} className={`text-xs ${state?.ok ? "text-muted-foreground" : "text-destructive"}`}>
          {state?.message ?? errors.join(" · ")}
        </p>
      )}
    </form>
  );
}

const field =
  "h-9 rounded-lg border border-white/10 bg-white/5 px-3 text-sm outline-none transition focus:border-teal-400/60 focus:ring-2 focus:ring-teal-500/20 [&>option]:bg-[oklch(0.18_0.04_275)]";

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="grid gap-1 text-xs text-muted-foreground">{label}{children}</label>;
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${field} ${props.className ?? ""}`} />;
}

export function Select({ options, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string; label: string }[] }) {
  return (
    <select {...props} className={field}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

/** Amount, account, channel, date, reference: shared by "verify" and "record receipt". */
export function ReceiptFields({ accounts, amount = "", today }: { accounts: { id: string; name: string }[]; amount?: string; today: string }) {
  return (
    <>
      <Field label="Amount (৳)"><TextInput name="amount" defaultValue={amount} inputMode="decimal" className="w-24" required /></Field>
      <Field label="Into account"><Select name="accountId" options={accounts.map((a) => ({ value: a.id, label: a.name }))} /></Field>
      <Field label="Via"><Select name="channel" options={[{ value: "BKASH", label: "bKash" }, { value: "BANK", label: "Bank" }]} /></Field>
      <Field label="Received on"><TextInput name="receivedAt" type="date" defaultValue={today} max={today} required /></Field>
      <Field label="Reference"><TextInput name="reference" placeholder="TrxID / slip no." className="w-32" /></Field>
    </>
  );
}
