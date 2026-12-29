import Link from "next/link";

import { Field, TextInput } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui-kit";
import { addMonths, currentPeriod, formatPeriod, periodLabel } from "@/lib/period";
import { periodSchema } from "@/lib/validation/receipts";

export type MonthRange = { from?: Date; to?: Date };

/** Read ?from=YYYY-MM&to=YYYY-MM (either optional; swapped if reversed). */
export function parseMonthRange(q: Record<string, string | string[] | undefined>): MonthRange {
  const month = (v: string | string[] | undefined) => {
    const r = periodSchema.safeParse(typeof v === "string" ? v : "");
    return r.success ? r.data : undefined;
  };
  let from = month(q.from);
  let to = month(q.to);
  if (from && to && from > to) [from, to] = [to, from];
  return { from, to };
}

export function rangeLabel({ from, to }: MonthRange) {
  if (!from && !to) return "All time";
  if (from && to && from.getTime() === to.getTime()) return periodLabel(from);
  return `${from ? periodLabel(from) : "Start"} – ${to ? periodLabel(to) : "now"}`;
}

/**
 * From/to month pickers plus one-tap presets. Plain GET form: works without JavaScript.
 * With no range chosen the pickers show `start` (the first month there is data for) to this month,
 * never an empty "----" field.
 */
export function MonthRangeFilter({ base, range, start, className = "" }: {
  base: string; range: MonthRange; start?: Date | null; className?: string;
}) {
  const now = currentPeriod();
  const first = start && start < now ? start : now; // before the fund's start month there is no earlier month
  const link = (f?: Date, t?: Date) => {
    const p = new URLSearchParams();
    if (f) p.set("from", formatPeriod(f));
    if (t) p.set("to", formatPeriod(t));
    return p.size ? `${base}?${p}` : base;
  };
  const presets = [
    { label: "All time", href: link() },
    { label: "This month", href: link(now, now) },
    { label: "Last 3 months", href: link(addMonths(now, -2), now) },
    { label: "Last 6 months", href: link(addMonths(now, -5), now) },
    { label: "This year", href: link(new Date(Date.UTC(now.getUTCFullYear(), 0, 1)), now) },
  ];
  const current = link(range.from, range.to);

  return (
    <Panel className={className}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <form action={base} className="flex flex-wrap items-end gap-2">
          <Field label="From month"><TextInput key={`from-${current}`} name="from" type="month" defaultValue={formatPeriod(range.from ?? first)} /></Field>
          <Field label="To month"><TextInput key={`to-${current}`} name="to" type="month" defaultValue={formatPeriod(range.to ?? now)} /></Field>
          <Button type="submit" size="sm">Apply</Button>
        </form>
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <Link
              key={p.label}
              href={p.href}
              className={`rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition ${
                p.href === current ? "bg-teal-400/15 text-teal-200 ring-teal-300/40" : "text-muted-foreground ring-ink/10 hover:text-foreground hover:ring-ink/20"
              }`}
            >
              {p.label}
            </Link>
          ))}
        </div>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Showing: <span className="text-foreground">{rangeLabel(range)}</span></p>
    </Panel>
  );
}
