/**
 * CSV for Excel/Sheets, safe against formula injection (OWASP "CSV injection"):
 * a text cell starting with = + - @ tab or CR is prefixed with ' so spreadsheets show it as text.
 * Donor names, references and descriptions are user-typed, so this matters.
 */
export type Cell = string | number | null | undefined;

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: Cell): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (typeof value === "string" && FORMULA_START.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) || s !== s.trim() ? `"${s.replaceAll('"', '""')}"` : s;
}

/** Rows → CSV text with a UTF-8 BOM (so Excel shows ৳ and Bangla names) and CRLF line ends. */
export function toCsv(header: string[], rows: Cell[][]): string {
  return "\uFEFF" + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
