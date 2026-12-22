const styles: Record<string, string> = {
  PAID: "bg-green-400/15 text-green-300 ring-green-400/30",
  PARTIAL: "bg-amber-400/15 text-amber-300 ring-amber-400/30",
  UNPAID: "bg-rose-400/15 text-rose-300 ring-rose-400/30",
};

export function StatusBadge({ status }: { status: "PAID" | "PARTIAL" | "UNPAID" }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ring-1 ${styles[status]}`}>
      <span className="size-1.5 rounded-full bg-current" />
      {status.toLowerCase()}
    </span>
  );
}
