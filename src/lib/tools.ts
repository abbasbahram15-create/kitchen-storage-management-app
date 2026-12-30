import { useCallback, useEffect, useState } from "react";

/** Reads numbers however they are typed: 1,250.5 or ١٢٥٠٫٥. Empty or nonsense gives null. */
export function parseNumber(text: string): number | null {
  const s = text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/٫/g, ".").replace(/[\s,٬]/g, "");
  return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : null;
}

/** 0.1 + 0.2 style leftovers do not belong in a form field. */
export const tidy = (n: number, decimals = 3) => String(Number(n.toFixed(decimals)));

const pad = (n: number) => String(n).padStart(2, "0");
export const isoDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function addDays(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const daysUntil = (stamp: string) => Math.max(0, Math.ceil((Date.parse(stamp) - Date.now()) / 864e5));

/** A form that survives closing it by accident and the forced update. Cleared on save and on sign out. */
export function useDraft<T extends object>(name: string, empty: () => T): [T, (change: Partial<T>) => void, () => void] {
  const key = `draft-${name}`;
  const [value, setValue] = useState<T>(() => {
    try { return { ...empty(), ...JSON.parse(sessionStorage.getItem(key) ?? "{}") }; } catch { return empty(); }
  });
  const change = useCallback((part: Partial<T>) => setValue((v) => {
    const next = { ...v, ...part };
    sessionStorage.setItem(key, JSON.stringify(next));
    return next;
  }), [key]);
  const clear = () => { sessionStorage.removeItem(key); setValue(empty()); };
  return [value, change, clear];
}
export const clearDrafts = () => Object.keys(sessionStorage).filter((k) => k.startsWith("draft-")).forEach((k) => sessionStorage.removeItem(k));

export function useOnline() {
  const [online, set] = useState(navigator.onLine);
  useEffect(() => {
    const f = () => set(navigator.onLine);
    addEventListener("online", f); addEventListener("offline", f);
    return () => { removeEventListener("online", f); removeEventListener("offline", f); };
  }, []);
  return online;
}

// The Android app ------------------------------------------------------------------
declare global { interface Window { AxialAndroid?: { postMessage(m: string): void } } }
const apk = /AxialKitchenApp\/(\d+)/.exec(navigator.userAgent);
/** Version of the Android app this page runs in, or null in a browser. */
export const apkVersion = apk ? Number(apk[1]) : null;

/** Saves a file and says whether it is done. The Android app asks where to put it, then says so itself. */
export async function saveFile(name: string, blob: Blob): Promise<boolean> {
  if (window.AxialAndroid) {
    const data = await new Promise<string>((ok, no) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result).split(",")[1]);
      r.onerror = () => no(r.error);
      r.readAsDataURL(blob);
    });
    window.AxialAndroid.postMessage(JSON.stringify({ type: "save", name, mime: blob.type, data }));
    return false;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return true;
}

export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); } catch {
    const el = document.createElement("textarea");
    el.value = text;
    (document.querySelector("dialog[open]") ?? document.body).append(el);
    el.select();
    document.execCommand("copy");
    el.remove();
  }
}

/** Easy to read aloud, with about 52 bits of chance. */
export function makePassword() {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint32Array(12));
  return [...bytes].map((b, i) => (i && i % 4 === 0 ? "-" : "") + chars[b % chars.length]).join("");
}
