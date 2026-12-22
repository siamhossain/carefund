/**
 * Display dates as dd/mm/yyyy everywhere.
 * Timestamps are shown in Asia/Dhaka; DATE columns (stored at UTC midnight) pass tz "UTC".
 */
const parts = (d: Date, tz: string, time = false) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: tz, day: "2-digit", month: "2-digit", year: "numeric",
      ...(time ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } : {}),
    }).formatToParts(d).map((p) => [p.type, p.value]),
  );

/** 05/12/2026 */
export function formatDate(d: Date, tz = "Asia/Dhaka"): string {
  const p = parts(d, tz);
  return `${p.day}/${p.month}/${p.year}`;
}

/** 05/12/2026 16:30 */
export function formatDateTime(d: Date, tz = "Asia/Dhaka"): string {
  const p = parts(d, tz, true);
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/** "2026-12-05" (form value) → "05/12/2026" */
export function formatDayString(s: string): string {
  const [y, m, d] = s.split("-");
  return `${d}/${m}/${y}`;
}
