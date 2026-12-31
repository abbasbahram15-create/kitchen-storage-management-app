import type { CSSProperties } from "react";
import { Link } from "react-router";
import { AppError, MEALS, type Item, type Report } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { cannotSave, saveFile } from "../lib/tools";
import { useList, useSend, useWorkspace } from "../lib/workspace";
import { Bars, Columns, Figure } from "../ui/charts";
import { Button, Empty, Problem, RangePicker, Show, useJob, useRange, useStillHere, useToast } from "../ui/kit";
import { StockTag, stockState } from "./Available";
import { Row } from "./shared";

type Day = Report["days"][number];
/** Past ten weeks, single days are too thin to read, so they are added up into weeks. */
function byWeek(days: Day[]): Day[] {
  const out: Day[] = [];
  days.forEach((d, n) => {
    if (n % 7 === 0) out.push({ ...d });
    else for (const k of ["received", "used", "breakfast", "lunch", "dinner"] as const) out[out.length - 1][k] += d[k];
  });
  return out;
}

export function Overview() {
  const i = useI18n();
  const { t, number, qty, money: cash, short, date, dateShort } = i;
  const { company, base, perms } = useWorkspace();
  const send = useSend();
  const toast = useToast();
  const still = useStillHere();
  const [range, setRange] = useRange("30");
  const query = useList<Report>("report", { p_from: range.from, p_to: range.to });
  const items = useList<Item[]>("list_items", {}, perms.available > 0).data ?? [];
  const job = useJob(async () => {
    if (cannotSave) throw new AppError("err.webview");
    const { workbook } = await import("../lib/excel");
    const file = await workbook(i, company, perms, range, send);
    if (still() && await saveFile(`AxialKitchen-${company.slug}-${range.from}-${range.to}.xlsx`, file)) toast(t("exported"));
  });
  const low = items.map((x) => ({ x, s: stockState(x) })).filter((r): r is { x: Item; s: "low" | "out" } => r.s !== "ok").sort((a, b) => (a.s === b.s ? 0 : a.s === "out" ? -1 : 1));
  return (
    <>
      <header className="page-head"><h1>{t("overview")}</h1><RangePicker value={range} onChange={setRange} /><Button icon="download" busy={job.busy} onClick={job.go}>{t(job.busy ? "exporting" : "export")}</Button></header>
      {job.error && <Problem text={job.error} />}
      <Show query={query}>
        {(r) => {
          const ate = r.customers + r.employees + r.workers;
          const weekly = r.days.length > 70;
          const days = weekly ? byWeek(r.days) : r.days;
          const labels = days.map((d) => ({ short: dateShort(d.d), long: weekly ? t("week_of", { date: date(d.d) }) : date(d.d) }));
          const moneySeries = [{ label: t("received"), values: days.map((d) => d.received) }, { label: t("used"), values: days.map((d) => d.used) }];
          const mealSeries = MEALS.map((m) => ({ label: t(m), values: days.map((d) => d[m]) }));
          const nothing = !r.received && !r.used && !ate;
          const who = [{ label: t("customers_n"), value: r.customers }, { label: t("employees"), value: r.employees }, { label: t("contractors"), value: r.workers }];
          const perMeal = MEALS.map((m) => ({ m, ...(r.meals[m] ?? { people: 0, cost: 0 }) })).filter((x) => x.people > 0);
          const kpis = [["cost_person", ate ? cash(r.used / ate) : "–"], ["people_fed", number(ate)], ["food_cost", cash(r.used)], ["spent", cash(r.received)], ["stock_value", cash(r.stock_value)]] as const;
          return (
            <>
              <dl className={`kpis${kpis.some(([, text]) => text.length > 13) ? " long" : ""}`}>
                {kpis.map(([word, text]) =>
                  // The figure is sized by its length, so a long amount stays whole on one line.
                  <div key={word}><dt>{t(word)}</dt><dd style={{ "--letters": text.length } as CSSProperties}>{text}</dd></div>)}
              </dl>
              {nothing ? <div className="panel"><Empty title={t("overview_empty")} text={t("overview_empty_text")} /></div> : (
                <div className="figures">
                  <div className="wide-figure">
                    <Figure title={`${t(weekly ? "chart_money_week" : "chart_money")} (${t("iqd")})`} legend={moneySeries.map((s) => s.label)} head={[t("date"), t("received"), t("used")]} rows={days.map((d, n) => [labels[n].long, cash(d.received), cash(d.used)])}>
                      <Columns title={t(weekly ? "chart_money_week" : "chart_money")} labels={labels} series={moneySeries} format={cash} tick={short} />
                    </Figure>
                  </div>
                  <div className="wide-figure">
                    <Figure title={t(weekly ? "chart_people_week" : "chart_people")} legend={mealSeries.map((s) => s.label)} head={[t("date"), ...MEALS.map((m) => t(m)), t("total")]} rows={days.map((d, n) => [labels[n].long, number(d.breakfast), number(d.lunch), number(d.dinner), number(d.breakfast + d.lunch + d.dinner)])}>
                      <Columns stacked title={t(weekly ? "chart_people_week" : "chart_people")} labels={labels} series={mealSeries} format={number} tick={short} />
                    </Figure>
                  </div>
                  <Figure tall title={t("chart_items")} head={[t("item"), t("amount"), t("cost")]} rows={r.top_items.map((x) => [x.item, qty(x.qty, x.unit), cash(x.cost)])}>
                    {r.top_items.length ? <Bars rows={r.top_items.map((x) => ({ label: x.item, value: x.cost, text: cash(x.cost), detail: qty(x.qty, x.unit) }))} /> : <p className="soft">{t("used_empty")}</p>}
                  </Figure>
                  <Figure title={t("chart_who")} head={[t("chart_who"), t("people")]} rows={[...who.map((w) => [w.label, number(w.value)]), ...r.contractors.map((c) => [c.name, number(c.workers)])]}>
                    <Bars rows={who.map((w) => ({ ...w, text: number(w.value) }))} />
                    {r.contractors.length > 0 && <div className="table-wrap" style={{ marginBlockStart: "1.25rem" }}><table><thead><tr><th>{t("by_contractor")}</th><th>{t("workers")}</th></tr></thead><tbody>{r.contractors.map((c) => <tr key={c.name}><td><bdi>{c.name}</bdi></td><td className="num">{number(c.workers)}</td></tr>)}</tbody></table></div>}
                  </Figure>
                  {perMeal.length > 0 && <Figure title={t("chart_meals")} head={[t("meal"), t("people"), t("cost"), t("cost_person")]} rows={perMeal.map((x) => [t(x.m), number(x.people), cash(x.cost), cash(x.cost / x.people)])}>
                    <Bars rows={perMeal.map((x) => ({ label: t(x.m), value: x.cost / x.people, text: cash(x.cost / x.people), detail: t("people_total", { n: number(x.people) }) }))} />
                  </Figure>}
                </div>
              )}
              {low.length > 0 && <section className="day"><header><h2>{t("running_low")}</h2><Link to={`${base}/available`}>{t("available")}</Link></header><div className="panel"><ul className="rows">{low.map(({ x, s }) => <Row key={x.id} main={<bdi>{x.name}</bdi>} side={<><StockTag state={s} /> {t("left_n", { n: qty(x.left ?? 0, x.unit) })}</>} />)}</ul></div></section>}
            </>
          );
        }}
      </Show>
    </>
  );
}
