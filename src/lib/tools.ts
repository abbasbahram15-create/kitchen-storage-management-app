import { useCallback, useEffect, useState } from "react";

const latin = (text: string) => text.trim()
  .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
  .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
  .replace(/٫/g, ".").replace(/،/g, ",").replace(/[\u00a0\u202f]/g, " ");

/** Reads numbers however they are typed: 1,250.5 or ١٢٥٠٫٥, and 2,5 as two and a half. Empty or nonsense gives null. */
export function parseNumber(text: string): number | null {
  let s = latin(text);
  if (/^[1-9]\d{0,2}([,٬ ]\d{3})+(\.\d*)?$/.test(s)) s = s.replace(/[,٬ ]/g, "");
  else if (/^\d*,\d+$/.test(s)) s = s.replace(",", ".");
  return /^(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : null;
}
/** 1,250 kg could be a tonne and a quarter or a bag. A person has to say which. */
export const unclear = (text: string) => /^[1-9]\d{0,2},\d{3}$/.test(latin(text));
export const parseAmount = (text: string) => (unclear(text) ? null : parseNumber(text));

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

/** A form that survives closing it by accident and the forced update. Cleared on save and on sign out.
 *  The date and meal of an earlier day are not brought back, or today's food would land on the wrong day. */
export function useDraft<T extends { on: string }>(name: string, empty: () => T): [T, (change: Partial<T>) => void, (keep?: Partial<T>) => void] {
  const key = `draft-${name}`;
  const [value, setValue] = useState<T>(() => {
    try {
      const { day, ...saved } = JSON.parse(sessionStorage.getItem(key) ?? "{}");
      if (day !== isoDay()) { delete saved.on; delete saved.meal; }
      return { ...empty(), ...saved };
    } catch { return empty(); }
  });
  const change = useCallback((part: Partial<T>) => setValue((v) => {
    const next = { ...v, ...part };
    sessionStorage.setItem(key, JSON.stringify({ ...next, day: isoDay() }));
    return next;
  }), [key]);
  const clear = (keep?: Partial<T>) => { sessionStorage.removeItem(key); setValue({ ...empty(), ...keep }); };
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
