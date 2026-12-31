import { lazy, Suspense, useEffect, useState } from "react";
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router";
import { useI18n } from "../lib/i18n";
import { daysUntil } from "../lib/tools";
import type { Word } from "../lib/words";
import { WorkspaceContext, type Workspace } from "../lib/workspace";
import { Dialog, Loading, OfflineBar } from "../ui/kit";
import { Icon, Logo, type IconName } from "../ui/icons";
import { useSignOut } from "../App";
import { Available } from "./Available";
import { Customers } from "./Customers";
import { Help } from "./Help";
import { History } from "./History";
import { Received } from "./Received";
import { Settings } from "./Settings";
import { Used } from "./Used";
import { Users } from "./Users";

const Overview = lazy(() => import("./Overview").then((m) => ({ default: m.Overview })));

interface Tab { path: string; word: Word; icon: IconName; page: React.ReactNode }

function tabsFor({ perms: p, manager, support }: Workspace): Tab[] {
  const all: (Tab | false)[] = [
    p.reports > 0 && { path: "overview", word: "overview", icon: "overview", page: <Overview /> },
    p.received > 0 && { path: "received", word: "received", icon: "received", page: <Received /> },
    p.used > 0 && { path: "used", word: "used", icon: "used", page: <Used /> },
    p.available > 0 && { path: "available", word: "available", icon: "available", page: <Available /> },
    p.customers > 0 && { path: "customers", word: "customers", icon: "customers", page: <Customers /> },
    manager && { path: "users", word: "users", icon: "users", page: <Users /> },
    manager && { path: "history", word: "history", icon: "history", page: <History /> },
    { path: "settings", word: "settings", icon: "settings", page: <Settings /> },
    !support && { path: "help", word: "help", icon: "help", page: <Help /> },
  ];
  return all.filter((x): x is Tab => !!x);
}

export function Kitchen({ workspace: w, unread = 0, notice, onLeave }: { workspace: Workspace; unread?: number; notice?: string; onLeave?: () => void }) {
  const { t, days } = useI18n();
  const signOut = useSignOut();
  const go = useNavigate();
  const { pathname } = useLocation();
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [pathname]);
  const tabs = tabsFor(w);
  const work = tabs.filter((x) => !["users", "history", "settings", "help"].includes(x.path));
  const rest = tabs.filter((x) => !work.includes(x));
  // The bottom bar holds five: everything if it fits, else four and "More".
  const low = tabs.length <= 5 ? tabs : tabs.slice(0, 4);
  const hidden = tabs.filter((x) => !low.includes(x));
  const left = daysUntil(w.company.expires_at);
  const link = (x: Tab, onClick?: () => void) => (
    <NavLink key={x.path} className="nav-link" to={`${w.base}/${x.path}`} onClick={onClick}>
      <Icon name={x.icon} /><span>{t(x.word)}</span>{x.path === "help" && unread > 0 && <span className="badge">{unread}</span>}
    </NavLink>
  );
  return (
    <WorkspaceContext.Provider value={w}>
      {w.support && <div className="bar bar-support" role="status"><span>{t("support_mode", { name: w.company.name })}</span><button className="btn" type="button" onClick={onLeave}>{t("leave")}</button></div>}
      <div className="frame">
        <aside className="side">
          <Logo /><p className="side-company">{w.company.name}</p>
          <nav>{work.map((x) => link(x))}</nav>
          <nav>{rest.map((x) => link(x))}{!w.support && <button type="button" className="nav-link" onClick={signOut}><Icon name="signout" /><span>{t("signout")}</span></button>}</nav>
        </aside>
        <header className="top"><Logo /><span className="co">{w.company.name}</span></header>
        <main className="main">
          <OfflineBar />
          {notice && <p className="bar">{notice}</p>}
          {w.manager && !w.support && left <= 7 && <p className="bar">{t("ending_soon", { days: days(left, true) })}</p>}
          <Suspense fallback={<div className="page"><Loading /></div>}>
            <Routes>
              {tabs.map((x) => <Route key={x.path} path={x.path} element={<div className="page">{x.page}</div>} />)}
              <Route path="*" element={<Navigate to={`${w.base}/${tabs[0].path}`} replace />} />
            </Routes>
          </Suspense>
        </main>
        <nav className="bottom">
          {low.map((x) => link(x))}
          {hidden.length > 0 && <button type="button" className={`nav-link${hidden.some((x) => pathname.endsWith(`/${x.path}`)) ? " active" : ""}`} onClick={() => setMore(true)}><Icon name="more" /><span>{t("more")}</span>{unread > 0 && <span className="badge">{unread}</span>}</button>}
        </nav>
      </div>
      {more && (
        <Dialog title={t("more")} onClose={() => setMore(false)}>
          <nav className="sheet">{hidden.map((x) => link(x, () => setMore(false)))}{!w.support && <button type="button" className="nav-link" onClick={() => { setMore(false); go("/"); void signOut(); }}><Icon name="signout" /><span>{t("signout")}</span></button>}</nav>
        </Dialog>
      )}
    </WorkspaceContext.Provider>
  );
}
