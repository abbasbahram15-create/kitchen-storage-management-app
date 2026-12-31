import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HashRouter } from "react-router";
import { App } from "./App";
import { I18nProvider } from "./lib/i18n";
import { queryDefaults } from "./lib/workspace";
import { ToastProvider } from "./ui/kit";
import "./lib/install";
import "./styles.css";

const client = new QueryClient({ defaultOptions: { queries: queryDefaults } });

// Addresses are kept after a #, so the page works on any website without telling it about them.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <I18nProvider>
      <QueryClientProvider client={client}>
        <ToastProvider><HashRouter><App /></HashRouter></ToastProvider>
      </QueryClientProvider>
    </I18nProvider>
  </StrictMode>,
);
