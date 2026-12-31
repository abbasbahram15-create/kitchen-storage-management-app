import { describe, expect, it, vi } from "vitest";
vi.stubGlobal("navigator", { userAgent: "" });
const { parseAmount, parseCash, parseNumber, parseWhole, tidy } = await import("../src/lib/tools");

describe("numbers people type", () => {
  it.each([
    ["2,5", 2.5], ["1,25", 1.25], ["0,500", 0.5], [",5", 0.5], ["١,٥", 1.5], ["١،٥", 1.5], ["١٫٥", 1.5], ["2.5", 2.5], ["1.250", 1.25],
    ["1,250.5", 1250.5], ["1,250,000", 1250000], ["١٬٢٥٠", 1250], ["25 000", 25000], [" 12 ", 12], ["25,000", 25000],
    ["", null], ["1,25,3", null], ["1.250,5", null], ["1 2", null], ["1.2.3", null], [".", null], ["-3", null],
  ])("%j is %j", (text, n) => expect(parseNumber(text)).toBe(n));
  it("asks instead of guessing when an amount could mean two things", () => {
    expect(parseAmount("1,250")).toBeNull(); expect(parseAmount("١،٢٥٠")).toBeNull();
    expect(parseAmount("1,250.5")).toBe(1250.5); expect(parseAmount("0,250")).toBe(0.25); expect(parseAmount("2,5")).toBe(2.5);
    expect(parseAmount("1.250")).toBe(1.25); expect(parseAmount("1.250", true), "pieces").toBeNull(); expect(parseAmount("1.25", true)).toBe(1.25); expect(parseAmount("1250", true)).toBe(1250);
  });
  it.each([["1.250", 1250], ["1,250", 1250], ["١٢", 12], ["12", 12], ["12.5", null], ["12,5", null], ["", null], ["-1", null]])("%j people is %j", (text, n) => expect(parseWhole(text)).toBe(n));
});
describe("dinars people type", () => {
  it.each([
    ["1.250", 1250], ["1,250", 1250], ["١٫٢٥٠", 1250], ["١٬٢٥٠", 1250], ["١،٢٥٠", 1250], ["1 250", 1250], ["1.250.000", 1250000], ["1,250,000", 1250000], ["1500000", 1500000],
    ["216.67", 216.67], ["216,5", 216.5], ["12.5", 12.5], ["0", 0], ["", null], ["-250", null], ["1,250.000", 1250], ["1,250.5", 1250.5], ["١٬٢٥٠٫٥", 1250.5],
  ])("%j is %j", (text, n) => expect(parseCash(text)).toBe(n));
  // Changing one digit next to a comma used to turn 1,500,000 into 150.
  it.each(["150,0000", "1,5000", "2150,000", "1500,000", "1,250000", "1250,500", "1250.500", "1.250,5", "1.250,000", "1,250,00", "12.5.5", "1,250 000", "."])("%j is refused, not guessed", (text) => expect(parseCash(text)).toBeNull());
  it("reads back exactly what the form writes", () => {
    for (const n of [0, 5, 216.67, 999.99, 1250, 1234.5, 1500000, 99999999999]) for (const d of [0, 2]) expect(parseCash(tidy(n, d)), `${n}`).toBe(Number(n.toFixed(d)));
  });
});
