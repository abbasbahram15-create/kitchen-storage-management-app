import { useState } from "react";
import { Link } from "react-router";
import { call, type OwnerCompany } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { daysUntil, newSend, parseWhole } from "../lib/tools";
import { Button, Choice, Confirm, Dialog, Empty, Field, NumberField, Problem, Show, fold, isKey, useJob, useToast } from "../ui/kit";
import { useCompanies } from "./Owner";

const PLANS = [{ value: 30, w: "plan_month" }, { value: 365, w: "plan_year" }, { value: 0, w: "plan_custom" }] as const;
/** A month, a year, or any number of days. */
export function Length({ days, onChange }: { days: string; onChange: (d: string) => void }) {
  const { t } = useI18n();
  const [custom, setCustom] = useState(false);
  const plan = custom ? 0 : days === "365" ? 365 : 30;
  return (
    <>
      <Choice label={t("lasts")} value={plan} options={PLANS.map((p) => ({ value: p.value, label: t(p.w) }))} onChange={(v) => { setCustom(v === 0); onChange(v ? String(v) : ""); }} />
      {custom && <NumberField kind="whole" label={t("number_days")} value={days} onChange={onChange} />}
    </>
  );
}

export function Companies() {
  const { t, ends, when, number, comma } = useI18n();
  const list = useCompanies();
  const [find, setFind] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <header className="page-head"><h1>{t("companies")}</h1></header>
      <Show query={list}>
        {(all) => {
          if (!all.length) return <div className="panel"><Empty title={t("companies_empty")} text={t("companies_empty_text")} /></div>;
          const rows = all.filter((c) => fold(`${c.name} ${c.slug} ${c.manager} ${c.note}`).includes(fold(find)));
          const chosen = all.find((c) => c.id === open);
          return (
            <>
              <input type="search" aria-label={t("search_companies")} placeholder={t("search_companies")} value={find} onChange={(e) => setFind(e.target.value)} />
              <div className="panel">
                <ul className="rows">
                  {rows.map((c) => {
                    const left = daysUntil(c.expires_at), soon = c.status === "active" && left <= 7;
                    return (
                      <li key={c.id} className="customer">
                        <div>
                          <h3><bdi>{c.name}</bdi><span className={`tag tag-${c.status === "active" ? (soon ? "low" : "ok") : "out"}`}>{t(`st_${c.status}`)}</span></h3>
                          <p>{ends(c.expires_at)}</p>
                          <p><span className="code" style={{ fontSize: "inherit", fontWeight: 400 }}>{c.slug}</span>{comma}<bdi>{c.manager}</bdi>{comma}{t("users_n", { n: number(c.users) })}{c.last_seen_at && <>{comma}{t("last_seen", { when: when(c.last_seen_at) })}</>}</p>
                          {c.note && <p>{c.note}</p>}
                        </div>
                        <div className="actions"><Button onClick={() => setOpen(c.id)}>{t("manage")}</Button><Link className="btn btn-main" to={`/admin/company/${c.id}`}>{t("open_company")}</Link></div>
                      </li>
                    );
                  })}
                </ul>
                {!rows.length && <Empty title={t("nothing_found")} />}
              </div>
              {chosen && <Manage company={chosen} onClose={() => setOpen(null)} />}
            </>
          );
        }}
      </Show>
    </>
  );
}

function Manage({ company: c, onClose }: { company: OwnerCompany; onClose: () => void }) {
  const { t, days: dayWord, ends } = useI18n();
  const toast = useToast();
  const [days, setDays] = useState("30");
  const [note, setNote] = useState(c.note);
  const [locking, setLocking] = useState(false);
  const [send, setSend] = useState(newSend);
  const update = (p_add_days: number, p_locked: boolean | null, p_note: string | null) => call("admin_update_company", { p_company: c.id, p_add_days, p_locked, p_note, ...(p_add_days && { p_send: send }) });
  /** Adds or takes days once, even when the reply is lost and the button is pressed again. */
  const shift = async (by: number) => {
    try { await update(by, null, null); } catch (e) { if (isKey(e, "err.sent_before")) setSend(newSend()); throw e; }
    setSend(newSend());
  };
  const n = parseWhole(days) ?? 0;
  const add = useJob(async () => { await shift(n || 99999); toast(t("time_added")); });
  const take = useJob(async () => { await shift(-n || -99999); toast(t("time_taken")); });
  const keep = useJob(async () => { await update(0, null, note); toast(t("saved")); });
  const unlock = useJob(async () => { await update(0, false, null); toast(t("saved")); });
  if (locking) return <Confirm title={t("lock_title", { name: c.name })} text={t("lock_text")} action={t("lock")} run={() => update(0, true, null)} onClose={() => setLocking(false)} />;
  return (
    <Dialog title={c.name} onClose={onClose}>
      <p>{ends(c.expires_at)}</p>
      <form className="lines" onSubmit={(e) => { e.preventDefault(); void add.go(); }}>
        <h3>{t("add_time")}</h3><Length days={days} onChange={setDays} />
        {(add.error || take.error) && <Problem text={(add.error || take.error)!} />}
        <Button type="submit" look="main" busy={add.busy}>{n > 0 ? t("add_days", { days: dayWord(n, true) }) : t("add_time")}</Button>
        {n > 0 && <Button look="quiet" busy={take.busy} onClick={take.go}>{t("take_days", { days: dayWord(n, true) })}</Button>}
      </form>
      <form className="lines" onSubmit={(e) => { e.preventDefault(); void keep.go(); }}>
        <Field label={t("private_note")}>{(id) => <textarea id={id} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />}</Field>
        {keep.error && <Problem text={keep.error} />}
        <Button type="submit" busy={keep.busy} disabled={note === c.note}>{t("save")}</Button>
      </form>
      {c.locked ? <Button icon="lock" busy={unlock.busy} onClick={unlock.go}>{t("unlock")}</Button> : <Button icon="lock" onClick={() => setLocking(true)}>{t("lock")}</Button>}
      {unlock.error && <Problem text={unlock.error} />}
    </Dialog>
  );
}
