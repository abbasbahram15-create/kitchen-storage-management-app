import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AppError, call, supabase, type Config } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { digits, parseCash, tidy } from "../lib/tools";
import { ChangePassword, LanguageChoice } from "../kitchen/Settings";
import { Button, Dialog, Field, MoneyField, Problem, TextField, useJob, useToast } from "../ui/kit";

export function OwnerSettings({ config }: { config: Config }) {
  const { t } = useI18n();
  const toast = useToast();
  const [f, setF] = useState({ whatsapp: config.whatsapp, phone: config.phone, email: config.email, notice: config.notice, price_month: String(config.price_month), price_year: String(config.price_year) });
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const [open, setOpen] = useState<"password" | "authenticator" | null>(null);
  const job = useJob(async () => {
    const month = parseCash(f.price_month), year = parseCash(f.price_year);
    if (month === null || year === null) throw new AppError("err.price");
    await call("admin_save_config", { p: { ...f, price_month: tidy(month, 2), price_year: tidy(year, 2) } });
    toast(t("saved"));
  });
  const factors = useQuery({ queryKey: ["factors"], queryFn: async () => (await supabase.auth.mfa.listFactors()).data?.totp.length ?? 0 });
  return (
    <>
      <header className="page-head"><h1>{t("settings")}</h1></header>
      <div className="section-stack">
        <section className="panel section">
          <h2>{t("authenticator")}</h2>
          {factors.data ? <p className="good">{t("auth_on")}</p> : <><p>{t("auth_off")}</p><Button look="main" icon="lock" disabled={factors.data === undefined} onClick={() => setOpen("authenticator")}>{t("auth_setup")}</Button></>}
          <Button icon="key" onClick={() => setOpen("password")}>{t("change_password")}</Button>
        </section>
        <form className="panel section" onSubmit={(e) => { e.preventDefault(); void job.go(); }}>
          <h2>{t("contact_details")}</h2><p className="soft">{t("contact_details_text")}</p>
          <TextField label={t("whatsapp")} help={t("whatsapp_help")} inputMode="tel" dir="ltr" value={f.whatsapp} onChange={(v) => set("whatsapp")(digits(v).replace(/\D/g, "").slice(0, 15))} />
          <TextField label={t("phone")} inputMode="tel" dir="ltr" value={f.phone} onChange={(v) => set("phone")(digits(v))} maxLength={25} />
          <TextField label={t("email")} type="email" dir="ltr" value={f.email} onChange={set("email")} maxLength={120} />
          <div className="pair"><MoneyField decimals={2} label={t("monthly_price")} value={f.price_month} onChange={set("price_month")} /><MoneyField decimals={2} label={t("yearly_price")} value={f.price_year} onChange={set("price_year")} /></div>
          <Field label={t("notice")} help={t("notice_help")}>{(id) => <textarea id={id} value={f.notice} maxLength={300} onChange={(e) => set("notice")(e.target.value)} />}</Field>
          {job.error && <Problem text={job.error} />}
          <Button type="submit" look="main" busy={job.busy}>{t("save")}</Button>
        </form>
        <section className="panel section"><LanguageChoice /></section>
      </div>
      {open === "password" && <ChangePassword onClose={() => setOpen(null)} />}
      {open === "authenticator" && <SetUp onClose={() => setOpen(null)} />}
    </>
  );
}

function SetUp({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [code, setCode] = useState("");
  // Starting twice is refused while a half-finished one exists, so that is cleared first.
  const enrol = useQuery({
    queryKey: ["enrol"], gcTime: 0, staleTime: Infinity, refetchInterval: false, refetchOnWindowFocus: false, retry: false,
    queryFn: async () => {
      const all = (await supabase.auth.mfa.listFactors()).data?.all ?? [];
      for (const f of all.filter((x) => x.status === "unverified")) await supabase.auth.mfa.unenroll({ factorId: f.id });
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "AxialKitchen", issuer: "AxialKitchen" });
      if (error) throw new AppError("err.unknown");
      return data;
    },
  });
  const job = useJob(async () => {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enrol.data!.id, code: digits(code).replace(/\D/g, "") });
    if (error) throw new AppError("err.auth_code");
  }, onClose);
  return (
    <Dialog title={t("auth_setup")} onClose={onClose} onSubmit={job.go} error={job.error} actions={<Button type="submit" look="main" busy={job.busy} disabled={!enrol.data}>{t("verify")}</Button>}>
      <p>{t("auth_scan")}</p>
      {enrol.data && <><img src={enrol.data.totp.qr_code} alt="" width={200} height={200} style={{ justifySelf: "center", background: "#fff" }} /><p>{t("auth_key")}: <span className="code" style={{ overflowWrap: "anywhere" }}>{enrol.data.totp.secret}</span></p></>}
      {enrol.error && <Problem text={t("err.unknown")} />}
      <TextField label={t("auth_code")} value={code} onChange={setCode} inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={7} />
    </Dialog>
  );
}
