import { useRef, useState } from "react";
import { account, checkPassword, signInAddress, type Member, type Perms, type Role } from "../lib/api";
import { useSite } from "../lib/config";
import { useI18n } from "../lib/i18n";
import { copyText, digits, makePassword } from "../lib/tools";
import type { Word } from "../lib/words";
import { useList, useSend, useWorkspace } from "../lib/workspace";
import { Button, Choice, Confirm, Dialog, PasswordField, Show, TextField, fold, isKey, useJob, useToast } from "../ui/kit";
import { Row } from "./shared";

const roleWord = (r: Role): Word => `role_${r}`;

export function Users() {
  const { t, number, when } = useI18n();
  const { myId, support } = useWorkspace();
  const list = useList<Member[]>("list_members");
  const [open, setOpen] = useState<Member | "new" | null>(null);
  return (
    <Show query={list}>
      {(all) => {
        const active = all.filter((m) => m.active), gone = all.filter((m) => !m.active);
        const taken = active.filter((m) => m.role !== "manager").length;
        const row = (m: Member) => <Row key={m.id} onOpen={m.role !== "manager" || support ? () => setOpen(m) : undefined} main={<><bdi>{m.full_name}</bdi>{m.id === myId && <span className="soft"> ({t("you")})</span>}</>} side={t(roleWord(m.role))} note={<bdi dir="ltr">{m.username}</bdi>} sideNote={m.last_seen_at ? t("last_seen", { when: when(m.last_seen_at) }) : t("never_seen")} />;
        return (
          <>
            <header className="page-head"><h1>{t("users")}</h1><span className="soft">{t("seats", { n: number(taken) })}</span><Button look="main" icon="plus" disabled={taken >= 10} onClick={() => setOpen("new")}>{t("add_user")}</Button></header>
            <div className="panel"><ul className="rows">{active.map(row)}</ul></div>
            {gone.length > 0 && <section className="day"><header><h2>{t("removed")}</h2></header><div className="panel"><ul className="rows">{gone.map(row)}</ul></div></section>}
            {open === "new" && <AddUser onClose={() => setOpen(null)} />}
            {open && open !== "new" && <EditUser user={open} onClose={() => setOpen(null)} />}
          </>
        );
      }}
    </Show>
  );
}

const NONE: Perms = { received: 0, used: 0, available: 1, customers: 0, reports: 0, prices: false };

function RoleFields({ role, setRole, perms, setPerms }: { role: Role; setRole: (r: Role) => void; perms: Perms; setPerms: (p: Perms) => void }) {
  const { t } = useI18n();
  const forced = perms.reports > 0 || perms.received === 2;
  const level = (max: 1 | 2) => [{ value: 0, label: t("perm_none") }, { value: 1, label: t("perm_view") }, ...(max === 2 ? [{ value: 2, label: t("perm_add") }] : [])];
  return (
    <>
      <fieldset className="pick"><legend className="field"><b style={{ fontWeight: 500 }}>{t("role")}</b></legend>
        {(["chef", "storage", "custom"] as const).map((r) => <label key={r}><input type="radio" name="role" checked={role === r} onChange={() => setRole(r)} /><span>{t(roleWord(r))}</span><small>{t(`role_${r}_text`)}</small></label>)}
      </fieldset>
      {role === "custom" && <>
        {(["received", "used", "customers"] as const).map((k) => <Choice key={k} label={t(k)} value={perms[k]} onChange={(v) => setPerms({ ...perms, [k]: v })} options={level(2)} />)}
        {(["available", "overview"] as const).map((k) => { const p = k === "overview" ? "reports" : k; return <Choice key={k} label={t(k)} value={perms[p]} onChange={(v) => setPerms({ ...perms, [p]: v })} options={level(1)} />; })}
        <div><label className="check"><input type="checkbox" checked={forced || perms.prices} disabled={forced} onChange={(e) => setPerms({ ...perms, prices: e.target.checked })} /><span>{t("perm_prices")}</span></label>{forced && <p className="field-help">{t("prices_forced")}</p>}</div>
      </>}
    </>
  );
}

