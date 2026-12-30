import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { signIn, signInAddress } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { digits } from "../lib/tools";
import { Button, OfflineBar, PasswordField, Problem, TextField, useJob } from "../ui/kit";
import { Icon, Logo } from "../ui/icons";
import { LanguageButton } from "./Contacts";

export function Gate({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="gate">
      <header className="land-top"><Link className="icon-btn" to="/" aria-label={t("back")}><Icon name="back" /></Link><Logo /><LanguageButton /></header>
      <main><OfflineBar /><div className="gate-box">{children}</div></main>
    </div>
  );
}

export function SignIn({ owner }: { owner?: boolean }) {
  const { t } = useI18n();
  const go = useNavigate();
  const [slug, setSlug] = useState(() => localStorage.getItem("company") ?? "");
  const [name, setName] = useState("");
  const [pass, setPass] = useState("");
  const job = useJob(async () => {
    if (owner) return signIn(name.trim(), pass, "err.owner_login");
    await signIn(signInAddress(digits(name), digits(slug)), pass, "err.login");
    localStorage.setItem("company", digits(slug).trim().toLowerCase());
  }, () => go(owner ? "/admin" : "/", { replace: true }));
  const plain = { autoCapitalize: "none", autoCorrect: "off", spellCheck: false, dir: "ltr" as const, required: true };
  return (
    <Gate>
      <h1>{t(owner ? "owner_title" : "signin")}</h1>
      <form onSubmit={(e) => { e.preventDefault(); void job.go(); }}>
        {!owner && <TextField label={t("company_id")} value={slug} onChange={setSlug} autoFocus={!slug} autoComplete="organization" {...plain} />}
        <TextField label={t(owner ? "email" : "username")} type={owner ? "email" : "text"} value={name} onChange={setName} autoFocus={owner || !!slug} autoComplete="username" {...plain} />
        <PasswordField label={t("password")} value={pass} onChange={setPass} autoComplete="current-password" required />
        {job.error && <Problem text={job.error} />}
        <Button type="submit" look="main" busy={job.busy}>{t("signin")}</Button>
      </form>
      {!owner && <><p className="soft">{t("signin_help")} {t("signin_renew")}</p><p className="gate-foot">{t("have_code")} <Link to="/start">{t("enter_code")}</Link></p></>}
    </Gate>
  );
}
