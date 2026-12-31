import { useState } from "react";
import type { Item, Meal, Usage } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { isoDay, newSend, parseAmount, tidy, useDraft } from "../lib/tools";
import { useList, useSend, useWorkspace } from "../lib/workspace";
import { AlreadySaved, Button, Combo, Confirm, DateField, Dialog, Empty, IconButton, MealChoice, NumberField, RangePicker, Show, TextField, fold, isKey, likelyMeal, now, useJob, useRange, useToast } from "../ui/kit";
import { Day, Days, Row, groupBy } from "./shared";

export function Used() {
  const { t, qty, money, comma } = useI18n();
  const { perms, manager } = useWorkspace();
  const [range, setRange] = useRange("7");
  const [open, setOpen] = useState<Usage | "new" | null>(null);
  const list = useList<Usage[]>("list_usages", { p_from: range.from, p_to: range.to });
  const cost = (rows: Usage[]) => perms.prices ? money(rows.reduce((s, r) => s + (r.cost ?? 0), 0)) : "";
  return (
    <>
      <header className="page-head"><h1>{t("used")}</h1><RangePicker value={range} onChange={setRange} />{perms.used >= 2 && <Button look="main" icon="plus" onClick={() => setOpen("new")}>{t("add_food")}</Button>}</header>
      <Show query={list}>
        {(rows) => rows.length === 0 ? <div className="panel"><Empty title={t("used_empty")} text={perms.used >= 2 ? t("used_empty_text") : undefined} /></div> :
          <Days key={range.from} rows={rows}>{(date, day) => (
            <Day key={date} date={date} side={cost(day)}>
              {groupBy(day, (r) => r.dish_id).map(([key, lines]) => (
                <section className="dish" key={key}>
                  <header><h3><bdi>{lines[0].dish}</bdi><small>{t(lines[0].meal)}. {t("by_dish", { name: [...new Set(lines.map((l) => l.by))].join(comma) })}</small></h3><strong className="num">{cost(lines)}</strong></header>
                  <ul className="rows">{lines.map((u) => <Row key={u.id} onOpen={manager ? () => setOpen(u) : undefined} main={<bdi>{u.item}</bdi>} side={<>{qty(u.qty, u.unit)}{u.cost !== undefined && <span className="soft">{comma}<bdi>{money(u.cost)}</bdi></span>}</>} />)}</ul>
                </section>
              ))}
            </Day>
          )}</Days>}
      </Show>
      {open === "new" && <CookForm onClose={() => setOpen(null)} />}
      {open && open !== "new" && <UsageForm key={open.id} old={open} onClose={() => setOpen(null)} />}
    </>
  );
}

interface Line { key: number; item: string; qty: string }
interface Form { dish: string; meal: Meal; on: string; lines: Line[]; send: string }

