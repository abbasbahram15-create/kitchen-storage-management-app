import { useRef, useState } from "react";
import type { Item, Receipt, Unit } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { isoDay, newSend, parseAmount, parseNumber, tidy, useDraft } from "../lib/tools";
import { useList, useSend, useWorkspace } from "../lib/workspace";
import { AlreadySaved, Button, Choice, Combo, Confirm, DateField, Dialog, Empty, NumberField, RangePicker, Show, TextField, fold, isKey, now, useJob, useRange, useToast } from "../ui/kit";
import { Day, Days, Row } from "./shared";

export function Received() {
  const { t, qty, money, comma } = useI18n();
  const { perms, manager, company } = useWorkspace();
  const [range, setRange] = useRange("7");
  const [open, setOpen] = useState<Receipt | "new" | null>(null);
  const list = useList<Receipt[]>("list_receipts", { p_from: range.from, p_to: range.to });
  const add = perms.received >= 2 && <Button look="main" icon="plus" onClick={() => setOpen("new")}>{t("add_delivery")}</Button>;
  const cash = (n: number, unit = false) => money(n, company.currency, unit);
  return (
    <>
      <header className="page-head"><h1>{t("received")}</h1><RangePicker value={range} onChange={setRange} />{add}</header>
      <Show query={list}>
        {(rows) => rows.length === 0 ? <div className="panel"><Empty title={t("received_empty")} text={perms.received >= 2 ? t("received_empty_text") : undefined} /></div> :
          <Days key={range.from} rows={rows}>{(date, day) => (
            <Day key={date} date={date} side={perms.prices && cash(day.reduce((s, r) => s + (r.total ?? 0), 0))}>
              <ul className="rows">
                {day.map((r) => <Row key={r.id} onOpen={manager ? () => setOpen(r) : undefined} main={<bdi>{r.item}</bdi>} side={qty(r.qty, r.unit)}
                  note={<>{t("by", { name: r.by })}{r.note && <><br />{r.note}</>}</>}
                  sideNote={r.total !== undefined && <><bdi>{cash(r.total)}</bdi>{r.unit_cost !== undefined && <>{comma}<bdi>{cash(r.unit_cost, true)}{t(r.unit === "kg" ? "per_kg" : "per_piece")}</bdi></>}</>} />)}
              </ul>
            </Day>
          )}</Days>}
      </Show>
      {open && <ReceiptForm key={open === "new" ? "new" : open.id} old={open === "new" ? null : open} onClose={() => setOpen(null)} />}
    </>
  );
}

interface Form { item: string; unit: Unit; qty: string; price: string; total: string; typed: "price" | "total"; on: string; note: string; send: string }

