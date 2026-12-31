import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "../lib/i18n";
import { Icon } from "./icons";

/** Checked for colour blindness and contrast on white: purple, amber, green. Order is fixed. */
export const SERIES = ["#7a3e93", "#c98500", "#2f7a4b"];

export interface Series { label: string; values: number[] }

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const o = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    o.observe(ref.current!);
    return () => o.disconnect();
  }, []);
  return [ref, w] as const;
}
function niceTop(max: number) {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((t) => t >= max)!;
}
/** A bar rounded at its far end only. */
const bar = (x: number, y: number, w: number, h: number, r = 4) => {
  const k = Math.min(r, h, w / 2);
  return `M${x} ${y + h}V${y + k}q0 ${-k} ${k} ${-k}h${w - 2 * k}q${k} 0 ${k} ${k}V${y + h}z`;
};

/** A chart's frame: title, legend and the same numbers as a table. */
export function Figure({ title, legend, head, rows, tall, children }: { title: string; tall?: boolean; legend?: string[]; head: string[]; rows: (string | number)[][]; children: ReactNode }) {
  const { t } = useI18n();
  const [table, setTable] = useState(false);
  return (
    <section className={tall ? "figure tall" : "figure"}>
      <header>
        <h3>{title}</h3>
        <button type="button" className="icon-btn" aria-pressed={table} aria-label={t(table ? "see_chart" : "see_table")} title={t(table ? "see_chart" : "see_table")} onClick={() => setTable(!table)}><Icon name={table ? "overview" : "table"} /></button>
      </header>
      {table ? (
        <div className="table-wrap"><table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, n) => <tr key={n}>{r.map((c, k) => <td key={k} className={k ? "num" : ""}>{c}</td>)}</tr>)}</tbody></table></div>
      ) : (
        <>{legend && <ul className="legend">{legend.map((l, n) => <li key={l}><i style={{ background: SERIES[n] }} />{l}</li>)}</ul>}{children}</>
      )}
    </section>
  );
}

/** Columns over time, side by side or stacked. Time runs with the reading direction. */
export function Columns({ labels, series, stacked, format, tick, title }: { labels: { short: string; long: string }[]; series: Series[]; stacked?: boolean; format: (n: number) => string; tick: (n: number) => string; title: string }) {
  const { dir, lang, t } = useI18n();
  const [ref, w] = useWidth();
  const [on, setOn] = useState<number | null>(null);
  const tip = useId();
  const showing = on !== null;
  useEffect(() => {
    if (!showing) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOn(null); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [showing, ref]);
  const H = 220, B = 26, T = 10, axis = lang === "ar" ? 62 : 48;
  const n = labels.length;
  const totals = labels.map((_, k) => stacked ? series.reduce((s, x) => s + x.values[k], 0) : Math.max(...series.map((x) => x.values[k])));
  const top = niceTop(Math.max(...totals));
  const plot = Math.max(0, w - axis);
  const slot = plot / n;
  const rtl = dir === "rtl";
  const slotX = (k: number) => (rtl ? plot - (k + 1) * slot : axis + k * slot);
  const y = (v: number) => T + (H - B - T) * (1 - v / top);
  const every = Math.ceil(n / Math.max(1, Math.floor(plot / 58)));
  const thick = stacked ? Math.min(24, slot * 0.66) : Math.min(24, (slot * 0.72 - 2) / series.length);
  const at = (x: number) => setOn(Math.max(0, Math.min(n - 1, Math.floor(rtl ? (plot - x) / slot : (x - axis) / slot))));
  return (
    <div className="chart" ref={ref}>
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-label={title} tabIndex={0} aria-describedby={on !== null ? tip : undefined}
          onPointerMove={(e) => at(e.clientX - e.currentTarget.getBoundingClientRect().left)} onPointerDown={(e) => at(e.clientX - e.currentTarget.getBoundingClientRect().left)}
          onPointerLeave={(e) => { if (e.pointerType !== "touch") setOn(null); /* a tap's numbers stay until the next tap elsewhere */ }} onPointerCancel={() => setOn(null)} onBlur={() => setOn(null)}
          onKeyDown={(e) => { const d = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key]; if (d) { e.preventDefault(); setOn((o) => Math.max(0, Math.min(n - 1, o === null ? 0 : o + d))); } }}>
          {[0, 0.5, 1].map((f) => (
            <g key={f}><line className="grid" x1={rtl ? 0 : axis} x2={rtl ? plot : w} y1={y(top * f)} y2={y(top * f)} />
              <text className="tick" direction={dir} x={rtl ? w : axis - 8} y={y(top * f) + 4} textAnchor={rtl ? "start" : "end"}>{tick(top * f)}</text></g>
          ))}
          {on !== null && <rect className="hover" x={slotX(on)} y={T} width={slot} height={H - B - T} />}
          {labels.map((l, k) => {
            const mid = slotX(k) + slot / 2;
            let base = y(0);
            return (
              <g key={k}>
                {series.map((s, m) => {
                  const v = s.values[k];
                  if (v <= 0) return null;
                  const h = Math.max(1, y(0) - y(v));
                  if (stacked) {
                    const last = series.slice(m + 1).every((x) => x.values[k] <= 0);
                    const gap = base < y(0) ? 2 : 0;
                    base -= h;
                    return <path key={m} fill={SERIES[m]} d={bar(mid - thick / 2, base, thick, Math.max(1, h - gap), last ? 4 : 0)} />;
                  }
                  const order = rtl ? series.length - 1 - m : m;
                  return <path key={m} fill={SERIES[m]} d={bar(mid - (series.length * (thick + 2) - 2) / 2 + order * (thick + 2), y(0) - h, thick, h)} />;
                })}
                {k % every === 0 && <text className="tick" direction={dir} x={mid} y={H - 8} textAnchor="middle">{l.short}</text>}
              </g>
            );
          })}
        </svg>
      )}
      {on !== null && (
        <div className="tip" id={tip} role="status" style={{ left: Math.max(4, Math.min(w - 184, slotX(on) + slot / 2 - 90)) }}>
          <b>{labels[on].long}</b>
          {series.map((s, m) => <span key={m}><i style={{ background: SERIES[m] }} />{s.label}<strong>{format(s.values[on])}</strong></span>)}
          {stacked && <span className="tip-total">{t("total")}<strong>{format(totals[on])}</strong></span>}
        </div>
      )}
    </div>
  );
}

/** Ranked bars with their names and values written beside them. */
export function Bars({ rows }: { rows: { label: string; value: number; text: string; detail?: string }[] }) {
  const max = Math.max(1e-9, ...rows.map((r) => r.value));
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.label}>
          <span className="bars-label"><bdi>{r.label}</bdi>{r.detail && <small>{r.detail}</small>}</span><strong>{r.text}</strong>
          <span className="bars-track"><i style={{ inlineSize: `${(r.value / max) * 100}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}
