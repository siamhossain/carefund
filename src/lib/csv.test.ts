import { describe, expect, it } from "vitest";

import { csvCell, toCsv } from "./csv";

describe("csvCell", () => {
  it.each([
    ["=HYPERLINK(\"http://evil\")", `"'=HYPERLINK(""http://evil"")"`],
    ["+1+2", "'+1+2"],
    ["-2+3", "'-2+3"],
    ["@SUM(A1)", "'@SUM(A1)"],
    ["\t=1", "'\t=1"],
    ["plain", "plain"],
    ["a,b", '"a,b"'],
    ['say "hi"', '"say ""hi"""'],
    ["line\nbreak", '"line\nbreak"'],
    ["রহিম", "রহিম"],
  ])("%j → %s", (input, out) => expect(csvCell(input)).toBe(out));

  it("leaves numbers and empty cells alone", () => {
    expect(csvCell(-5)).toBe("-5");
    expect(csvCell("1500.00")).toBe("1500.00");
    expect(csvCell(null)).toBe("");
  });
});

it("builds CSV with BOM and CRLF", () => {
  expect(toCsv(["a", "b"], [["1", "=x"]])).toBe("\uFEFFa,b\r\n1,'=x\r\n");
});