function ReceiptForm({ old, onClose }: { old: Receipt | null; onClose: () => void }) {
  const i = useI18n();
  const { t, qty: amount } = i;
  const { company } = useWorkspace();
  const send = useSend();
  const toast = useToast();
  const items = useList<Item[]>("list_items").data ?? [];
  const [draft, changeDraft, clearDraft] = useDraft<Form>(`receipt-${company.id}`, () => ({ item: "", unit: "kg", qty: "", price: "", total: "", typed: "total", on: isoDay(), note: "", send: newSend() }));
  const { places } = i;
  // Prices are kept to the currency's own decimals, and small ones to four so they do not vanish.
  const decimals = places(company.currency), exact = decimals > 2;
  const asPrice = (n: number) => tidy(n, n >= 1 ? decimals : 4);
  const [edit, setEdit] = useState<Form>(() => ({ item: old?.item ?? "", unit: old?.unit ?? "kg", qty: tidy(old?.qty ?? 0), price: asPrice(old?.unit_cost ?? 0), total: tidy(old?.total ?? 0), typed: "total", on: old?.date ?? isoDay(), note: old?.note ?? "", send: "" }));
  const f = old ? edit : draft;
  const change = old ? (c: Partial<Form>) => setEdit((e) => ({ ...e, ...c })) : changeDraft;
  const [deleting, setDeleting] = useState(false);
  const again = useRef(false);
  const known = items.find((x) => fold(x.name) === fold(f.item));

  // Dinars of Kuwait, Jordan, Bahrain and Oman have three decimals, so 1,250 is unclear there.
  const cash = exact ? parseAmount : parseNumber;
  // Whichever price was typed last leads; the other follows the amount.
  const follow = (next: Form): Partial<Form> => {
    const q = parseAmount(next.qty), lead = cash(next[next.typed]);
    const other = next.typed === "price" ? "total" : "price";
    return { [other]: q && lead !== null ? (next.typed === "price" ? tidy(q * lead, decimals) : asPrice(lead / q)) : "" };
  };
  const set = (c: Partial<Form>) => change({ ...c, ...follow({ ...f, ...c }) });

  const job = useJob(async () => {
    const qty = parseAmount(f.qty), total = cash(f.total);
    const values = { p_qty: qty, p_total: total, p_on: f.on, p_note: f.note };
    if (old) await send("update_receipt", { p_id: old.id, p_item: known?.id ?? null, p_rev: old.rev, ...values });
    else await send("add_receipt", { p_item: f.item, p_unit: known?.unit ?? f.unit, p_send: f.send, ...values });
    toast(`${t("saved")}: ${i.fence(known?.name ?? f.item.trim())}${i.comma}${amount(qty ?? 0, known?.unit ?? f.unit)}`);
    if (!old) clearDraft();
  });
  const save = async () => { const stay = again.current; again.current = false; if (await job.go()) { if (stay) clearDraft({ on: f.on }); else onClose(); } };
  if (old && deleting) return <Confirm title={t("confirm_delete")} text={t("confirm_delete_text")} action={t("delete")} run={() => send("delete_receipt", { p_id: old.id })} onClose={onClose} onBack={() => setDeleting(false)} />;
  if (isKey(job.raw, "err.sent_before")) return <AlreadySaved onBack={job.reset} same={() => { clearDraft(); onClose(); }} another={() => { now(() => change({ send: newSend() })); void save(); }} />;
  const unit = known?.unit ?? f.unit;
  return (
    <Dialog title={t(old ? "edit_delivery" : "add_delivery")} onClose={onClose} onSubmit={save} error={job.error}
      actions={<>{old ? <Button className="start" look="quiet" icon="trash" onClick={() => setDeleting(true)}>{t("delete")}</Button> : <Button type="submit" disabled={job.busy} onClick={() => { again.current = true; }}>{t("save_another")}</Button>}<Button type="submit" look="main" busy={job.busy} onClick={() => { again.current = false; }}>{t("save")}</Button></>}>
      <Combo label={t("item")} value={f.item} placeholder={t("item_hint")} options={items} onText={(item) => change({ item })} onPick={(o) => change({ item: o.name, unit: o.unit })}
        detail={(o) => o.left !== undefined ? t("left_n", { n: amount(o.left, o.unit) }) : t(o.unit === "kg" ? "unit_kg" : "unit_piece")} free={!old} other={old ? undefined : (name) => t("new_item", { name })} empty={old ? t("nothing_found") : undefined} />
      <Choice label={t("measured_in")} value={unit} disabled={!!known || !!old} onChange={(u) => change({ unit: u })} options={[{ value: "kg", label: t("unit_kg") }, { value: "piece", label: t("unit_piece") }]} />
      <NumberField exact label={t("amount")} suffix={t(unit)} value={f.qty} onChange={(qty) => set({ qty })} />
      <div className="pair">
        <NumberField exact={exact} label={t(unit === "kg" ? "price_per_kg" : "price_per_piece")} suffix={company.currency} value={f.price} onChange={(price) => set({ price, typed: "price" })} />
        <NumberField exact={exact} label={t("total_cost")} suffix={company.currency} value={f.total} onChange={(total) => set({ total, typed: "total" })} />
      </div>
      <p className="field-help">{t("price_hint")}</p>
      <DateField label={t("received_on")} value={f.on} onChange={(on) => change({ on })} />
      <TextField label={t("note")} value={f.note} maxLength={200} onChange={(note) => change({ note })} />
    </Dialog>
  );
}
