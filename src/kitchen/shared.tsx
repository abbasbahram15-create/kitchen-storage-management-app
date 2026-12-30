import type { ReactNode } from "react";
import { useI18n } from "../lib/i18n";
import { addDays, isoDay } from "../lib/tools";

export function groupBy<T>(rows: T[], key: (r: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
  return [...m];
}
export function Day({ date, side, children }: { date: string; side?: ReactNode; children: ReactNode }) {
  const { t, dateLong } = useI18n();
  const today = isoDay();
  return (
    <section className="day">
      <header><h2>{date === today ? t("today") : date === addDays(today, -1) ? t("yesterday") : dateLong(date)}</h2>{side && <span className="num">{side}</span>}</header>
      <div className="panel">{children}</div>
    </section>
  );
}
/** A row that opens for editing, or plain text for people who cannot edit. */
export function Row({ onOpen, main, side, note, sideNote }: { onOpen?: () => void; main: ReactNode; side: ReactNode; note?: ReactNode; sideNote?: ReactNode }) {
  const inner = <><span className="row-main">{main}</span><span className="row-side">{side}</span>{(note || sideNote) && <><span className="row-note">{note}</span><span className="row-note">{sideNote}</span></>}</>;
  return <li>{onOpen ? <button type="button" className="row" onClick={onOpen}>{inner}</button> : <div className="row">{inner}</div>}</li>;
}
