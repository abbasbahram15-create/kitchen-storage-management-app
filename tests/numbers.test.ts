import { describe, expect, it, vi } from "vitest";
vi.stubGlobal("navigator", { userAgent: "" });
const { cashText, parseAmount, parseCash, parseNumber } = await import("../src/lib/tools");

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
describe("dinars people type", () => {
  it.each([
    ["1.250", 1250], ["1,250", 1250], ["١٫٢٥٠", 1250], ["١٬٢٥٠", 1250], ["١،٢٥٠", 1250], ["1 250", 1250], ["1.250.000", 1250000], ["1,250,000", 1250000], ["1500000", 1500000],
    ["216.67", 216.67], ["216,5", 216.5], ["12.5", 12.5], ["1250.125", 1250.125], ["0", 0], ["", null], ["1.250,5", null], ["-250", null],
  ])("%j is %j", (text, n) => expect(parseCash(text)).toBe(n));
  it("reads back exactly what it writes", () => {
    for (const n of [0, 5, 216.67, 999.99, 1250, 1234.5, 1500000, 99999999999]) for (const d of [0, 2] as const) expect(parseCash(cashText(n, d)), `${n}`).toBe(Number(n.toFixed(d)));
    expect(cashText(1500000)).toBe("1,500,000"); expect(cashText(216.666, 2)).toBe("216.67");
  });
});
