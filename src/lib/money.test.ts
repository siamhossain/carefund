import { describe, expect, it } from "vitest";

import { formatTaka, normalizeMoney } from "./money";

describe("normalizeMoney", () => {
  it.each([
    ["1500", "1500.00"], ["1,500", "1500.00"], ["1500.5", "1500.50"], [" 0100.05 ", "100.05"], ["0.01", "0.01"],
    ["10000000", "10000000.00"],
  ])("%s → %s", (input, out) => expect(normalizeMoney(input)).toBe(out));

  it.each(["", "0", "0.00", "-5", "1.234", "abc", "1e3", "10000000.01", "1500.", ".5"])("rejects %j", (input) =>
    expect(normalizeMoney(input)).toBeNull(),
  );
});

it("formats taka", () => {
  expect(formatTaka("1234567.5")).toBe("৳1,234,567.50");
  expect(formatTaka("500.00")).toBe("৳500.00");
});
