import { useState, type ReactNode } from "react";
import { call, type Me } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { digits } from "../lib/tools";
import { Button, Dialog, TextField, useJob, useToast } from "../ui/kit";
import { Logo, Pan } from "../ui/icons";
import { HelpChat } from "../kitchen/Help";
import { useSignOut } from "../App";
import { Contacts, LanguageButton } from "./Contacts";

function Frame({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const signOut = useSignOut();
  return <div className="gate"><header className="land-top"><Logo /><LanguageButton /><Button icon="signout" onClick={signOut}>{t("signout")}</Button></header><main className="gate-box">{children}</main></div>;
}
export function NoAccess() {
  const { t } = useI18n();
  return <Frame><h1>{t("no_access_title")}</h1><p>{t("no_access_text")}</p></Frame>;
}
/** An ended or locked subscription: nothing opens, nothing is lost, help still works. */
export function Paused({ me }: { me: Extract<Me, { kind: "member" }> }) {
  const { t } = useI18n();
  const expired = me.company.status === "expired";
  const [renewing, setRenewing] = useState(false);
  return (
    <Frame>
      <Pan level={0} tone="out" />
      <h1>{t(expired ? "expired_title" : "locked_title")}</h1>
      <p>{t(expired ? "expired_text" : "locked_text")}</p>
      {expired && me.member.role === "manager" && <Button look="main" icon="key" onClick={() => setRenewing(true)}>{t("renew_with_code")}</Button>}
      <Contacts config={me.config} whatsappText={`${me.company.name} (${me.company.slug})`} />
      <section className="panel"><HelpChat /></section>
      {renewing && <Renew onClose={() => setRenewing(false)} />}
    </Frame>
  );
}
export function Renew({ onClose }: { onClose: () => void }) {
  const i = useI18n();
  const { t } = i;
  const toast = useToast();
  const [code, setCode] = useState("");
  const job = useJob(async () => { const until = await call<string>("renew_with_code", { p_code: code }); toast(t("renewed", { date: i.dayOf(until) })); }, onClose);
  return (
    <Dialog title={t("renew_with_code")} onClose={onClose} onSubmit={job.go} error={job.error} actions={<><Button onClick={onClose}>{t("cancel")}</Button><Button type="submit" look="main" busy={job.busy}>{t("renew")}</Button></>}>
      <TextField label={t("code")} help={t("code_help")} value={code} dir="ltr" autoCapitalize="characters" spellCheck={false} maxLength={40} autoFocus onChange={(v) => setCode(digits(v).toUpperCase())} />
    </Dialog>
  );
}
