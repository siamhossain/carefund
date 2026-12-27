/** Marks a donor (or month) with no fixed amount: any payment settles the month. */
export function VariesBadge() {
  return (
    <span className="inline-flex items-center rounded-full bg-sky-400/15 px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-sky-300 ring-1 ring-sky-300/30">
      Amount varies
    </span>
  );
}
