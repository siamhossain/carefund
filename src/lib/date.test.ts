import { describe, expect, it } from "vitest";

import { formatDate, formatDateTime, formatDayString } from "./date";

describe("date formatting (dd/mm/yyyy)", () => {
  it("shows timestamps in Asia/Dhaka", () => {
    expect(formatDate(new Date("2026-12-04T19:00:00Z"))).toBe("05/12/2026"); // 01:00 on 5 Dec in Dhaka
    expect(formatDateTime(new Date("2026-12-04T19:05:00Z"))).toBe("05/12/2026 01:05");
  });
  it("keeps DATE columns on their calendar day", () => {
    expect(formatDate(new Date(Date.UTC(2026, 0, 9)), "UTC")).toBe("09/01/2026");
  });
  it("reformats form values", () => {
    expect(formatDayString("2026-03-07")).toBe("07/03/2026");
  });
});
