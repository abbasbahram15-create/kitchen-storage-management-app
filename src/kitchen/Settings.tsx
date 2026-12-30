import { useState } from "react";
import { AppError, BUILD, checkPassword, supabase } from "../lib/api";
import { CURRENCIES } from "../lib/currencies";
import { useI18n } from "../lib/i18n";
import { useInstall } from "../lib/install";
import { daysUntil } from "../lib/tools";
import { useSend, useWorkspace } from "../lib/workspace";
import { Button, Choice, Dialog, PasswordField, Problem, SelectField, TextField, useJob, useToast } from "../ui/kit";
import { Renew } from "../pages/Paused";

export function LanguageChoice() {
  const { t, lang, setLang } = useI18n();
  return <Choice label={t("language")} value={lang} onChange={setLang} options={[{ value: "en", label: "English" }, { value: "ar", label: "العربية" }]} />;
}
export function Settings() {
  const { t, lang, days, dayOf, number } = useI18n();
  const { company, manager, support } = useWorkspace();
  const send = useSend();
  const toast = useToast();
  const install = useInstall();
  const [name, setName] = useState(company.name);
  const [currency, setCurrency] = useState(company.currency);
  const [open, setOpen] = useState<"password" | "renew" | null>(null);
  const job = useJob(async () => { await send("update_company", { p_name: name, p_currency: currency }); toast(t("saved")); });
  return (
    <>
      <header className="page-head"><h1>{t("settings")}</h1></header>
      <div className="section-stack">
        <section className="panel section"><LanguageChoice />{install && <Button icon="download" onClick={install}>{t("install_app")}</Button>}{!support && <Button icon="key" onClick={() => setOpen("password")}>{t("change_password")}</Button>}</section>
        {manager && <>
          <section className="panel section"><h2>{t("subscription")}</h2><p>{t("ends_on", { date: dayOf(company.expires_at), days: days(daysUntil(company.expires_at)) })}</p>{!support && <Button icon="codes" onClick={() => setOpen("renew")}>{t("renew_with_code")}</Button>}</section>
          <form className="panel section" onSubmit={(e) => { e.preventDefault(); void job.go(); }}>
            <h2>{t("company")}</h2>
            <dl className="facts"><dt>{t("company_id")}</dt><dd className="code">{company.slug}</dd></dl>
            <TextField label={t("company_name")} value={name} maxLength={80} onChange={setName} />
            <SelectField label={t("currency")} help={t("currency_note")} value={currency} onChange={setCurrency}>{CURRENCIES.map((c) => <option key={c} value={c}>{new Intl.DisplayNames(lang, { type: "currency" }).of(c)} ({c})</option>)}</SelectField>
            {job.error && <Problem text={job.error} />}
            <Button type="submit" look="main" busy={job.busy} disabled={name === company.name && currency === company.currency}>{t("save")}</Button>
          </form>
        </>}
        <p className="soft">{t("version", { n: number(BUILD).replace(/\D/g, "") })}</p>
      </div>
      {open === "password" && <ChangePassword onClose={() => setOpen(null)} />}
      {open === "renew" && <Renew onClose={() => setOpen(null)} />}
    </>
  );
}
export function ChangePassword({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [old, setOld] = useState("");
  const [pass, setPass] = useState("");
  const job = useJob(async () => {
    if (pass.length < 8 || new TextEncoder().encode(pass).length > 72) throw new AppError("err.password");
    const email = (await supabase.auth.getUser()).data.user?.email;
    if (!email) throw new AppError("err.network");
    await checkPassword(email, old); // proves it is them, not someone holding their phone
    const { error } = await supabase.auth.updateUser({ password: pass });
    if (error) throw new AppError(error.code === "same_password" ? "err.same_password" : error.code === "weak_password" ? "err.password" : "err.unknown");
    await supabase.auth.signOut({ scope: "others" });
    toast(t("password_set"));
  }, onClose);
  return (
    <Dialog title={t("change_password")} onClose={onClose} onSubmit={job.go} actions={<Button type="submit" look="main" busy={job.busy}>{t("save")}</Button>}>
      <PasswordField label={t("current_password")} value={old} onChange={setOld} autoComplete="current-password" />
      <PasswordField label={t("new_password")} help={t("password_help")} value={pass} onChange={setPass} autoComplete="new-password" />
      {job.error && <Problem text={job.error} />}
    </Dialog>
  );
}
