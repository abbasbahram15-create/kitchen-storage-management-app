import { useState, type ReactNode } from "react";
import { useI18n } from "../lib/i18n";
import { addDays, useToday } from "../lib/tools";
import { Button } from "../ui/kit";

export function groupBy<T>(rows: T[], key: (r: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const r of rows) { const k = key(r), group = m.get(k); if (group) group.push(r); else m.set(k, [r]); }
  return [...m];
}
export function Day({ date, side, children }: { date: string; side?: ReactNode; children: ReactNode }) {
  const { t, dateLong } = useI18n();
  const today = useToday();
  return (
    <section className="day">
      <header><h2>{date === today ? t("today") : date === addDays(today, -1) ? t("yesterday") : dateLong(date)}</h2>{side && <span className="num">{side}</span>}</header>
      <div className="panel">{children}</div>
    </section>
  );
}
/** Entries day by day. A long period starts with its latest days, because a year of rows makes a phone crawl. */
export function Days<T extends { date: string }>({ rows, children }: { rows: T[]; children: (date: string, day: T[]) => ReactNode }) {
  const { t } = useI18n();
  const [room, setRoom] = useState(200);
  const all = groupBy(rows, (r) => r.date);
  let shown = 0, lines = 0;
  while (shown < all.length && lines < room) lines += all[shown++][1].length;
  return <>{all.slice(0, shown).map(([date, day]) => children(date, day))}{shown < all.length && <div><Button onClick={() => setRoom(room + 200)}>{t("show_more")}</Button></div>}</>;
}
/** A row that opens for editing, or plain text for people who cannot edit. */
export function Row({ onOpen, main, side, note, sideNote }: { onOpen?: () => void; main: ReactNode; side: ReactNode; note?: ReactNode; sideNote?: ReactNode }) {
  const inner = <><span className="row-main">{main}</span><span className="row-side">{side}</span>{(note || sideNote) && <><span className="row-note">{note}</span><span className="row-note">{sideNote}</span></>}</>;
  return <li>{onOpen ? <button type="button" className="row" onClick={onOpen}>{inner}</button> : <div className="row">{inner}</div>}</li>;
}
