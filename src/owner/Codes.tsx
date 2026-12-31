import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AppError, call, type LicenceCode } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { addDays, copyText, isoDay, parseNumber } from "../lib/tools";
import { Button, Choice, Confirm, DateField, Dialog, Empty, IconButton, NumberField, Show, TextField, useJob, useToast } from "../ui/kit";
import { Length } from "./Companies";

export function Codes() {
  const { t, days, dayOf } = useI18n();
  const toast = useToast();
  const list = useQuery({ queryKey: ["admin_codes"], queryFn: () => call<LicenceCode[]>("admin_codes") });
  const [making, setMaking] = useState(false);
  const [cancel, setCancel] = useState<LicenceCode | null>(null);
  const [only, setOnly] = useState<"all" | LicenceCode["status"]>("all");
  return (
    <>
      <header className="page-head"><h1>{t("codes")}</h1><Button look="main" icon="plus" onClick={() => setMaking(true)}>{t("make_codes")}</Button></header>
      <Show query={list}>
        {(all) => !all.length ? <div className="panel"><Empty title={t("codes_empty")} text={t("codes_empty_text")} /></div> : (
          <>
            <div className="filters"><Choice label={t("codes")} value={only} onChange={setOnly} options={(["all", "ready", "used", "expired"] as const).map((v) => ({ value: v, label: t(v === "all" ? "all" : `st_${v}`) }))} /></div>
            <div className="panel">
              <ul className="rows">
                {all.filter((k) => only === "all" || k.status === only).map((k) => (
                  <li key={k.id} className="customer">
                    <div>
                      <h3><span className="code">{k.code}</span><span className={`tag${k.status === "ready" ? " tag-ok" : k.status === "used" ? "" : " tag-out"}`}>{t(`st_${k.status}`)}</span></h3>
                      <p>{days(k.days)}. {k.status === "used" ? t("used_by", { name: k.company ?? "", date: dayOf(k.redeemed_at!) }) : t("use_by", { date: dayOf(k.redeem_by) })}</p>
                      {k.note && <p>{k.note}</p>}
                    </div>
                    {k.status === "ready" && <div className="actions"><IconButton icon="copy" label={t("copy")} onClick={() => { void copyText(k.code); toast(t("copied")); }} /><IconButton icon="trash" label={t("cancel_it")} onClick={() => setCancel(k)} /></div>}
                  </li>
                ))}
              </ul>
              {!all.some((k) => only === "all" || k.status === only) && <Empty title={t("nothing_found")} />}
            </div>
          </>
        )}
      </Show>
      {making && <MakeCodes onClose={() => setMaking(false)} />}
      {cancel && <Confirm title={t("cancel_code")} text={`${cancel.code}. ${t("cancel_code_text")}`} action={t("cancel_it")} keep={t("keep_it")} run={() => call("admin_cancel_code", { p_id: cancel.id })} onClose={() => setCancel(null)} />}
    </>
  );
}

function MakeCodes({ onClose }: { onClose: () => void }) {
  const { t, days: dayWord, dayOf } = useI18n();
  const toast = useToast();
  const [days, setDays] = useState("30");
  const [until, setUntil] = useState(() => addDays(isoDay(), 7));
  const [count, setCount] = useState("1");
  const [note, setNote] = useState("");
  const [made, setMade] = useState<LicenceCode[] | null>(null);
  const job = useJob(async () => {
    const p_days = parseNumber(days), p_count = parseNumber(count);
    if (!p_days || !Number.isInteger(p_days)) throw new AppError("err.days");
    if (!p_count || !Number.isInteger(p_count)) throw new AppError("err.count");
    if (!until) throw new AppError("err.redeem_by");
    // The end of the chosen day where the owner is.
    setMade(await call<LicenceCode[]>("admin_create_codes", { p_count, p_days, p_redeem_by: new Date(`${until}T23:59:59`).toISOString(), p_note: note }));
  });
  if (made)
    return (
      <Dialog title={t("codes_ready")} onClose={onClose} actions={<><Button onClick={onClose}>{t("close")}</Button><Button look="main" icon="copy" onClick={() => { void copyText(made.map((k) => k.code).join("\n")); toast(t("copied")); }}>{t(made.length > 1 ? "copy_all" : "copy")}</Button></>}>
        <p>{dayWord(made[0].days)}. {t("use_by", { date: dayOf(made[0].redeem_by) })}</p>
        <div className="secret">{made.map((k) => <span className="code" key={k.id}>{k.code}</span>)}</div>
      </Dialog>
    );
  return (
    <Dialog title={t("make_codes")} onClose={onClose} onSubmit={job.go} error={job.error} actions={<Button type="submit" look="main" busy={job.busy}>{t("make_codes")}</Button>}>
      <Length days={days} onChange={setDays} />
      <DateField future label={t("use_before")} value={until} onChange={setUntil} />
      <NumberField whole label={t("how_many")} value={count} onChange={setCount} />
      <TextField label={t("code_note")} value={note} maxLength={200} onChange={setNote} />
    </Dialog>
  );
}
