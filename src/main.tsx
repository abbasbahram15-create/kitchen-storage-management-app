import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router";
import { App } from "./App";
import { I18nProvider } from "./lib/i18n";
import { queryDefaults } from "./lib/workspace";
import { ToastProvider } from "./ui/kit";
import "./lib/install";
import "./styles.css";

const client = new QueryClient({ defaultOptions: { queries: queryDefaults } });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <I18nProvider>
      <QueryClientProvider client={client}>
        <ToastProvider><BrowserRouter><App /></BrowserRouter></ToastProvider>
      </QueryClientProvider>
    </I18nProvider>
  </StrictMode>,
);
