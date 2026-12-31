import { useEffect, useState } from "react";
import type { HistoryRow } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { useList, useSend, useWorkspace } from "../lib/workspace";
import { Button, Empty, Show, useJob } from "../ui/kit";

export function History() {
  const i = useI18n();
  const { t, when } = i;
  const { company } = useWorkspace();
  const send = useSend();
  const first = useList<HistoryRow[]>("list_history");
  const [older, setOlder] = useState<HistoryRow[]>([]);
  const [end, setEnd] = useState(false);
  useEffect(() => { setOlder([]); setEnd(false); }, [company.id]);

  const show = (key: string, v: unknown): string => {
    if (v === null || v === undefined || v === "") return "–";
    if (key === "contractors" && Array.isArray(v)) return v.map((c) => `${c.name} ${i.number(c.workers)}`).join(i.comma) || t("no_contractors");
    if (key === "perms" && typeof v === "object") return Object.entries(v).filter(([, x]) => x).map(([k, x]) => `${t(k === "reports" ? "overview" : k === "prices" ? "perm_prices" : (k as "received"))}${x === 2 ? ` (${t("perm_add")})` : ""}`).join(i.comma) || t("perm_none");
    if (typeof v === "boolean") return t(v ? "yes" : "no");
    if (key === "date") return i.date(String(v));
    if (key === "expires_at") return i.dayOf(String(v));
    if (key === "total") return i.money(Number(v));
    if (key === "unit") return t(v === "kg" ? "unit_kg" : "unit_piece");
    if (key === "role" || key === "meal") { const w = key === "role" ? `role_${v}` : String(v); return i.has(w) ? t(w) : w; }
    return typeof v === "number" ? i.number(v) : String(v);
  };
  const label = (key: string) => (i.has(`f_${key}`) ? t(`f_${key}` as "f_item") : key);

  const rows = (list: HistoryRow[]) => list.map((h) => {
    const keys = [...new Set([...Object.keys(h.before ?? {}), ...Object.keys(h.after ?? {})])];
    const both = h.before && h.after;
    const changed = keys.filter((k) => !both || JSON.stringify(h.before![k]) !== JSON.stringify(h.after![k]));
    // An edit still has to say which entry it was, even if its name did not change.
    const about = both ? ["item", "dish", "meal", "date", "username"].filter((k) => keys.includes(k) && !changed.includes(k)) : [];
    const action = `h_${h.action}`;
    return (
      <li key={h.id}>
        <header><span><b><bdi>{h.by_name}</bdi></b>{h.by_support && <span className="soft"> ({t("support")})</span>} {i.has(action) ? t(action) : h.action}</span><time dateTime={h.at}>{when(h.at)}</time></header>
        <div className="changes">
          {about.length > 0 && <span>{about.map((k) => show(k, h.after![k])).join(i.comma)}</span>}
          {changed.map((k) => <span key={k}>{label(k)}: {both ? <><del>{show(k, h.before![k])}</del> <ins>{show(k, h.after![k])}</ins></> : <ins>{show(k, (h.after ?? h.before)![k])}</ins>}</span>)}
        </div>
      </li>
    );
  });
  const more = useJob(async () => {
    const [last] = (older.length ? older : first.data ?? []).slice(-1);
    const next = await send<HistoryRow[]>("list_history", { p_before: last?.id });
    setOlder((o) => [...o, ...next]);
    if (next.length < 50) setEnd(true);
  });
  return (
    <>
      <header className="page-head"><h1>{t("history")}</h1></header>
      <Show query={first}>
        {(list) => list.length === 0 ? <div className="panel"><Empty title={t("history_empty")} text={t("history_empty_text")} /></div> : (
          <>
            <div className="panel"><ul className="history">{rows([...list, ...older.filter((o) => !list.some((l) => l.id === o.id))])}</ul></div>
            {!end && list.length >= 50 && <div><Button busy={more.busy} onClick={more.go}>{t("show_more")}</Button></div>}
          </>
        )}
      </Show>
    </>
  );
}
