import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/** Arabic and Persian digits as 0-9, for codes and names the server only knows that way. */
export const digits = (text: string) => text
  .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
  .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
const latin = (text: string) => digits(text.trim())
  .replace(/٫/g, ".").replace(/،/g, ",").replace(/[\u00a0\u202f]/g, " ");

/** Reads numbers however they are typed: 1,250.5 or ١٢٥٠٫٥, and 2,5 as two and a half. Empty or nonsense gives null. */
export function parseNumber(text: string): number | null {
  let s = latin(text);
  if (/^[1-9]\d{0,2}([,٬ ]\d{3})+(\.\d*)?$/.test(s)) s = s.replace(/[,٬ ]/g, "");
  else if (/^\d*,\d+$/.test(s)) s = s.replace(",", ".");
  return /^(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : null;
}
/** 1,250 kg could be a tonne and a quarter or a bag, and 1.250 eggs are not one and a quarter. A person has to say which. */
export const unclear = (text: string, pieces = false) => (pieces ? /^[1-9]\d{0,2}[.,]\d{3}$/ : /^[1-9]\d{0,2},\d{3}$/).test(latin(text));
/** Reads an amount of kilograms or pieces. A comma one digit out of place, as in 1,2000, gives null like everything else
 *  that is not clear. `was` is the amount in the books, which is always taken back as it stands. */
export function parseAmount(text: string, pieces = false, was?: number): number | null {
  if (was !== undefined && text === tidy(was)) return was;
  const s = latin(text);
  if (unclear(text, pieces) || /^[1-9]\d*,\d{3,}$/.test(s)) return null;
  // Pieces are counted, so a comma can only stand for thousands and a dot for a half or a quarter.
  if (pieces && !/^(\d+|[1-9]\d{0,2}([,٬ ]\d{3})+)(\.\d{0,2})?$|^\.\d{1,2}$/.test(s)) return null;
  return parseNumber(text);
}

/** Reads money. Nobody pays a thousandth of a dinar, so groups of three behind the same mark are thousands: 1.250 is 1,250.
 *  What fits no way of writing it gives null, because one digit deleted from 25,000 leaves 25,00: a wrong guess is a hundred
 *  times too much or too little. Only prices may have decimals, after a dot. */
export function parseCash(text: string, decimals: 0 | 2 = 0): number | null {
  const s = latin(text);
  if (/^(\d+|[1-9]\d{0,2}([.,٬ ])\d{3}(\2\d{3})*)$/.test(s)) return Number(s.replace(/\D/g, ""));
  const cents = /^(\d*|[1-9]\d{0,2}([,٬ ])\d{3}(\2\d{3})*)\.(\d*)$/.exec(s);
  const noughts = cents && /^0{0,2}$/.test(cents[4]) && cents[1].length > 3; // 1250.00, as copied from an invoice. 1250.000 may be 1.250.000
  return cents && s !== "." && (noughts || (decimals === 2 && cents[4].length <= 2)) ? Number(s.replace(/[^\d.]/g, "")) : null;
}
/** People, days, codes: a dot or a comma can only stand for thousands. */
export const parseWhole = (text: string) => parseCash(text);
/** 0.1 + 0.2 style leftovers do not belong in a form field. */
export const tidy = (n: number, decimals = 3) => String(Number(n.toFixed(decimals)));

const pad = (n: number) => String(n).padStart(2, "0");
export const isoDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Today's date, which moves on by itself on a screen left open past midnight. */
export const useToday = () => useSyncExternalStore((tell) => {
  const timer = setInterval(tell, 20_000);
  document.addEventListener("visibilitychange", tell);
  return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tell); };
}, () => isoDay());
export function addDays(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const daysUntil = (stamp: string) => Math.max(0, Math.ceil((Date.parse(stamp) - Date.now()) / 864e5));

/** One number for one save. Sent again with the same save after a lost reply, so the server does it once.
 *  Not crypto.randomUUID: phones that are a few years old do not have it. */
export const newSend = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("").replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");

/** A form that survives closing it by accident and the forced update. Cleared on save and on sign out.
 *  The date and meal of an earlier day are not brought back, or today's food would land on the wrong day. */
export function useDraft<T extends { on: string }>(name: string, empty: () => T): [T, (change: Partial<T>) => void, (keep?: Partial<T>) => void] {
  const key = `draft-${name}`;
  const kept = useRef<string | null>(null);
  const [value, setValue] = useState<T>(() => {
    try {
      kept.current = sessionStorage.getItem(key);
      const { day, ...saved } = JSON.parse(kept.current ?? "{}");
      if (day !== isoDay()) { delete saved.on; delete saved.meal; }
      if (!saved.on) delete saved.on;
      return { ...empty(), ...saved };
    } catch { return empty(); }
  });
  const change = useCallback((part: Partial<T>) => setValue((v) => {
    const next = { ...v, ...part };
    sessionStorage.setItem(key, kept.current = JSON.stringify({ ...next, day: isoDay() }));
    return next;
  }), [key]);
  // A save that ends after its form was closed must not throw away what was typed in the next one.
  const clear = (keep?: Partial<T>) => { if (sessionStorage.getItem(key) === kept.current) sessionStorage.removeItem(key); setValue({ ...empty(), ...keep }); };
  return [value, change, clear];
}
/** Text that survives closing the page and the forced update. */
export function useKept(name: string): [string, (v: string) => void] {
  const key = `draft-${name}`;
  const [value, setValue] = useState(() => sessionStorage.getItem(key) ?? "");
  return [value, (v) => { setValue(v); if (v) sessionStorage.setItem(key, v); else sessionStorage.removeItem(key); }];
}
/** True when this window last showed another person's data. */
export function someoneElse(id: string) {
  const last = sessionStorage.getItem("person");
  sessionStorage.setItem("person", id);
  return last !== null && last !== id;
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

/** People paste what their browser shows: with the page they were on, or without https. A folder needs its last slash:
 *  some hosts open it without, and then the starter cannot find its files. */
export const siteOf = (text: string) => {
  const s = text.trim().replace(/^https?:\/\//i, "");
  if (!s) return "";
  try { const u = new URL(`https://${s}`); return u.origin + u.pathname.replace(/\/([^/.]+)$/, "/$1/"); } catch { return `https://${s}`; }
};

// The Android app ------------------------------------------------------------------
declare global { interface Window { AxialAndroid?: { postMessage(m: string): void } } }
const apk = /AxialKitchenApp\/(\d+)/.exec(navigator.userAgent);
/** Version of the Android app this page runs in, or null in a browser. */
export const apkVersion = apk ? Number(apk[1]) : null;

/** Inside an Android app on a phone too old to be handed a file. */
export const cannotSave = apkVersion !== null && !window.AxialAndroid;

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
