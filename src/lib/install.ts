import { useSyncExternalStore } from "react";

// The browser offers installing once, early; it is kept until the person asks for it.
let offer: (Event & { prompt(): Promise<unknown> }) | null = null;
const listeners = new Set<() => void>();
const set = (e: typeof offer) => { offer = e; listeners.forEach((f) => f()); };
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); set(e as typeof offer); });
addEventListener("appinstalled", () => set(null));
if ("serviceWorker" in navigator && import.meta.env.PROD) navigator.serviceWorker.register("/sw.js").catch(() => {});

/** Opens the browser's own install window, or null where installing is not on offer. */
export function useInstall() {
  const e = useSyncExternalStore((f) => { listeners.add(f); return () => void listeners.delete(f); }, () => offer);
  return e && (() => { void e.prompt(); set(null); });
}
