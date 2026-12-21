import { describe, expect, it } from "vitest";

import { addMonths, currentPeriod, formatPeriod } from "./period";

describe("currentPeriod (Asia/Dhaka)", () => {
  it("rolls into the next month at Dhaka midnight, 18:00 UTC the day before", () => {
    expect(formatPeriod(currentPeriod(new Date("2026-12-31T17:59:59Z")))).toBe("2026-12");
    expect(formatPeriod(currentPeriod(new Date("2026-12-31T18:00:00Z")))).toBe("2027-01");
  });

  it("returns the first day at 00:00 UTC", () => {
    expect(currentPeriod(new Date("2026-06-15T10:00:00Z")).toISOString()).toBe("2026-06-01T00:00:00.000Z");
  });
});

describe("addMonths", () => {
  it("crosses year boundaries both ways", () => {
    const dec = new Date(Date.UTC(2026, 11, 1));
    expect(formatPeriod(addMonths(dec, 1))).toBe("2027-01");
    expect(formatPeriod(addMonths(dec, -12))).toBe("2025-12");
  });
});
