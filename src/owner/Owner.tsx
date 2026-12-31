import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, NavLink, Route, Routes, useNavigate, useParams } from "react-router";
import { AppError, authenticator, call, signOut, supabase, type Me, type OwnerCompany } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { digits } from "../lib/tools";
import type { Word } from "../lib/words";
import { FULL } from "../lib/workspace";
import { Kitchen } from "../kitchen/Kitchen";
import { LanguageButton } from "../pages/Contacts";
import { Button, LoadProblem, Loading, OfflineBar, Problem, Show, TextField, useJob } from "../ui/kit";
import { Icon, Logo, type IconName } from "../ui/icons";
import { Codes } from "./Codes";
import { Companies } from "./Companies";
import { Messages } from "./Messages";
import { OwnerSettings } from "./OwnerSettings";

type Admin = Extract<Me, { kind: "admin" }>;
export const useCompanies = () => useQuery({ queryKey: ["admin_companies"], queryFn: () => call<OwnerCompany[]>("admin_companies") });

export function Owner({ me }: { me: Admin }) {
  if (!me.verified) return <SecondStep />;
  return <Routes><Route path="company/:id/*" element={<Support />} /><Route path="*" element={<Panel me={me} />} /></Routes>;
}

function Panel({ me }: { me: Admin }) {
  const { t } = useI18n();
  const tabs: { path: string; word: Word; icon: IconName }[] = [
    { path: "companies", word: "companies", icon: "companies" }, { path: "codes", word: "codes", icon: "codes" },
    { path: "messages", word: "messages", icon: "messages" }, { path: "settings", word: "settings", icon: "settings" },
  ];
  const links = tabs.map((x) => <NavLink key={x.path} className="nav-link" to={`/admin/${x.path}`}><Icon name={x.icon} /><span>{t(x.word)}</span>{x.path === "messages" && me.unread > 0 && <span className="badge">{me.unread}</span>}</NavLink>);
  return (
    <div className="frame">
      <aside className="side"><Logo /><nav>{links}</nav><nav><button type="button" className="nav-link" onClick={signOut}><Icon name="signout" /><span>{t("signout")}</span></button></nav></aside>
      <header className="top"><Logo /><button type="button" className="icon-btn" style={{ color: "#fff" }} aria-label={t("signout")} onClick={signOut}><Icon name="signout" /></button></header>
      <main className="main">
        <OfflineBar />
        <div className="page">
          <Routes>
            <Route path="companies" element={<Companies />} /><Route path="codes" element={<Codes />} />
            <Route path="messages" element={<Messages />} /><Route path="settings" element={<OwnerSettings config={me.config} />} />
            <Route path="*" element={<Navigate to="/admin/companies" replace />} />
          </Routes>
        </div>
      </main>
      <nav className="bottom">{links}</nav>
    </div>
  );
}

/** A customer's company as their manager sees it, with a bar that says so. */
function Support() {
  const { id = "" } = useParams();
  const go = useNavigate();
  const client = useQueryClient();
  const companies = useCompanies();
  const leave = () => { client.removeQueries({ predicate: (q) => q.queryKey[1] === id }); go("/admin/companies"); };
  return (
    <Show query={companies}>
      {(all) => {
        const company = all.find((c) => c.id === id);
        // The list on hand may be older than this company, so wait for the fresh one before giving up.
        if (!company) return companies.isFetching ? <div className="page"><Loading /></div> : <Navigate to="/admin/companies" replace />;
        return <Kitchen key={id} workspace={{ company, perms: FULL, manager: true, support: true, base: `/admin/company/${id}`, myId: null, myName: "" }} onLeave={leave} />;
      }}
    </Show>
  );
}

function SecondStep() {
  const { t } = useI18n();
  const [code, setCode] = useState("");
  const factor = useQuery({ queryKey: ["authenticator"], queryFn: authenticator });
  const job = useJob(async () => {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.data!, code: digits(code).replace(/\D/g, "") });
    if (error) throw new AppError(error.status === 429 ? "err.many_tries" : error.name === "AuthRetryableFetchError" ? "err.network" : "err.auth_code");
  });
  return (
    <div className="gate">
      <header className="land-top"><Logo /><LanguageButton /></header>
      <main className="gate-box">
        <h1>{t("authenticator")}</h1>
        <form onSubmit={(e) => { e.preventDefault(); void job.go(); }}>
          <TextField label={t("auth_code")} value={code} onChange={setCode} inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={7} autoFocus />
          {job.error && <Problem text={job.error} />}
          <Button type="submit" look="main" busy={job.busy} disabled={!factor.data}>{t("verify")}</Button>
        </form>
        {factor.error && !factor.data && <LoadProblem error={factor.error} retry={factor.refetch} />}
        <Button look="quiet" onClick={signOut}>{t("signout")}</Button>
      </main>
    </div>
  );
}
