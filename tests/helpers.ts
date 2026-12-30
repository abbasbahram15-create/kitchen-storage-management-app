import { execFileSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Fixed keys of the local development stack, the same on every machine.
export const URL = process.env.TEST_SUPABASE_URL ?? "http://127.0.0.1:54321";
export const PUBLIC_KEY = "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH";
export const SECRET_KEY = "sb_secret_N7UND0UgjKTVK-Uodkm0Hg_xSvEMPvz";
const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

export const sql = (q: string) => execFileSync("psql", [DB, "-qAtX", "-v", "ON_ERROR_STOP=1", "-c", q], { encoding: "utf8" }).trim();

export const client = (build = "999999") =>
  createClient(URL, PUBLIC_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { "x-app-build": build } },
  });

export const PASS = "correct-horse-9";
let n = 0;
export const unique = (p: string) => `${p}-${process.pid.toString(36)}${Date.now().toString(36).slice(-5)}${n++}`;

export class Refused extends Error {
  key: string;
  vars: Record<string, unknown>;
  constructor(key: string, vars: Record<string, unknown>) {
    super(key + JSON.stringify(vars));
    this.key = key;
    this.vars = vars;
  }
}

export async function rpc<T = any>(c: SupabaseClient, name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await c.rpc(name, args);
  if (error) throw new Refused(error.message, error.details?.startsWith?.("{") ? JSON.parse(error.details) : {});
  return data as T;
}

export async function account(body: Record<string, unknown>, c?: SupabaseClient, build = "999999") {
  const token = c && (await c.auth.getSession()).data.session?.access_token;
  const res = await fetch(`${URL}/functions/v1/account`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: PUBLIC_KEY, "x-app-build": build, ...(token && { authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Refused(data.error, JSON.parse(data.detail ?? "{}"));
  return data;
}

export async function key(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof Refused) return e.key;
    throw e;
  }
  return "allowed";
}

export async function signIn(username: string, slug: string, password = PASS, build?: string) {
  const c = client(build);
  const { error } = await c.auth.signInWithPassword({ email: `${username}@${slug}.axialkitchen.invalid`, password });
  if (error) throw new Refused("err.login", {});
  return c;
}

export async function makeAdmin() {
  const service = createClient(URL, SECRET_KEY, { auth: { persistSession: false } });
  const email = `${unique("owner")}@example.com`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASS, email_confirm: true });
  if (error) throw error;
  sql(`insert into app.platform_admins (id, name) values ('${data.user.id}', 'Owner')`);
  const c = client();
  await c.auth.signInWithPassword({ email, password: PASS });
  return { c, email, id: data.user.id };
}

export const inDays = (d: number) => new Date(Date.now() + d * 864e5).toISOString();
export const day = (offset = 0) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);

export async function makeCode(admin: SupabaseClient, days = 30) {
  const [k] = await rpc<any[]>(admin, "admin_create_codes", { p_count: 1, p_days: days, p_redeem_by: inDays(7), p_note: "test" });
  return k.code as string;
}

/** A paid company with a manager, a chef and a storage keeper, all signed in. */
export async function makeCompany(admin: SupabaseClient) {
  const slug = unique("co");
  await account({ action: "redeem", code: await makeCode(admin), slug, company: "Test Kitchen", username: "boss", full_name: "Boss", password: PASS, currency: "USD" });
  const manager = await signIn("boss", slug);
  const id = (await rpc(manager, "me")).company.id as string;
  for (const role of ["chef", "storage"])
    await account({ action: "add_member", company: id, username: role, full_name: role, role, password: PASS }, manager);
  const [chef, storage] = await Promise.all([signIn("chef", slug), signIn("storage", slug)]);
  const receive = (item: string, qty: number, total: number, on = day(), unit = "kg", who = storage) =>
    rpc<string>(who, "add_receipt", { p_company: id, p_item: item, p_unit: unit, p_qty: qty, p_total: total, p_on: on });
  const items = async (who = manager) => rpc<any[]>(who, "list_items", { p_company: id });
  const item = async (name: string) => (await items()).find((i) => i.name === name);
  const use = async (lines: [string, number][], on = day(), who = chef) => {
    const all = await items();
    return rpc<string>(who, "add_usage", {
      p_company: id, p_dish: "Stew", p_meal: "lunch", p_on: on,
      p_lines: lines.map(([name, qty]) => ({ item: all.find((i) => i.name === name).id, qty })),
    });
  };
  return { slug, id, manager, chef, storage, receive, items, item, use };
}
