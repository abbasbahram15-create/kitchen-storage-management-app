import { useState } from "react";
import type { Item, Unit } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { parseAmount, tidy } from "../lib/tools";
import { useList, useSend, useWorkspace } from "../lib/workspace";
import { Button, Choice, Confirm, Dialog, Empty, NumberField, Show, TextField, fold, isKey, useJob, useToast } from "../ui/kit";
import { Icon, Pan } from "../ui/icons";

/** Low at the level the manager set, or at 15% of what was there after the last delivery. */
export function stockState(i: Item): "out" | "low" | "ok" {
  const left = i.left ?? 0;
  if (left <= 0) return "out";
  return i.low_level != null ? (left <= i.low_level ? "low" : "ok") : left <= 0.15 * (i.full ?? 0) ? "low" : "ok";
}
export function StockTag({ state }: { state: "out" | "low" }) {
  const { t } = useI18n();
  return <span className={`tag tag-${state}`}><Icon name="alert" />{t(state)}</span>;
}

export function Available() {
  const { t, qty, money } = useI18n();
  const { manager, company } = useWorkspace();
  const [find, setFind] = useState("");
  const [only, setOnly] = useState<"all" | "low" | "out">("all");
  const [open, setOpen] = useState<Item | null>(null);
  const list = useList<Item[]>("list_items");
  return (
    <>
      <header className="page-head"><h1>{t("available")}</h1></header>
      <Show query={list}>
        {(items) => {
          if (!items.length) return <div className="panel"><Empty title={t("available_empty")} text={t("available_empty_text")} /></div>;
          const rank = { out: 0, low: 1, ok: 2 };
          const rows = items.map((i) => ({ i, s: stockState(i) })).filter(({ i, s }) => (only === "all" || s === only) && fold(i.name).includes(fold(find))).sort((a, b) => rank[a.s] - rank[b.s]);
          const count = (s: string) => items.filter((i) => stockState(i) === s).length;
          return (
            <>
              <div className="filters">
                <input type="search" aria-label={t("search_items")} placeholder={t("search_items")} value={find} onChange={(e) => setFind(e.target.value)} />
                <Choice label={t("available")} value={only} onChange={setOnly} options={[{ value: "all", label: `${t("all")} (${items.length})` }, { value: "low", label: `${t("low")} (${count("low")})` }, { value: "out", label: `${t("out")} (${count("out")})` }]} />
              </div>
              {!rows.length ? <div className="panel"><Empty title={t("nothing_found")} /></div> : (
                <div className="pans">
                  {rows.map(({ i, s }) => {
                    const inner = <><Pan level={(i.left ?? 0) / (i.full || 1)} tone={s} /><strong>{qty(i.left ?? 0, i.unit)}</strong><b><bdi>{i.name}</bdi></b>{s !== "ok" && <StockTag state={s} />}
                      <small>{t("received_n", { n: qty(i.received ?? 0, i.unit) })}<br />{t("used_n", { n: qty(i.used ?? 0, i.unit) })}{i.value !== undefined && <><br />{t("worth", { n: money(i.value, company.currency) })}</>}</small></>;
                    return manager ? <button type="button" className="pan-cell" key={i.id} onClick={() => setOpen(i)}>{inner}</button> : <div className="pan-cell" key={i.id}>{inner}</div>;
                  })}
                </div>
              )}
            </>
          );
        }}
      </Show>
      {open && <ItemForm item={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function ItemForm({ item, onClose }: { item: Item; onClose: () => void }) {
  const { t, money, qty } = useI18n();
  const { company } = useWorkspace();
  const send = useSend();
  const toast = useToast();
  const [name, setName] = useState(item.name);
  const [unit, setUnit] = useState<Unit>(item.unit);
  const [low, setLow] = useState(item.low_level == null ? "" : tidy(item.low_level));
  const [deleting, setDeleting] = useState(false);
  const update = async (p_relabel: boolean) => { await send("update_item", { p_id: item.id, p_name: name, p_unit: unit, p_low: low.trim() ? parseAmount(low) ?? -1 : null, p_relabel }); toast(t("saved")); };
  const job = useJob(() => update(false), onClose);
  const amount = item.received ?? 0;
  if (isKey(job.raw, "err.unit_used")) return <Confirm title={t("unit_title", { name: item.name })} text={t("unit_text", { a: qty(amount, item.unit), b: qty(amount, unit) })} action={t("unit_change")} run={() => update(true)} onClose={onClose} onBack={job.reset} />;
  if (deleting) return <Confirm title={t("delete_item")} text={t("confirm_delete_text")} action={t("delete")} run={() => send("delete_item", { p_id: item.id })} onClose={onClose} onBack={() => setDeleting(false)} />;
  return (
    <Dialog title={t("edit_item")} onClose={onClose} onSubmit={job.go} error={job.error} actions={<><Button className="start" look="quiet" icon="trash" onClick={() => setDeleting(true)}>{t("delete")}</Button><Button type="submit" look="main" busy={job.busy}>{t("save")}</Button></>}>
      <TextField label={t("item_name")} value={name} maxLength={80} onChange={setName} />
      <Choice label={t("measured_in")} value={unit} onChange={setUnit} options={[{ value: "kg", label: t("unit_kg") }, { value: "piece", label: t("unit_piece") }]} />
      <NumberField exact label={t("low_level")} suffix={t(unit)} value={low} onChange={setLow} help={item.avg_cost !== undefined && item.avg_cost > 0 ? t("avg_price", { n: `${money(item.avg_cost, company.currency, true)}${t(item.unit === "kg" ? "per_kg" : "per_piece")}` }) : undefined} />
    </Dialog>
  );
}
