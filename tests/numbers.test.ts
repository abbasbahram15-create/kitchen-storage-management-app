import { describe, expect, it, vi } from "vitest";
vi.stubGlobal("navigator", { userAgent: "" });
const { parseAmount, parseNumber } = await import("../src/lib/tools");

describe("numbers people type", () => {
  it.each([
    ["2,5", 2.5], ["1,25", 1.25], ["0,500", 0.5], [",5", 0.5], ["١,٥", 1.5], ["١،٥", 1.5], ["١٫٥", 1.5], ["2.5", 2.5], ["1.250", 1.25],
    ["1,250.5", 1250.5], ["1,250,000", 1250000], ["١٬٢٥٠", 1250], ["25 000", 25000], [" 12 ", 12], ["25,000", 25000],
    ["", null], ["1,25,3", null], ["1.250,5", null], ["1 2", null], ["1.2.3", null], [".", null], ["-3", null],
  ])("%j is %j", (text, n) => expect(parseNumber(text)).toBe(n));
  it("asks instead of guessing when an amount could mean two things", () => {
    expect(parseAmount("1,250")).toBeNull(); expect(parseAmount("١،٢٥٠")).toBeNull();
    expect(parseAmount("1,250.5")).toBe(1250.5); expect(parseAmount("0,250")).toBe(0.25); expect(parseAmount("2,5")).toBe(2.5);
  });
});
