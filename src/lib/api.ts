import { createClient } from "@supabase/supabase-js";

export const BUILD = __BUILD__;
const URL = import.meta.env.VITE_SUPABASE_URL as string;
const KEY = import.meta.env.VITE_SUPABASE_KEY as string;

export const supabase = createClient(URL, KEY, {
  auth: { storageKey: "axialkitchen-session", detectSessionInUrl: false },
  global: { headers: { "x-app-build": String(BUILD) } },
});

/** A refusal the app can put into words: key is a phrase such as "err.stock". */
export class AppError extends Error {
  constructor(public key: string, public vars: Record<string, string | number> = {}) {
    super(key);
  }
}

const listeners = new Set<(key: string) => void>();
/** Tells the app about refusals that change the whole screen: update, expired, locked, signed out. */
export const onRefusal = (f: (key: string) => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

function refuse(message: string | undefined, detail: unknown): AppError {
  if (!message?.startsWith("err.")) return new AppError(/fetch|network|load failed/i.test(message ?? "") ? "err.network" : "err.unknown");
  let vars = {};
  try { vars = typeof detail === "string" ? JSON.parse(detail) : {}; } catch { /* no values */ }
  if (["err.update", "err.expired", "err.locked", "err.signin"].includes(message)) listeners.forEach((f) => f(message));
  return new AppError(message, vars);
}

/** A device with a slow clock keeps its pass past the end. Gets a fresh one and says whether to try again. */
async function renewed(): Promise<boolean> {
  const { error } = await supabase.auth.refreshSession();
  // Discarded: another window of the app was quicker, and its pass is as good.
  if (!error || error.name === "AuthRefreshDiscardedError") return true;
  if (error.name === "AuthRetryableFetchError" || error.status === 429) throw new AppError("err.network");
  return false;
}

export async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  let { data, error, status } = await supabase.rpc(name, args);
  if (status === 401 && await renewed()) ({ data, error, status } = await supabase.rpc(name, args));
  if (!error) return data as T;
  throw refuse(status === 401 ? "err.signin" : error.message, error.details);
}

/** After a refusal: asks once whether this device is still signed in. Only a clear no counts, not a lost connection
 *  and not a late answer meant for the person before. */
export async function signedOut(): Promise<boolean> {
  const who = async () => (await supabase.auth.getSession()).data.session?.user.id;
  const before = await who();
  if (!before) return false;
  try { await call("me"); return false; } catch (e) { return e instanceof AppError && e.key === "err.signin" && await who() === before; }
}

export async function account<T>(body: Record<string, unknown>, again = true): Promise<T> {
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  let res: Response;
  try {
    res = await fetch(`${URL}/functions/v1/account`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: KEY, "x-app-build": String(BUILD), ...(token && { authorization: `Bearer ${token}` }) },
      body: JSON.stringify(body),
    });
  } catch { throw new AppError("err.network"); }
  const data = await res.json().catch(() => ({}));
  if (data.error === "err.signin" && token && again && await renewed()) return account(body, false);
  if (!res.ok) throw refuse(data.error ?? "err.unknown", data.detail);
  return data as T;
}

/** Must match address() in supabase/functions/account. */
export const signInAddress = (username: string, slug: string) => `${username.trim().toLowerCase()}@${slug.trim().toLowerCase()}.axialkitchen.invalid`;

export async function signIn(email: string, password: string, wrong: string, on = supabase) {
  const { error } = await on.auth.signInWithPassword({ email, password });
  if (!error) return;
  if (error.status === 429) throw new AppError("err.many_tries");
  if (error.name === "AuthRetryableFetchError") throw new AppError("err.network");
  throw new AppError(wrong);
}

/** Proves it is really them before a password change, without touching the session in use. */
export const checkPassword = (email: string, password: string) =>
  signIn(email, password, "err.current", createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: "check" } }));

// What the server sends ----------------------------------------------------------
export type Meal = "breakfast" | "lunch" | "dinner";
export const MEALS: Meal[] = ["breakfast", "lunch", "dinner"];
export type Unit = "kg" | "piece";
export interface Config { price_month: number; price_year: number; whatsapp: string; phone: string; email: string; notice: string; min_build: number; min_apk: number; apk_url: string }
export interface Perms { received: number; used: number; available: number; customers: number; reports: number; prices: boolean }
export type Role = "manager" | "chef" | "storage" | "custom";
export interface Member { id: string; username: string; full_name: string; role: Role; active: boolean; last_seen_at: string | null; perms: Perms }
export interface Company { id: string; slug: string; name: string; currency: string; expires_at: string; status: "active" | "expired" | "locked" }
export type Me =
  | { kind: "none" }
  | { kind: "admin"; verified: boolean; config: Config; unread: number }
  | { kind: "member"; member: Member; company: Company; config: Config; unread: number };
export interface Item { id: string; name: string; unit: Unit; low_level?: number | null; received?: number; used?: number; left?: number; full?: number; avg_cost?: number; value?: number }
export interface Receipt { id: string; item_id: string; item: string; unit: Unit; qty: number; date: string; note: string; by: string; at: string; rev: number; total?: number; unit_cost?: number }
export interface Usage { id: string; dish_id: string; item_id: string; item: string; unit: Unit; qty: number; dish: string; meal: Meal; date: string; by: string; at: string; rev: number; cost?: number }
export interface Headcount { id: string; date: string; meal: Meal; customers: number; employees: number; by: string; at: string; rev: number; contractors: { name: string; workers: number }[] }
export interface Report {
  received: number; used: number; customers: number; employees: number; workers: number; stock_value: number;
  days: { d: string; received: number; used: number; breakfast: number; lunch: number; dinner: number }[];
  meals: Record<Meal, { people: number; cost: number }>;
  top_items: { item: string; unit: Unit; qty: number; cost: number }[];
  contractors: { name: string; workers: number }[];
}
export interface HistoryRow { id: number; at: string; by_name: string; by_support: boolean; action: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null }
export interface HelpMessage { id: number; from_support: boolean; body: string; at: string }
export interface LicenceCode { id: string; code: string; days: number; redeem_by: string; note: string; created_at: string; redeemed_at: string | null; company: string | null; status: "ready" | "used" | "cancelled" | "expired" }
export interface OwnerCompany extends Company { locked: boolean; note: string; created_at: string; users: number; manager: string; last_seen_at: string | null; unread: number }
export interface Thread { member_id: string; full_name: string; role: Role; company_id: string; company: string; last_at: string; unread: number; last_body: string }

export const people = (h: Headcount) => h.customers + h.employees + h.contractors.reduce((s, c) => s + c.workers, 0);
