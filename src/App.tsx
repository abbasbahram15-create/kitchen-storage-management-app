import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, Route, Routes } from "react-router";
import type { Session } from "@supabase/supabase-js";
import { AppError, askedToLeave, call, cleared, leave, newcomer, onRefusal, passInBrowser, setHere, signOut, signedOut, supabase, type Me } from "./lib/api";
import { useI18n } from "./lib/i18n";
import { apkVersion, clearDrafts, someoneElse } from "./lib/tools";
import { useConfig, useUpdateNeeded } from "./lib/config";
import { FULL } from "./lib/workspace";
import { Kitchen } from "./kitchen/Kitchen";
import { Landing } from "./pages/Landing";
import { NoAccess, Paused } from "./pages/Paused";
import { SignIn } from "./pages/SignIn";
import { Start } from "./pages/Start";
import { Button, LoadProblem, Loading, useToasts } from "./ui/kit";
import { Logo, Pan } from "./ui/icons";

const Owner = lazy(() => import("./owner/Owner").then((m) => ({ default: m.Owner })));

function Blocked({ title, text, action, href, run }: { title: string; text: string; action: string; href?: string; run?: () => void }) {
  return (
    <div className="update" role="alertdialog" aria-modal="true" aria-label={title}>
      <div><Pan level={0.8} /><h1>{title}</h1><p>{text}</p>{href ? <a className="btn" href={href}>{action}</a> : <Button onClick={run} autoFocus>{action}</Button>}</div>
    </div>
  );
}

export function App() {
  const { t } = useI18n();
  const client = useQueryClient();
  const { show, wipe } = useToasts();
  const say = useRef(t);
  say.current = t;
  const config = useConfig(), updateNeeded = useUpdateNeeded(config.data);
  /** undefined: not known yet. "waiting": there is a pass, but the server could not be reached to renew it. */
  const [session, setSession] = useState<Session | null | undefined | "waiting">(undefined);

  useEffect(() => {
    let opening = true;
    // The next person on this device starts clean, however the last one left: also when another window
    // changed who is signed in while this one slept. Someone who did not ask to leave is told.
    const now = (s: Session | null) => {
      const left = setHere(s?.user.id ?? null), other = !!s && someoneElse(s.user.id);
      if (!s || left || other) { clearDrafts(); client.removeQueries({ predicate: (q) => q.queryKey[0] !== "config" }); client.getMutationCache().clear(); wipe(); }
      if (!s && !askedToLeave() && (left || (opening && !passInBrowser()))) show(say.current("signed_out"));
      setSession(s);
    };
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "INITIAL_SESSION") { opening = false; if (!s) return setSession(passInBrowser() ? "waiting" : null); }
      // Another window says that someone left, but the next person has signed in since: their own news follows.
      if (event === "SIGNED_OUT" && passInBrowser() && !askedToLeave()) return;
      now(s);
    });
    // Only this window needs tidying: telling the others again would reach whoever signs in next.
    const look = () => { if (cleared()) now(null); };
    // A window that was busy hears of a sign-out after the sign-in that followed it. The pass itself is what counts.
    const changed = () => { look(); void newcomer().then((s) => { if (s && passInBrowser()) now(s); }); };
    addEventListener("storage", changed); document.addEventListener("visibilitychange", look);
    return () => { data.subscription.unsubscribe(); removeEventListener("storage", changed); document.removeEventListener("visibilitychange", look); };
  }, [client, show, wipe]);
  // Someone's time ran out while they were working: ask again who they are. Someone signed out by a new password,
  // or removed, leaves after one more question; asking the usual way would be refused over and over.
  const asking = useRef(false);
  useEffect(() => onRefusal((key) => {
    if (key !== "err.signin") { if (key !== "err.update") client.invalidateQueries({ queryKey: ["me"] }); return; }
    if (asking.current) return;
    asking.current = true;
    void signedOut().then((yes) => (yes ? leave() : undefined)).finally(() => { asking.current = false; });
  }), [client]);

  const uid = session === "waiting" ? undefined : session?.user.id;
  const me = useQuery({ queryKey: ["me", uid], queryFn: () => call<Me>("me"), enabled: !!uid });
  const gone = me.error instanceof AppError && me.error.key === "err.signin";

  if (apkVersion !== null && config.data && config.data.min_apk > apkVersion && config.data.apk_url)
    return <Blocked title={t("apk_title")} text={t("apk_text")} action={t("apk_get")} href={config.data.apk_url} />;
  if (updateNeeded)
    return <Blocked title={t("update_title")} text={t("update_text")} action={t("update_now")} run={() => location.reload()} />;

  if (session === undefined || session === "waiting" || (uid && !me.data)) {
    const trouble = session === "waiting" ? new AppError("err.network") : gone ? null : me.error;
    if (trouble) return <div className="gate"><header className="land-top"><Logo /></header><div className="gate-box"><LoadProblem error={trouble} retry={session === "waiting" ? () => location.reload() : me.refetch} /><Button look="quiet" onClick={signOut}>{t("signout")}</Button></div></div>;
    return <div className="gate"><header className="land-top"><Logo /></header><div className="gate-box"><Loading /></div></div>;
  }
  if (!uid || !me.data)
    return (
      <Routes>
        <Route path="/" element={<Landing config={config.data} />} />
        <Route path="/signin" element={<SignIn key="team" />} />
        <Route path="/admin/*" element={<SignIn key="owner" owner />} />
        <Route path="/start" element={<Start />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    );
  const who = me.data;
  if (who.kind === "admin")
    return <Suspense fallback={<Loading />}><Routes><Route path="/admin/*" element={<Owner me={who} />} /><Route path="*" element={<Navigate to="/admin" replace />} /></Routes></Suspense>;
  if (who.kind === "none") return <NoAccess />;
  if (who.company.status !== "active") return <Paused me={who} />;
  const manager = who.member.role === "manager";
  return <Kitchen notice={who.config.notice} unread={who.unread} workspace={{ company: who.company, perms: manager ? FULL : who.member.perms, manager, support: false, base: "", myId: who.member.id, myName: who.member.full_name }} />;
}
