/**
 * Contribution periods: a DATE on the first day of a month, in Asia/Dhaka.
 * Dhaka is UTC+6 with no DST, so a fixed offset is exact.
 * Periods are represented as JS Dates at 00:00 UTC on the 1st, which Prisma
 * stores unchanged in a `@db.Date` column.
 */
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

/** The period containing `now` as seen in Asia/Dhaka. */
export function currentPeriod(now: Date = new Date()): Date {
  const dhaka = new Date(now.getTime() + DHAKA_OFFSET_MS);
  return new Date(Date.UTC(dhaka.getUTCFullYear(), dhaka.getUTCMonth(), 1));
}

/** Shift a period by whole months (negative goes back). */
export function addMonths(period: Date, months: number): Date {
  return new Date(Date.UTC(period.getUTCFullYear(), period.getUTCMonth() + months, 1));
}

/** "2026-12" */
export function formatPeriod(period: Date): string {
  return `${period.getUTCFullYear()}-${String(period.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** "December 2026" */
export function periodLabel(period: Date): string {
  return period.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** Today's date in Asia/Dhaka as "YYYY-MM-DD" (for date inputs). */
export function todayInDhaka(now: Date = new Date()): string {
  return new Date(now.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}
