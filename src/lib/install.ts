import { useSyncExternalStore } from "react";

// The browser offers installing once, and early. The starter (site/start.js) catches that; a later offer comes here.
type Offer = Event & { prompt(): Promise<unknown> };
declare global { interface Window { axialInstall?: Offer | null } }
const listeners = new Set<() => void>();
const set = (e: Offer | null) => { window.axialInstall = e; listeners.forEach((f) => f()); };
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); set(e as Offer); });
addEventListener("appinstalled", () => set(null));

/** Opens the browser's own install window, or null where installing is not on offer. */
export function useInstall() {
  const e = useSyncExternalStore((f) => { listeners.add(f); return () => void listeners.delete(f); }, () => window.axialInstall ?? null);
  return e && (() => { void e.prompt(); set(null); });
}
