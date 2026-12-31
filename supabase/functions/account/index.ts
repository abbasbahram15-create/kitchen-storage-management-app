// Everything that needs the sign-in service's admin key: opening a company with a code,
// adding users and setting passwords. All other work goes straight to the database functions.
// Plain fetch on purpose: no packages to load or keep patched.

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-app-build",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

/** An error the app can translate: a key such as "err.code" and optional values. */
class Refusal extends Error {
  constructor(public key: string, public detail: string | null = null) {
    super(key);
  }
}

/** The new keys first: Supabase is switching the old ones off, and they may still be there without working. */
function envKey(plain: string, dictionary: string): string {
  const all = JSON.parse(Deno.env.get(dictionary) ?? "{}");
  const key = all.default ?? Object.values(all)[0] ?? Deno.env.get(plain);
  if (!key) throw new Error(`Missing ${plain}`);
  return key as string;
}

const url = Deno.env.get("SUPABASE_URL")!;
const serviceKey = envKey("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS");
const publicKey = envKey("SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEYS");

type Json = Record<string, unknown>;

/** Calls the project's own API. `bearer` is the service key or the caller's own token. */
async function api(method: string, path: string, key: string, bearer: string, build: string, body?: Json) {
  const res = await fetch(url + path, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${bearer}`, "Content-Type": "application/json", "x-app-build": build },
    body: body && JSON.stringify(body),
  });
  const raw = await res.text();
  // deno-lint-ignore no-explicit-any
  const data: any = raw ? JSON.parse(raw) : null;
  return { ok: res.ok, status: res.status, data };
}

/** Sign-in names are addresses at a reserved domain, so no message can ever be sent to them. */
const address = (username: string, slug: string) => `${username}@${slug}.axialkitchen.invalid`;

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const uuid = (v: unknown) => {
  const s = text(v);
  if (!/^[0-9a-f-]{36}$/i.test(s)) throw new Refusal("err.missing");
  return s;
};
function password(v: unknown): string {
  if (typeof v !== "string" || v.length < 8 || new TextEncoder().encode(v).length > 72) throw new Refusal("err.password");
  return v;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "err.unknown" });

  const build = req.headers.get("x-app-build") ?? "";

  async function rpc(name: string, args: Json, token?: string) {
    const { ok, status, data } = await api("POST", `/rest/v1/rpc/${name}`, token ? publicKey : serviceKey, token ?? serviceKey, build, args);
    if (ok) return data;
    if (String(data?.message).startsWith("err.")) throw new Refusal(data.message, data.details ?? null);
    throw new Error(`${name}: ${status} ${data?.message}`);
  }
  const users = (method: string, id: string, body?: Json) =>
    api(method, `/auth/v1/admin/users${id && `/${id}`}`, serviceKey, serviceKey, build, body);

  async function createUser(email: string, pass: string): Promise<string> {
    const { ok, status, data } = await users("POST", "", { email, password: pass, email_confirm: true });
    if (ok) return data.id;
    if (data?.error_code === "email_exists") throw new Refusal("err.username_taken");
    if (data?.error_code === "weak_password") throw new Refusal("err.password");
    throw new Error(`create user: ${status} ${data?.msg}`);
  }

  /** Runs `then` for a new sign-in and removes the sign-in again if it fails. */
  async function withUser<T>(email: string, pass: string, then: (id: string) => Promise<T>): Promise<T> {
    const id = await createUser(email, pass);
    try {
      return await then(id);
    } catch (e) {
      const gone = await users("DELETE", id);
      if (!gone.ok) console.error("could not remove unused sign-in", id, gone.status);
      throw e;
    }
  }

  try {
    const body = await req.json().catch(() => ({}));

    if (body.action === "check_code") {
      return reply(200, { days: await rpc("svc_check_code", { p_code: text(body.code) }) });
    }

    if (body.action === "redeem") {
      const company = {
        p_slug: text(body.slug).toLowerCase(),
        p_name: text(body.company),
        p_username: text(body.username).toLowerCase(),
        p_full_name: text(body.full_name),
      };
      const pass = password(body.password);
      await rpc("svc_check_code", { p_code: text(body.code) });
      await rpc("svc_check_company", company);
      await withUser(address(company.p_username, company.p_slug), pass, (id) =>
        rpc("svc_redeem", { p_code: text(body.code), p_user: id, ...company }));
      return reply(200, { ok: true });
    }

    // From here on the caller must be signed in; the database decides what they may do.
    const authorization = req.headers.get("authorization") ?? "";
    const token = authorization.replace(/^Bearer /i, "");
    const who = token && await api("GET", "/auth/v1/user", publicKey, token, build);
    if (!who || !who.ok) throw new Refusal("err.signin");
    const actor: string = who.data.id;

    if (body.action === "add_member") {
      const company = uuid(body.company);
      const member = {
        p_username: text(body.username).toLowerCase(),
        p_full_name: text(body.full_name),
        p_role: text(body.role),
        p_perms: body.perms ?? {},
      };
      const pass = password(body.password);
      await rpc("can_add_member", { p_company: company, ...member }, token);
      const slug = await rpc("svc_slug", { p_company: company });
      await withUser(address(member.p_username, slug), pass, (id) =>
        rpc("svc_add_member", { p_actor: actor, p_company: company, p_user: id, ...member }));
      return reply(200, { ok: true });
    }

    if (body.action === "set_password") {
      const member = uuid(body.member);
      const pass = password(body.password);
      await rpc("can_set_password", { p_company: uuid(body.company), p_member: member }, token);
      const { ok, status, data } = await users("PUT", member, { password: pass });
      if (data?.error_code === "weak_password") throw new Refusal("err.password");
      if (!ok) throw new Error(`set password: ${status} ${data?.msg}`);
      await rpc("svc_password_changed", { p_actor: actor, p_member: member });
      return reply(200, { ok: true });
    }

    throw new Refusal("err.unknown");
  } catch (e) {
    if (e instanceof Refusal) return reply(400, { error: e.key, detail: e.detail });
    console.error(e);
    return reply(500, { error: "err.unknown" });
  }
});
