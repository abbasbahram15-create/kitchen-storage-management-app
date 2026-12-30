import writeExcelFile from "write-excel-file/browser";
import { MEALS, people, type Company, type Headcount, type Item, type Perms, type Receipt, type Report, type Usage } from "./api";
import type { I18n } from "./i18n";
import type { Range } from "../ui/kit";

type Cell = string | number | null | { value: string | number | Date; format?: string; fontWeight?: "bold"; backgroundColor?: string; textColor?: string; type?: DateConstructor };
type Send = <T>(name: string, args: Record<string, unknown>) => Promise<T>;

const head = (...names: string[]): Cell[] => names.map((value) => ({ value, fontWeight: "bold", backgroundColor: "#3A1D46", textColor: "#FFFFFF" }));
const bold = (value: string): Cell => ({ value, fontWeight: "bold" });
const day = (iso: string): Cell => ({ value: new Date(iso + "T00:00:00Z"), type: Date, format: "yyyy-mm-dd" });

/** Everything the person may see for these dates, one sheet per tab, as real numbers and dates. */
export async function workbook({ t, dir, decimals }: I18n, company: Company, perms: Perms, range: Range, send: Send): Promise<Blob> {
  const after = decimals(company.currency);
  const cash = (value: number): Cell => ({ value, format: after ? `#,##0.${"0".repeat(after)}` : "#,##0" });
  const price = (value: number): Cell => ({ value, format: `#,##0.${"0".repeat(Math.max(2, after))}##` });
  const dates = { p_from: range.from, p_to: range.to };
  const [report, received, used, items, meals] = await Promise.all([
    send<Report>("report", dates),
    perms.received ? send<Receipt[]>("list_receipts", dates) : [],
    perms.used ? send<Usage[]>("list_usages", dates) : [],
    perms.available ? send<Item[]>("list_items", {}) : [],
    perms.customers ? send<Headcount[]>("list_headcounts", dates) : [],
  ]);
  const unit = (u: string) => t(u === "kg" ? "kg" : "piece");
  const ate = report.customers + report.employees + report.workers;
  const names = [...new Set(meals.flatMap((h) => h.contractors.map((c) => c.name)))].sort();
  const sheet = (name: string, widths: number[], data: Cell[][], frozen = true) => ({
    sheet: name, data, columns: widths.map((width) => ({ width })), rightToLeft: dir === "rtl", ...(frozen && { stickyRowsCount: 1 }),
  });
  const sheets = [
    sheet(t("summary"), [34, 18, 18, 18], [
      [bold(t("company")), company.name], [bold(t("from")), day(range.from)], [bold(t("to")), day(range.to)], [bold(t("currency")), company.currency], [],
      [bold(t("spent")), cash(report.received)], [bold(t("food_cost")), cash(report.used)], [bold(t("people_fed")), ate],
      [bold(t("cost_person")), ate ? cash(report.used / ate) : null], [bold(t("stock_value")), cash(report.stock_value)], [],
      [bold(t("customers_n")), report.customers], [bold(t("employees")), report.employees], [bold(t("contractors")), report.workers], [],
      head(t("meal"), t("people"), t("cost"), t("cost_person")),
      ...MEALS.map((m) => { const x = report.meals[m] ?? { people: 0, cost: 0 }; return [t(m), x.people, cash(x.cost), x.people ? cash(x.cost / x.people) : null]; }),
    ], false),
    perms.received && sheet(t("received"), [13, 28, 12, 10, 14, 14, 20, 30], [
      head(t("date"), t("item"), t("amount"), t("unit"), t("unit_price"), t("total_cost"), t("added_by"), t("f_note")),
      ...received.map((r) => [day(r.date), r.item, r.qty, unit(r.unit), price(r.unit_cost ?? 0), cash(r.total ?? 0), r.by, r.note]),
    ]),
    perms.used && sheet(t("used"), [13, 12, 28, 28, 12, 10, 14, 20], [
      head(t("date"), t("meal"), t("f_dish"), t("item"), t("amount"), t("unit"), t("cost"), t("added_by")),
      ...used.map((u) => [day(u.date), t(u.meal), u.dish, u.item, u.qty, unit(u.unit), cash(u.cost ?? 0), u.by]),
    ]),
    perms.available && sheet(t("available"), [28, 10, 14, 14, 14, 14, 14], [
      head(t("item"), t("unit"), t("received"), t("used"), t("left"), t("average"), t("value")),
      ...items.map((x) => [x.name, unit(x.unit), x.received ?? 0, x.used ?? 0, x.left ?? 0, price(x.avg_cost ?? 0), cash(x.value ?? 0)]),
    ]),
    perms.customers && sheet(t("customers"), [13, 12, 12, 12, ...names.map(() => 16), 12], [
      head(t("date"), t("meal"), t("customers_n"), t("employees"), ...names, t("total")),
      ...meals.map((h) => [day(h.date), t(h.meal), h.customers, h.employees, ...names.map((n) => h.contractors.find((c) => c.name === n)?.workers ?? 0), people(h)]),
    ]),
  ].filter((s) => typeof s === "object");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return writeExcelFile(sheets as any, { worker: false } as any).toBlob();
}
