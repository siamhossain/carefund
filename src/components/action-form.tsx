"use client";

import { CalendarDays } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { formatDayString } from "@/lib/date";
import type { ActionState } from "@/server/actions/shared";

type Props = {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  submit: string;
  hidden?: Record<string, string>;
  destructive?: boolean;
  className?: string;
  children?: React.ReactNode;
  /** Shown beside the submit button (e.g. another button). */
  beside?: React.ReactNode;
};

/** A form bound to an admin Server Action, with inline success/error feedback. */
export function ActionForm({ action, submit, hidden = {}, destructive, className = "flex flex-wrap items-end gap-2", children, beside }: Props) {
  const [state, run, pending] = useActionState(action, null);
  const errors = state?.errors ? Object.values(state.errors) : [];
  return (
    <form action={run} className="grid gap-1">
      {Object.entries(hidden).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <div className={className}>
        {children}
        <Button type="submit" size="sm" variant={destructive ? "destructive" : "default"} disabled={pending}>{submit}</Button>
        {beside}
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
  "h-9 rounded-lg border border-ink/10 bg-ink/5 px-3 text-sm outline-none transition focus:border-teal-400/60 focus:ring-2 focus:ring-teal-500/20 [&>option]:bg-card [&>option]:text-foreground";

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="grid gap-1 text-xs text-muted-foreground">{label}{children}</label>;
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${field} ${props.className ?? ""}`} />;
}

export function Select({ options, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string; label: string; disabled?: boolean }[] }) {
  return (
    <select {...props} className={field}>
      {options.map((o) => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
    </select>
  );
}

/** Amount, account, date, reference (bKash/bank follows from the account): shared by "verify" and "record receipt". */
export function ReceiptFields({ accounts, amount = "", today }: { accounts: { id: string; name: string }[]; amount?: string; today: string }) {
  return (
    <>
      <Field label="Amount (৳)"><TextInput name="amount" defaultValue={amount} placeholder="e.g. 1000" inputMode="decimal" className="w-24" required /></Field>
      <Field label="Into account"><Select name="accountId" options={accounts.map((a) => ({ value: a.id, label: a.name }))} /></Field>
      <Field label="Received on"><DateInput name="receivedAt" defaultValue={today} max={today} required /></Field>
      <Field label="Reference"><TextInput name="reference" placeholder="TrxID / slip no." className="w-32" /></Field>
    </>
  );
}

/** "05122026" → "2026-12-05" if it is a real calendar date, else "". */
function toIso(digits: string) {
  const [d, m, y] = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (y < 1900 || date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return "";
  return `${digits.slice(4, 8)}-${digits.slice(2, 4)}-${digits.slice(0, 2)}`;
}

/**
 * Date field shown and typed as dd/mm/yyyy, whatever the browser's language.
 * Submits "YYYY-MM-DD" under `name` (a hidden input), so server validation is unchanged.
 * The calendar button opens the browser's own picker.
 */
export function DateInput({ name, defaultValue = "", min, max, required, "aria-label": ariaLabel }: {
  name: string; defaultValue?: string; min?: string; max?: string; required?: boolean; "aria-label"?: string;
}) {
  const [iso, setIso] = useState(defaultValue);
  const [text, setText] = useState(defaultValue ? formatDayString(defaultValue) : "");
  const textRef = useRef<HTMLInputElement>(null);
  const pickerRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const complete = text.length === 10;
    const msg = complete && !iso ? "Enter a real date as dd/mm/yyyy"
      : iso && max && iso > max ? `The date cannot be after ${formatDayString(max)}`
      : iso && min && iso < min ? `The date cannot be before ${formatDayString(min)}`
      : "";
    textRef.current?.setCustomValidity(msg);
  }, [text, iso, min, max]);

  const onType = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 8);
    setText([digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join("/"));
    setIso(digits.length === 8 ? toIso(digits) : "");
  };
  const onPick = (value: string) => {
    setIso(value);
    setText(value ? formatDayString(value) : "");
  };

  return (
    <span className="relative inline-flex">
      <input type="hidden" name={name} value={iso} />
      <input
        ref={textRef}
        value={text}
        onChange={(e) => onType(e.target.value)}
        inputMode="numeric"
        placeholder="dd/mm/yyyy"
        pattern="\d{2}/\d{2}/\d{4}"
        title="dd/mm/yyyy"
        required={required}
        aria-label={ariaLabel}
        className={`${field} w-36 pr-9 tabular-nums`}
      />
      <button
        type="button"
        onClick={() => pickerRef.current?.showPicker?.()}
        className="absolute inset-y-0 right-0 grid w-9 place-items-center text-muted-foreground hover:text-teal-300"
        aria-label="Open calendar"
      >
        <CalendarDays className="size-4" />
      </button>
      {/* The browser's own calendar, invisible; only its popup is shown. */}
      <input
        ref={pickerRef}
        type="date"
        value={iso}
        min={min}
        max={max}
        onChange={(e) => onPick(e.target.value)}
        tabIndex={-1}
        aria-hidden
        className="pointer-events-none absolute bottom-0 left-0 h-0 w-full opacity-0"
      />
    </span>
  );
}
