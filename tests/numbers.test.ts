import { describe, expect, it, vi } from "vitest";
vi.stubGlobal("navigator", { userAgent: "" });
const { newSend, parseAmount, parseCash, parseNumber, parseWhole, siteOf, tidy } = await import("../src/lib/tools");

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
  it.each(["1,2000", "150,0000", "2150,000"])("%j is no amount of anything", (text) => { expect(parseAmount(text)).toBeNull(); expect(parseAmount(text, true)).toBeNull(); });
  it.each(["1,20", "1,5", "1.2000", "1.125", "1.250.000"])("%j is no number of pieces", (text) => expect(parseAmount(text, true)).toBeNull());
  it.each([["1.5", 1.5], ["١٫٥", 1.5], ["1,250,000", 1250000], ["1,250.5", 1250.5], ["120", 120], [".5", 0.5]])("%j pieces is %j", (text, n) => expect(parseAmount(text, true)).toBe(n));
  it("always takes back the amount that is in the books", () => {
    expect(parseAmount("1.125", true, 1.125)).toBe(1.125); expect(parseAmount("1.125", true, 2)).toBeNull(); expect(parseAmount("1,125", true, 1.125)).toBeNull();
  });
  it.each([["1.250", 1250], ["1,250", 1250], ["١٢", 12], ["12", 12], ["12.5", null], ["12,5", null], ["1,00", null], ["2.00", null], ["1,50", null], ["", null], ["-1", null]])("%j people is %j", (text, n) => expect(parseWhole(text)).toBe(n));
});
describe("dinars people type", () => {
  it.each([
    ["1.250", 1250], ["1,250", 1250], ["١٫٢٥٠", 1250], ["١٬٢٥٠", 1250], ["١،٢٥٠", 1250], ["1 250", 1250], ["1.250.000", 1250000], ["1,250,000", 1250000], ["1500000", 1500000],
    ["0", 0], ["", null], ["-250", null], ["1,250.00", 1250], ["1250.00", 1250],
  ])("%j is %j, for a sum and for a price", (text, n) => { expect(parseCash(text)).toBe(n); expect(parseCash(text, 2)).toBe(n); });
  it.each([["216.67", 216.67], ["12.5", 12.5], [".5", 0.5], ["1,250.5", 1250.5], ["١٬٢٥٠٫٥", 1250.5]])("only a price can be %j", (text, n) => { expect(parseCash(text, 2)).toBe(n); expect(parseCash(text)).toBeNull(); });
  // One digit typed or deleted next to a comma used to turn 1,500,000 into 150 and 25,000 into 25.
  it.each(["150,0000", "1,5000", "2150,000", "1500,000", "1,250000", "1250,500", "1250.500", "1.250,5", "1.250,000", "1,250,00", "12.5.5", "1,250 000", ".", "25,00", "1,50", "2,5", "1,250.500"])("%j is refused, not guessed", (text) => { expect(parseCash(text)).toBeNull(); expect(parseCash(text, 2)).toBeNull(); });
  it("never takes a sum with a digit missing from its last group", () => {
    for (const mark of [",", ".", " ", "٬"]) for (const n of ["25", "1", "999", `1${mark}500`]) for (const rest of ["0", "00", "5", "50"]) expect(parseCash(n + mark + rest), n + mark + rest).toBeNull();
  });
  it("reads back exactly what the form writes", () => {
    for (const n of [0, 5, 216.67, 999.99, 1250, 1234.5, 1500000, 99999999999]) for (const d of [0, 2] as const) expect(parseCash(tidy(n, d), d), `${n}`).toBe(Number(n.toFixed(d)));
  });
});

it("does not take three noughts after a dot for nothing: 1250.000 may be 1.250.000", () => {
  for (const t of ["1250.000", "12500.000", "١٢٥٠٫٠٠٠"]) { expect(parseCash(t)).toBeNull(); expect(parseCash(t, 2)).toBeNull(); }
  expect(parseCash("1250.00")).toBe(1250); expect(parseCash("1.250.000")).toBe(1250000);
});

describe("the address people open the app at", () => {
  it.each([
    ["", ""], ["kitchen.example.com", "https://kitchen.example.com/"], [" http://Kitchen.example.com/#/admin ", "https://kitchen.example.com/"], ["https://example.com/app", "https://example.com/app/"],
    ["https://example.com/app/", "https://example.com/app/"], ["example.com/app/index.html?x=1", "https://example.com/app/index.html"],
  ])("%j is kept as %j", (text, site) => expect(siteOf(text)).toBe(site));
  it("leaves nonsense for the server to refuse", () => expect(siteOf("a b")).toBe("https://a b"));
});

it("marks every save with its own number, in the form the database wants", () => {
  const many = Array.from({ length: 200 }, newSend);
  expect(new Set(many).size).toBe(200); for (const s of many) expect(s).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
});
