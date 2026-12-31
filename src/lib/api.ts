import { createClient } from "@supabase/supabase-js";

export const BUILD = __BUILD__;
const URL = import.meta.env.VITE_SUPABASE_URL as string;
const KEY = import.meta.env.VITE_SUPABASE_KEY as string;

// Who is at this device ----------------------------------------------------------
// Kitchens share PCs, and the internet can be slow. Whatever is still on its way when a person leaves is cut off,
// because a late reply could sign them back in, change the next person's password or save under the next person's name.
const SESSION = "axialkitchen-session";
let line = new AbortController();
let here: string | null = null;
const dial: typeof fetch = async (to, init) => {
  // What the first page shows belongs to nobody, so it is never cut off.
  const res = await fetch(to, { ...init, signal: init?.signal ?? (String(to).endsWith("/rpc/public_config") ? undefined : line.signal) });
  // One internet address may renew only so many passes in five minutes, and a building can share one. The library takes
  // "too many" as a final no and signs the person out, so it hears "try later" instead.
  return res.status === 429 && String(to).includes("grant_type=refresh_token") ? new Response("{}", { status: 503 }) : res;
};
function cutOff() { line.abort(); line = new AbortController(); }
/** No answer. "err.gone" is for something nobody is waiting for any more, and is never shown. */
const noAnswer = (mine: AbortSignal) => new AppError(mine.aborted ? "err.gone" : "err.network");
/** The app says whose screen this is now, and hears whether someone has just left it. */
export function setHere(id: string | null) {
  const left = here !== null && here !== id;
  if (left) cutOff();
  if (id) asked = false;
  here = id;
  return left;
}
/** Every window of the browser shares one pass. */
export const passInBrowser = () => localStorage.getItem(SESSION) !== null;
/** Someone is on screen, but their pass is gone: they signed out in another window, or the browser was cleared. */
export const cleared = () => here !== null && !passInBrowser();
/** Nobody is on screen, but someone has signed in in another window. */
export const newcomer = async () => (here === null && passInBrowser() ? (await supabase.auth.getSession()).data.session : null);
/** Whether the last person at this window left because they wanted to. True until the next one is in. */
let asked = false;
export const askedToLeave = () => asked;

export const supabase = createClient(URL, KEY, {
  auth: { storageKey: SESSION, detectSessionInUrl: false },
  global: { headers: { "x-app-build": String(BUILD) }, fetch: dial },
});
const direct = (path: string, token: string, init: RequestInit) =>
  ({ url: `${URL}/auth/v1/${path}`, init: { ...init, headers: { "content-type": "application/json", apikey: KEY, authorization: `Bearer ${token}` } } });

/** Signs out of this device only: others in the kitchen may share the login. The pass is thrown away before anything
 *  that needs the internet, so it works at once without it too. */
export async function signOut() { asked = true; await leave(); }
/** The same, when it was not their wish: a new password, or removed. */
export async function leave() {
  let token: string | undefined;
  try { token = JSON.parse(localStorage.getItem(SESSION) ?? "{}").access_token; } catch { /* nothing to tell the server */ }
  cutOff();
  localStorage.removeItem(SESSION);
  if (token) { const { url, init } = direct("logout?scope=local", token, { method: "POST", keepalive: true }); fetch(url, init).catch(() => {}); }
  await supabase.auth.signOut({ scope: "local" });
}
/** The pass of the person on screen, and nobody else's. */
async function pass(who: string | null, mine = line.signal): Promise<string | undefined> {
  const { data, error } = await supabase.auth.getSession();
  if (who && (who !== here || (data.session && data.session.user.id !== who))) throw new AppError("err.signin");
  if (error?.name === "AuthRetryableFetchError") {
    // The library then gives this same answer for a minute without asking, also when the internet is back.
    Object.assign(supabase.auth, { lastRefreshFailure: null });
    throw noAnswer(mine);
  }
  return data.session?.access_token;
}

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
  if (error.name === "AuthRetryableFetchError") throw new AppError("err.network");
  return false;
}

export async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const who = here, mine = line.signal;
  const ask = async () => { const token = await pass(who), asked = supabase.rpc(name, args); return token ? asked.setHeader("Authorization", `Bearer ${token}`) : asked; };
  let { data, error, status } = await ask();
  if (status === 401 && await renewed()) ({ data, error, status } = await ask());
  if (!error) return data as T;
  if (mine.aborted) throw noAnswer(mine);
  throw refuse(status === 401 ? "err.signin" : error.message, error.details);
}

/** After a refusal: is the person on screen still signed in? Only a clear no counts, not a late answer meant for the
 *  person before. Without any answer it asks again until there is one, or until they have left. */