function CookForm({ onClose }: { onClose: () => void }) {
  const { t, qty, fence } = useI18n();
  const { company } = useWorkspace();
  const send = useSend();
  const toast = useToast();
  const items = useList<Item[]>("list_items").data ?? [];
  const [f, change, clear] = useDraft<Form>(`cook-${company.id}`, () => ({ dish: "", meal: likelyMeal(), on: isoDay(), lines: [{ key: 0, item: "", qty: "" }], send: newSend() }));
  const [tried, setTried] = useState(false);
  const find = (name: string) => items.find((x) => fold(x.name) === fold(name));
  const read = (l: Line) => parseAmount(l.qty, find(l.item)?.unit === "piece");
  const setLine = (key: number, c: Partial<Line>) => change({ lines: f.lines.map((l) => (l.key === key ? { ...l, ...c } : l)) });
  const filled = f.lines.filter((l) => l.item.trim() || l.qty.trim());
  /** What is left of an item once the other lines of this dish have taken theirs. */
  const leftFor = (line: Line, item: Item) => Number(tidy((item.left ?? 0) - f.lines.reduce((s, l) => s + (l !== line && find(l.item)?.id === item.id ? read(l) ?? 0 : 0), 0)));
  const job = useJob(async () => {
    await send("add_usage", { p_dish: f.dish, p_meal: f.meal, p_on: f.on, p_lines: filled.map((l) => ({ item: find(l.item)!.id, qty: read(l) })), p_send: f.send });
    toast(`${t("saved")}: ${fence(f.dish.trim())}`);
    clear();
  }, onClose);
  const save = () => { setTried(true); if (filled.every((l) => find(l.item) && read(l))) void job.go(); };
  if (isKey(job.raw, "err.sent_before")) return <AlreadySaved onBack={job.reset} same={() => { clear(); onClose(); }} another={() => { now(() => change({ send: newSend() })); save(); }} />;
  return (
    <Dialog wide title={t("add_food")} onClose={onClose} onSubmit={save} error={job.error} actions={<Button type="submit" look="main" busy={job.busy}>{t("save")}</Button>}>
      <TextField label={t("dish")} placeholder={t("dish_hint")} value={f.dish} maxLength={80} onChange={(dish) => change({ dish })} />
      <MealChoice value={f.meal} onChange={(meal) => change({ meal })} />
      <div className="lines">
        <h3>{t("items_used")}</h3>
        {f.lines.map((l) => {
          const item = find(l.item), q = read(l), left = item && leftFor(l, item);
          const over = left !== undefined && q !== null && q > left;
          const started = l.item.trim() || l.qty.trim();
          return (
            <div className="line" key={l.key}>
              <Combo label={t("item")} value={l.item} options={items.filter((x) => (x.left ?? 1) > 0)} onText={(v) => setLine(l.key, { item: v })} onPick={(o) => setLine(l.key, { item: o.name })}
                detail={(o) => o.left !== undefined && t("left_n", { n: qty(o.left, o.unit) })} empty={t("no_match")} error={tried && started && !item ? t("choose_item") : undefined} />
              <NumberField kind={item?.unit ?? "kg"} label={t("amount")} suffix={item && t(item.unit)} value={l.qty} onChange={(v) => setLine(l.key, { qty: v })}
                error={over ? t("not_enough", { n: qty(Math.max(0, left), item!.unit) }) : tried && started && !q ? t("err.amount") : undefined} help={item && left !== undefined ? t("left_n", { n: qty(Math.max(0, left), item.unit) }) : undefined} />
              <IconButton icon="trash" label={t("remove")} disabled={f.lines.length === 1} onClick={() => change({ lines: f.lines.filter((x) => x !== l) })} />
            </div>
          );
        })}
        <Button icon="plus" onClick={() => change({ lines: [...f.lines, { key: Math.max(...f.lines.map((l) => l.key)) + 1, item: "", qty: "" }] })}>{t("add_item")}</Button>
      </div>
      <DateField label={t("cooked_on")} value={f.on} onChange={(on) => change({ on })} />
    </Dialog>
  );
}

function UsageForm({ old, onClose }: { old: Usage; onClose: () => void }) {
  const { t, qty } = useI18n();
  const send = useSend();
  const toast = useToast();
  const items = useList<Item[]>("list_items").data ?? [];
  const [f, setF] = useState({ item: old.item, dish: old.dish, meal: old.meal, qty: tidy(old.qty), on: old.date });
  const [deleting, setDeleting] = useState(false);
  const item = items.find((x) => fold(x.name) === fold(f.item)), unit = item?.unit ?? old.unit;
  const job = useJob(async () => {
    await send("update_usage", { p_id: old.id, p_item: item?.id ?? null, p_dish: f.dish, p_meal: f.meal, p_qty: parseAmount(f.qty, unit === "piece", old.qty), p_on: f.on, p_rev: old.rev });
    toast(t("saved"));
  }, onClose);
  if (deleting) return <Confirm title={t("confirm_delete")} text={t("confirm_delete_text")} action={t("delete")} run={() => send("delete_usage", { p_id: old.id })} onClose={onClose} onBack={() => setDeleting(false)} />;
  return (
    <Dialog title={t("edit_used")} onClose={onClose} onSubmit={job.go} error={job.error} actions={<><Button className="start" look="quiet" icon="trash" onClick={() => setDeleting(true)}>{t("delete")}</Button><Button type="submit" look="main" busy={job.busy}>{t("save")}</Button></>}>
      <TextField label={t("dish")} value={f.dish} maxLength={80} onChange={(dish) => setF({ ...f, dish })} />
      <MealChoice value={f.meal} onChange={(meal) => setF({ ...f, meal })} />
      <Combo label={t("item")} value={f.item} options={items} onText={(v) => setF({ ...f, item: v })} onPick={(o) => setF({ ...f, item: o.name })} detail={(o) => o.left !== undefined && t("left_n", { n: qty(o.left, o.unit) })} empty={t("no_match")} />
      <NumberField kind={unit} was={old.qty} label={t("amount")} suffix={t(unit)} value={f.qty} onChange={(v) => setF({ ...f, qty: v })} />
      <DateField label={t("cooked_on")} value={f.on} onChange={(on) => setF({ ...f, on })} />
      <p className="field-help">{t("whole_dish")}</p>
    </Dialog>
  );
}
