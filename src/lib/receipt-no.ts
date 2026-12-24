/** Short, readable receipt number for donors: "CF-" + the last 6 characters of the receipt id. */
export function receiptNo(id: string): string {
  return `CF-${id.slice(-6).toUpperCase()}`;
}