export async function signedOut(): Promise<boolean> {
  for (const who = here; who && who === here; await new Promise((ok) => setTimeout(ok, 3000))) {
    if (!passInBrowser()) return true;
    try { await call("me"); return false; } catch (e) {
      const key = e instanceof AppError ? e.key : "";
      if (key === "err.signin") return here === who;
      if (key !== "err.network" && key !== "err.unknown") return false;
    }
  }
  return false;
}

export async function account<T>(body: Record<string, unknown>, again = true, who = here): Promise<T> {
  const mine = line.signal, token = await pass(who);
  let res: Response;
  try {
    res = await dial(`${URL}/functions/v1/account`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: KEY, "x-app-build": String(BUILD), ...(token && { authorization: `Bearer ${token}` }) },
      body: JSON.stringify(body),
    });
  } catch { throw noAnswer(mine); }
  const data = await res.json().catch(() => ({}));
  if (data.error === "err.signin" && token && again && await renewed()) return account(body, false, who);
  if (!res.ok) throw refuse(data.error ?? "err.unknown", data.detail);
  return data as T;
}

/** Must match address() in supabase/functions/account. */
export const signInAddress = (username: string, slug: string) => `${username.trim().toLowerCase()}@${slug.trim().toLowerCase()}.axialkitchen.invalid`;

export async function signIn(email: string, password: string, wrong: string, on = supabase) {
  if (on === supabase) cutOff(); // someone else's try, given up on, must not come through after this one
  const mine = line.signal, { error } = await on.auth.signInWithPassword({ email, password });
  if (!error) return;
  if (error.status === 429) throw new AppError("err.many_tries");
  if (error.name === "AuthRetryableFetchError") throw noAnswer(mine);
  throw new AppError(wrong);
}

/** Proves someone has the right password, without touching the session in use. */
export const checkPassword = (email: string, password: string) =>
  signIn(email, password, "err.current", createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: "check" }, global: { fetch: dial } }));

/** Changes the password of the person on screen; the server then signs out their other devices. It goes with the pass
 *  they had when they pressed Save, so a slow reply can never touch the account of whoever sits down next. */
export async function changePassword(old: string, fresh: string) {
  const mine = line.signal, token = await pass(here), email = (await supabase.auth.getSession()).data.session?.user.email;
  if (!token || !email) throw noAnswer(mine);
  await checkPassword(email, old); // it is really them, not someone holding their phone
  const { url, init } = direct("user", token, { method: "PUT", body: JSON.stringify({ password: fresh, current_password: old }) });
  let res: Response;
  try { res = await dial(url, init); } catch {
    // Only the answer may have been lost. If the new password works, it was changed.
    if (!mine.aborted && await checkPassword(email, fresh).then(() => true, () => false)) return;
    throw noAnswer(mine);
  }
  if (res.ok) return;
  const { error_code, code } = await res.json().catch(() => ({})), why = error_code ?? code;
  throw new AppError(({ same_password: "err.same_password", weak_password: "err.password", current_password_invalid: "err.current" } as Record<string, string>)[why] ?? "err.unknown");
}

/** The owner's authenticator, if there is one. */
export async function authenticator() {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw new AppError("err.network");
  return data.totp[0]?.id ?? null;
}

// What the server sends ----------------------------------------------------------
export type Meal = "breakfast" | "lunch" | "dinner";
export const MEALS: Meal[] = ["breakfast", "lunch", "dinner"];
export type Unit = "kg" | "piece";
export interface Config { price_month: number; price_year: number; whatsapp: string; phone: string; email: string; notice: string; site: string; build: number; min_apk: number; apk_url: string }
export interface Perms { received: number; used: number; available: number; customers: number; reports: number; prices: boolean }
export type Role = "manager" | "chef" | "storage" | "custom";
export interface Member { id: string; username: string; full_name: string; role: Role; active: boolean; last_seen_at: string | null; perms: Perms }
export interface Company { id: string; slug: string; name: string; expires_at: string; status: "active" | "expired" | "locked" }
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
export interface HistoryRow { id: string; at: string; by_name: string; by_support: boolean; action: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null }
export interface HelpMessage { id: string; from_support: boolean; body: string; at: string }
export interface LicenceCode { id: string; code: string; days: number; redeem_by: string; note: string; created_at: string; redeemed_at: string | null; company: string | null; status: "ready" | "used" | "cancelled" | "expired" }
export interface OwnerCompany extends Company { locked: boolean; note: string; created_at: string; users: number; manager: string; last_seen_at: string | null; unread: number }
export interface Thread { member_id: string; full_name: string; role: Role; company_id: string; company: string; last_at: string; unread: number; last_body: string }

export const people = (h: Headcount) => h.customers + h.employees + h.contractors.reduce((s, c) => s + c.workers, 0);
