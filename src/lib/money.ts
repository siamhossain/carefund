/**
 * Money is BDT with 2 decimals, carried as strings ("1500.00") end to end so it never
 * touches JS floats. Prisma Decimal columns accept these strings directly.
 * (Arithmetic helpers arrive with receipts in Phase 5.)
 */
export const MAX_AMOUNT_TAKA = 10_000_000; // 1 crore: well above any monthly donation

const MONEY_RE = /^(\d{1,8})(?:\.(\d{1,2}))?$/;

/** "1,500" / "1500.5" / " 1500.50 " → "1500.50"; null if not a positive amount ≤ MAX. */
export function normalizeMoney(input: string): string | null {
  const match = MONEY_RE.exec(input.trim().replaceAll(",", ""));
  if (!match) return null;
  const taka = match[1].replace(/^0+(?=\d)/, "");
  const paisa = (match[2] ?? "").padEnd(2, "0");
  if (/^0+$/.test(taka) && paisa === "00") return null; // zero
  if (Number(taka) > MAX_AMOUNT_TAKA || (Number(taka) === MAX_AMOUNT_TAKA && paisa !== "00")) return null;
  return `${taka}.${paisa}`;
}

/** "1500.50" → "৳1,500.50" for display. */
export function formatTaka(amount: string | { toString(): string }): string {
  const [taka, paisa = "00"] = amount.toString().split(".");
  return `৳${taka.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${paisa.padEnd(2, "0")}`;
}
