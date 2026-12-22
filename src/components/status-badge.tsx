const styles: Record<string, string> = {
  PAID: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  PARTIAL: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  UNPAID: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
};

export function StatusBadge({ status }: { status: "PAID" | "PARTIAL" | "UNPAID" }) {
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${styles[status]}`}>{status.toLowerCase()}</span>;
}
