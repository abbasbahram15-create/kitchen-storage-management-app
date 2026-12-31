import { useState } from "react";
import { people, type Headcount, type Meal } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { isoDay, newSend, parseWhole, useDraft } from "../lib/tools";
import { useList, useSend, useWorkspace } from "../lib/workspace";
import { AlreadySaved, Button, Combo, Confirm, DateField, Dialog, Empty, IconButton, MealChoice, NumberField, RangePicker, Show, isKey, likelyMeal, now, useJob, useRange, useToast } from "../ui/kit";
import { Day, Days, Row } from "./shared";

export function Customers() {
  const { t, number, comma } = useI18n();
  const { perms, manager } = useWorkspace();
  const [range, setRange] = useRange("7");
  const [open, setOpen] = useState<Headcount | "new" | null>(null);
  const list = useList<Headcount[]>("list_headcounts", { p_from: range.from, p_to: range.to });
  return (
    <>
      <header className="page-head"><h1>{t("customers")}</h1><RangePicker value={range} onChange={setRange} />{perms.customers >= 2 && <Button look="main" icon="plus" onClick={() => setOpen("new")}>{t("add_people")}</Button>}</header>
      <Show query={list}>
        {(rows) => rows.length === 0 ? <div className="panel"><Empty title={t("people_empty")} text={perms.customers >= 2 ? t("people_empty_text") : undefined} /></div> :
          <Days key={range.from} rows={rows}>{(date, day) => (
            <Day key={date} date={date} side={t("people_total", { n: number(day.reduce((s, h) => s + people(h), 0)) })}>
              <ul className="rows">
                {day.map((h) => <Row key={h.id} onOpen={manager ? () => setOpen(h) : undefined} main={t(h.meal)} side={number(people(h))}
                  note={<>{t("customers_n")} {number(h.customers)}{comma}{t("employees")} {number(h.employees)}{h.contractors.map((c) => <span key={c.name}>{comma}<bdi>{c.name}</bdi> {number(c.workers)}</span>)}</>} sideNote={t("by", { name: h.by })} />)}
              </ul>
            </Day>
          )}</Days>}
      </Show>
      {open && <PeopleForm key={open === "new" ? "new" : open.id} old={open === "new" ? null : open} onClose={() => setOpen(null)} />}
    </>
  );
}

interface Line { key: number; name: string; workers: string }
interface Form { on: string; meal: Meal; customers: string; employees: string; lines: Line[]; send: string }
/** Empty counts as nobody; anything that is not a whole number is left for the server to refuse. */
const count = (s: string) => (s.trim() === "" ? 0 : parseWhole(s) ?? -1);

function PeopleForm({ old, onClose }: { old: Headcount | null; onClose: () => void }) {
  const { t, number } = useI18n();
  const { company } = useWorkspace();
  const send = useSend();
  const toast = useToast();
  const names = (useList<string[]>("list_contractors").data ?? []).map((name) => ({ name }));
  const [draft, changeDraft, clear] = useDraft<Form>(`people-${company.id}`, () => ({ on: isoDay(), meal: likelyMeal(), customers: "", employees: "", lines: [], send: newSend() }));
  const [edit, setEdit] = useState<Form>(() => ({ on: old?.date ?? isoDay(), meal: old?.meal ?? "lunch", customers: String(old?.customers ?? ""), employees: String(old?.employees ?? ""), lines: (old?.contractors ?? []).map((c, key) => ({ key, name: c.name, workers: String(c.workers) })), send: "" }));
  const f = old ? edit : draft;
  const change = old ? (c: Partial<Form>) => setEdit((e) => ({ ...e, ...c })) : changeDraft;
  const setLine = (key: number, c: Partial<Line>) => change({ lines: f.lines.map((l) => (l.key === key ? { ...l, ...c } : l)) });
  const [deleting, setDeleting] = useState(false);
  const lines = f.lines.filter((l) => l.name.trim() || l.workers.trim());
  const total = [f.customers, f.employees, ...lines.map((l) => l.workers)].reduce((s, v) => s + Math.max(0, count(v)), 0);
  const job = useJob(async () => {
    await send(old ? "update_headcount" : "add_headcount", { ...(old ? { p_id: old.id, p_rev: old.rev } : { p_send: f.send }), p_on: f.on, p_meal: f.meal, p_customers: count(f.customers), p_employees: count(f.employees), p_contractors: lines.map((l) => ({ name: l.name, workers: count(l.workers) })) });
    toast(t("saved"));
    if (!old) clear();
  }, onClose);
  if (old && deleting) return <Confirm title={t("confirm_delete")} text={t("confirm_delete_text")} action={t("delete")} run={() => send("delete_headcount", { p_id: old.id })} onClose={onClose} onBack={() => setDeleting(false)} />;
  if (isKey(job.raw, "err.sent_before")) return <AlreadySaved onBack={job.reset} same={() => { clear(); onClose(); }} another={() => { now(() => change({ send: newSend() })); void job.go(); }} />;
  return (
    <Dialog wide title={t(old ? "edit_people" : "add_people")} onClose={onClose} onSubmit={job.go} error={job.error} actions={<>{old && <Button className="start" look="quiet" icon="trash" onClick={() => setDeleting(true)}>{t("delete")}</Button>}<Button type="submit" look="main" busy={job.busy}>{t("save")}</Button></>}>
      <MealChoice value={f.meal} onChange={(meal) => change({ meal })} />
      <DateField label={t("date")} value={f.on} onChange={(on) => change({ on })} />
      <div className="pair">
        <NumberField kind="whole" label={t("customers_n")} value={f.customers} onChange={(customers) => change({ customers })} />
        <NumberField kind="whole" label={t("employees")} value={f.employees} onChange={(employees) => change({ employees })} />
      </div>
      <div className="lines">
        <h3>{t("contractors")}</h3>
        {f.lines.map((l) => (
          <div className="line" key={l.key}>
            <Combo free respell={!!old} label={t("contractor_name")} value={l.name} options={names} onText={(name) => setLine(l.key, { name })} onPick={(o) => setLine(l.key, { name: o.name })} />
            <NumberField kind="whole" label={t("workers")} value={l.workers} onChange={(workers) => setLine(l.key, { workers })} />
            <IconButton icon="trash" label={t("remove")} onClick={() => change({ lines: f.lines.filter((x) => x !== l) })} />
          </div>
        ))}
        <Button icon="plus" onClick={() => change({ lines: [...f.lines, { key: Math.max(-1, ...f.lines.map((l) => l.key)) + 1, name: "", workers: "" }] })}>{t("add_contractor")}</Button>
      </div>
      <p className="sum"><span>{t("total")}</span><span className="num">{number(total)}</span></p>
    </Dialog>
  );
}
