import { toShell } from "./storage"; // first: it replaces the browser's storage before anything reads it
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { App } from "../src/App";
import { I18nProvider, useI18n } from "../src/lib/i18n";
import { clearDrafts } from "../src/lib/tools";
import { queryDefaults } from "../src/lib/workspace";
import { ToastProvider } from "../src/ui/kit";
import { nowIs, onChange, publish, signInAs } from "./server";
import "../src/styles.css";

const client = new QueryClient({ defaultOptions: { queries: queryDefaults } });

function Preview() {
  const [seat, setSeat] = useState({ who: "buyer", n: 0 });
  const { lang, setLang } = useI18n();
  const other = useRef(() => {});
  other.current = () => setLang(lang === "en" ? "ar" : "en");
  useEffect(() => toShell({ lang }), [lang]);
  useEffect(() => {
    const hear = ({ source, data }: MessageEvent) => {
      if (source !== parent || !data?.kitchen) return;
      const { as, update, language } = data.kitchen;
      if (as) { clearDrafts(); client.clear(); signInAs(as); setSeat((s) => ({ who: as, n: s.n + 1 })); scrollTo(0, 0); }
      if (language) other.current();
      if (update) { publish(); document.dispatchEvent(new Event("visibilitychange")); }
    };
    const android = (e: MouseEvent) => { if ((e.target as Element).closest?.('a[href="#android"]')) { e.preventDefault(); toShell({ note: "android" }); } };
    addEventListener("message", hear);
    document.addEventListener("click", android);
    onChange(() => toShell({ who: nowIs() }));
    toShell({ ready: true });
    return () => { removeEventListener("message", hear); document.removeEventListener("click", android); };
  }, []);
  return (
    <ToastProvider key={seat.n}>
      <MemoryRouter initialEntries={[seat.who === "owner" ? "/admin" : "/"]}><App /></MemoryRouter>
    </ToastProvider>
  );
}

createRoot(document.getElementById("root")!).render(<I18nProvider><QueryClientProvider client={client}><Preview /></QueryClientProvider></I18nProvider>);