function AddUser({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { company } = useWorkspace();
  const toast = useToast();
  const [f, setF] = useState({ full_name: "", username: "", password: makePassword() });
  const [role, setRole] = useState<Role>("chef");
  const [perms, setPerms] = useState(NONE);
  const [done, setDone] = useState(false);
  const send = useSend(), site = useSite();
  const tried = useRef("");
  const job = useJob(async () => {
    const body = { action: "add_member", company: company.id, ...f, role, perms }, same = JSON.stringify(body);
    try { await account(body); } catch (e) {
      if (isKey(e, "err.network") || isKey(e, "err.unknown")) tried.current = same;
      // The first try may have arrived although its reply did not. Then this very person is in the list and can sign in.
      if (!isKey(e, "err.username_taken") || tried.current !== same) throw e;
      const all = await send<Member[]>("list_members", {});
      if (!all.some((m) => m.active && m.username === f.username.trim() && m.role === role && fold(m.full_name) === fold(f.full_name))) throw e;
      await checkPassword(signInAddress(f.username, company.slug), f.password).catch(() => { throw e; });
    }
  }, () => setDone(true));
  if (done) {
    const name = f.username.trim().toLowerCase();
    const text = `${site && `${site}\n`}${t("company_id")}: ${company.slug}\n${t("username")}: ${name}\n${t("password")}: ${f.password}`;
    return (
      <Dialog title={t("user_ready", { name: f.full_name.trim() })} onClose={onClose} actions={<><Button onClick={onClose}>{t("close")}</Button><Button look="main" icon="copy" onClick={() => { void copyText(text); toast(t("copied")); }}>{t("copy")}</Button></>}>
        <p>{t("user_ready_text")}</p>
        <dl className="facts secret"><dt>{t("company_id")}</dt><dd className="code">{company.slug}</dd><dt>{t("username")}</dt><dd className="code">{name}</dd><dt>{t("password")}</dt><dd className="code">{f.password}</dd></dl>
      </Dialog>
    );
  }
  return (
    <Dialog title={t("add_user")} onClose={onClose} onSubmit={job.go} error={job.error} actions={<Button type="submit" look="main" busy={job.busy}>{t("add_user")}</Button>}>
      <TextField label={t("full_name")} value={f.full_name} maxLength={60} onChange={(full_name) => setF({ ...f, full_name })} />
      <RoleFields role={role} setRole={setRole} perms={perms} setPerms={setPerms} />
      <TextField label={t("username")} help={t("username_help")} value={f.username} maxLength={30} dir="ltr" autoCapitalize="none" spellCheck={false} onChange={(v) => setF({ ...f, username: digits(v).toLowerCase() })} />
      <PasswordField label={t("password")} help={t("password_help")} value={f.password} onChange={(password) => setF({ ...f, password })} autoComplete="new-password" extra={<div><Button look="quiet" icon="key" onClick={() => setF({ ...f, password: makePassword() })}>{t("suggest_password")}</Button></div>} />
    </Dialog>
  );
}

function EditUser({ user, onClose }: { user: Member; onClose: () => void }) {
  const { t } = useI18n();
  const send = useSend();
  const toast = useToast();
  const manager = user.role === "manager";
  const [name, setName] = useState(user.full_name);
  const [role, setRole] = useState(user.role);
  const [perms, setPerms] = useState(user.perms);
  const [step, setStep] = useState<"edit" | "password" | "remove">("edit");
  const update = (active: boolean) => send("update_member", { p_id: user.id, p_full_name: name, p_role: role, p_perms: perms, p_active: active });
  const job = useJob(async () => { await update(true); toast(t(user.active ? "saved" : "restored")); }, onClose);
  if (step === "password") return <NewPassword user={user} onClose={onClose} />;
  if (step === "remove") return <Confirm title={t("remove_user", { name: user.full_name })} text={t("remove_user_text")} action={t("remove")} run={() => update(false)} onClose={onClose} onBack={() => setStep("edit")} />;
  return (
    <Dialog title={t("edit_user")} onClose={onClose} onSubmit={job.go} error={job.error} actions={<>{user.active && !manager && <Button className="start" look="quiet" icon="trash" onClick={() => setStep("remove")}>{t("remove")}</Button>}<Button type="submit" look="main" busy={job.busy}>{t(user.active ? "save" : "restore")}</Button></>}>
      <TextField label={t("full_name")} value={name} maxLength={60} onChange={setName} />
      {!manager && <RoleFields role={role} setRole={setRole} perms={perms} setPerms={setPerms} />}
      {user.active && <div><Button icon="key" onClick={() => setStep("password")}>{t("reset_password")}</Button></div>}
    </Dialog>
  );
}

function NewPassword({ user, onClose }: { user: Member; onClose: () => void }) {
  const { t } = useI18n();
  const { company } = useWorkspace();
  const toast = useToast();
  const [pass, setPass] = useState(makePassword);
  const job = useJob(async () => { await account({ action: "set_password", company: company.id, member: user.id, password: pass }); toast(t("password_set")); }, onClose);
  return (
    <Dialog title={t("reset_password")} onClose={onClose} onSubmit={job.go} error={job.error} actions={<><Button icon="copy" onClick={() => { void copyText(pass); toast(t("copied")); }}>{t("copy")}</Button><Button type="submit" look="main" busy={job.busy}>{t("save")}</Button></>}>
      <p>{t("password_reset_text", { name: user.full_name })}</p>
      <PasswordField label={t("new_password")} help={t("password_help")} value={pass} onChange={setPass} autoComplete="new-password" extra={<div><Button look="quiet" icon="key" onClick={() => setPass(makePassword())}>{t("suggest_password")}</Button></div>} />
    </Dialog>
  );
}
