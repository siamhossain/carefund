import { formatPeriod, periodLabel } from "./period";

/**
 * The fund's official first month. Donors can register, be approved and look around earlier, but
 * nothing dated before it counts: no dues, reminders, collection or expenses.
 * FUND_START_MONTH ("YYYY-MM") overrides it, e.g. to try donations on a development site.
 */
const DEFAULT_START = "2027-01";

/** First of the start month, as a period (UTC midnight). */
export function startPeriod(): Date {
  const value = process.env.FUND_START_MONTH || DEFAULT_START;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) throw new Error(`FUND_START_MONTH must look like "2027-01", got "${value}"`);
  return new Date(`${value}-01T00:00:00Z`);
}

/** The start as an instant: midnight in Dhaka. Receipts carry timestamps, so compare them with this. */
export const startInstant = () => new Date(`${formatPeriod(startPeriod())}-01T00:00:00+06:00`);

export const beforeStart = (period: Date) => period < startPeriod();

/** "January 2027" */
export const startLabel = () => periodLabel(startPeriod());

/** The later of a period and the start month. */
export const notBeforeStart = (period: Date) => (beforeStart(period) ? startPeriod() : period);
