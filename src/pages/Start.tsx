import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { account, signIn, signInAddress } from "../lib/api";
import { CURRENCIES } from "../lib/currencies";
import { useI18n } from "../lib/i18n";
import { digits } from "../lib/tools";
import { Button, PasswordField, Problem, SelectField, TextField, isKey, useJob } from "../ui/kit";
import { Gate } from "./SignIn";

/** Latin letters of the company's name as a first guess for its ID. */
const idFrom = (name: string) => name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24).replace(/-+$/, "");

export function Start() {
  const { t, days, lang } = useI18n();
  const go = useNavigate();
  const [code, setCode] = useState("");
  const [good, setGood] = useState(0);
  const [f, setF] = useState({ company: "", slug: "", touched: false, currency: "IQD", full_name: "", username: "", password: "" });
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const check = useJob(async () => setGood((await account<{ days: number }>({ action: "check_code", code })).days));
  const open = useJob(async () => {
    const { touched: _, ...body } = f;
    const enter = () => signIn(signInAddress(f.username, f.slug), f.password, "err.login");
    let open = false;
    try { await account({ action: "redeem", code, ...body }); } catch (e) {
      // The first try may have opened the company although its reply was lost. Then these details let them in.
      if (!isKey(e, "err.code_used")) throw e;
      await enter().catch(() => { throw e; });
      open = true;
    }
    localStorage.setItem("company", f.slug.trim().toLowerCase());
    if (!open) await enter();
  }, () => go("/", { replace: true }));
  const said = (job: { error: string; raw: unknown }) => (isKey(job.raw, "err.code_used") ? `${job.error} ${t("code_yours")}` : job.error);
  const plain = { autoCapitalize: "none", autoCorrect: "off", spellCheck: false, dir: "ltr" as const, required: true };

  if (!good)
    return (
      <Gate>
        <h1>{t("enter_code")}</h1>
        <form onSubmit={(e) => { e.preventDefault(); void check.go(); }}>
          <TextField label={t("code")} help={t("code_help")} value={code} onChange={(v) => setCode(digits(v).toUpperCase())} autoFocus maxLength={40} {...plain} autoCapitalize="characters" />
          {check.error && <Problem text={said(check)} />}
          <Button type="submit" look="main" busy={check.busy}>{t("code_check")}</Button>
        </form>
        <p className="gate-foot"><span>{t("start_renew")}</span> <Link to="/signin">{t("signin")}</Link></p>
      </Gate>
    );
  return (
    <Gate>
      <h1>{t("new_company")}</h1>
      <p className="good">{t("code_good", { days: days(good) })}</p>
      <p className="gate-foot"><span>{t("start_renew")}</span> <Link to="/signin">{t("signin")}</Link></p>
      <form onSubmit={(e) => { e.preventDefault(); void open.go(); }}>
        <TextField label={t("company_name")} value={f.company} maxLength={80} required autoFocus onChange={(v) => setF((o) => ({ ...o, company: v, slug: o.touched ? o.slug : idFrom(v) }))} />
        <TextField label={t("company_id")} help={t("company_id_help")} value={f.slug} maxLength={30} {...plain} onChange={(v) => setF((o) => ({ ...o, slug: digits(v).toLowerCase(), touched: true }))} />
        <SelectField label={t("currency")} value={f.currency} onChange={set("currency")}>{CURRENCIES.map((c) => <option key={c} value={c}>{new Intl.DisplayNames(lang, { type: "currency" }).of(c)} ({c})</option>)}</SelectField>
        <TextField label={t("your_name")} help={t("manager_note")} value={f.full_name} maxLength={60} required autoComplete="name" onChange={set("full_name")} />
        <TextField label={t("username")} help={t("username_help")} value={f.username} maxLength={30} autoComplete="username" {...plain} onChange={(v) => set("username")(digits(v).toLowerCase())} />
        <PasswordField label={t("password")} help={t("password_help")} value={f.password} onChange={set("password")} autoComplete="new-password" required />
        {open.error && <Problem text={said(open)} />}
        <Button type="submit" look="main" busy={open.busy}>{t("open_account")}</Button>
      </form>
    </Gate>
  );
}
