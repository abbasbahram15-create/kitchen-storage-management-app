import { beforeAll, describe, expect, it } from "vitest";
import { PASS, PUBLIC_KEY, URL, account, client, day, key, makeAdmin, makeCompany, rpc, signIn, sql } from "./helpers";

type Company = Awaited<ReturnType<typeof makeCompany>>;
let admin: Awaited<ReturnType<typeof makeAdmin>>;
let co: Company, other: Company;
beforeAll(async () => {
  admin = await makeAdmin();
  [co, other] = await Promise.all([makeCompany(admin.c), makeCompany(admin.c)]);
  await co.receive("Rice", 100, 200);
});

const anyId = "00000000-0000-0000-0000-000000000001";
/** Every function a client can reach, with arguments valid enough to get past parsing. */
const calls: Record<string, Record<string, unknown>> = {
  list_items: {}, list_receipts: { p_from: day(-1), p_to: day() }, list_usages: { p_from: day(-1), p_to: day() },
  list_headcounts: { p_from: day(-1), p_to: day() }, list_contractors: {}, report: { p_from: day(-1), p_to: day() },
  list_history: {}, list_members: {},
  add_receipt: { p_item: "X", p_unit: "kg", p_qty: 1, p_total: 1, p_on: day() },
  add_usage: { p_dish: "X", p_meal: "lunch", p_on: day(), p_lines: [{ item: anyId, qty: 1 }] },
  add_headcount: { p_on: day(-400), p_meal: "lunch", p_customers: 1, p_employees: 0 },
  update_receipt: { p_id: anyId, p_item: anyId, p_qty: 1, p_total: 1, p_on: day(), p_note: "" }, delete_receipt: { p_id: anyId },
  update_usage: { p_id: anyId, p_item: anyId, p_dish: "X", p_meal: "lunch", p_qty: 1, p_on: day() }, delete_usage: { p_id: anyId },
  update_headcount: { p_id: anyId, p_on: day(), p_meal: "lunch", p_customers: 1, p_employees: 0, p_contractors: [] }, delete_headcount: { p_id: anyId },
  update_item: { p_id: anyId, p_name: "X", p_unit: "kg", p_low: null }, delete_item: { p_id: anyId },
  update_member: { p_id: anyId, p_full_name: "X", p_role: "chef", p_perms: {}, p_active: true },
  update_company: { p_name: "X" },
  can_add_member: { p_username: "abc", p_full_name: "X", p_role: "chef", p_perms: {} }, can_set_password: { p_member: anyId },
};
const adminCalls: Record<string, Record<string, unknown>> = {
  admin_companies: {}, admin_codes: {}, admin_threads: {}, admin_thread: { p_member: anyId }, admin_reply: { p_member: anyId, p_body: "x" },
  admin_create_codes: { p_count: 1, p_days: 30, p_redeem_by: "2099-01-01", p_note: "" }, admin_cancel_code: { p_id: anyId },
  admin_update_company: { p_company: anyId, p_add_days: 9, p_locked: false, p_note: "" }, admin_save_config: { p: {} },
};
const chefMay = ["list_items", "list_usages", "add_usage", "list_headcounts", "list_contractors", "add_headcount"];
const storageMay = ["list_items", "list_receipts", "add_receipt"];

describe("who can call what", () => {
  it("covers every function that exists", () => {
    const names = sql("select string_agg(proname, ',') from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', oid, 'execute')").split(",");
    const known = [...Object.keys(calls), ...Object.keys(adminCalls), "me", "public_config", "help_list", "help_send", "renew_with_code"];
    expect(names.sort()).toEqual(known.sort());
  });
  it("gives strangers only the public prices", () => {
    expect(sql("select string_agg(proname, ',') from pg_proc where pronamespace in ('public'::regnamespace, 'app'::regnamespace) and has_function_privilege('anon', oid, 'execute')").split(",").sort()).toEqual(["may_upload", "public_config"]); // the first is a rule of the code store, not callable: see release.test.ts
  });
  it("exposes no table", async () => {
    expect(sql("select count(*) from pg_class c, unnest(array['anon','authenticated','service_role']) r where relnamespace = 'app'::regnamespace and relkind in ('r','v') and has_table_privilege(r, c.oid, 'select,insert,update,delete')")).toBe("0");
    const { error } = await co.manager.schema("app" as never).from("companies").select("*");
    expect(error).toBeTruthy();
  });
  it("keeps the service functions away from signed-in people", async () => {
    const { error } = await co.manager.rpc("svc_redeem", { p_code: "x", p_user: anyId, p_slug: "x", p_name: "x", p_username: "x", p_full_name: "x" });
    expect(error?.code).toBe("42501");
  });
  it("limits the chef to food used, people and stock", async () => {
    for (const [name, args] of Object.entries(calls)) {
      const got = await key(rpc(co.chef, name, { p_company: co.id, ...args }));
      if (chefMay.includes(name)) expect(got, name).not.toBe("err.forbidden");
      else expect(got, name).toBe("err.forbidden");
    }
  });
  it("limits the storage keeper to deliveries and stock", async () => {
    for (const [name, args] of Object.entries(calls)) {
      const got = await key(rpc(co.storage, name, { p_company: co.id, ...args }));
      if (storageMay.includes(name)) expect(got, name).not.toBe("err.forbidden");
      else expect(got, name).toBe("err.forbidden");
    }
  });
  it("keeps companies apart and the owner's panel private", async () => {
    for (const [name, args] of Object.entries(calls)) expect(await key(rpc(other.manager, name, { p_company: co.id, ...args })), name).toBe("err.forbidden");
    for (const [name, args] of Object.entries(adminCalls)) expect(await key(rpc(co.manager, name, args)), name).toBe("err.forbidden");
  });
  it("refuses another company's records passed under your own company", async () => {
    const theirs = await other.receive("Flour", 5, 5);
    const { id: flour } = await other.item("Flour");
    const { id: rice } = await co.item("Rice");
    expect(await key(rpc(co.manager, "delete_receipt", { p_company: co.id, p_id: theirs }))).toBe("err.missing");
    expect(await key(rpc(co.chef, "add_usage", { ...calls.add_usage, p_company: co.id, p_lines: [{ item: flour, qty: 1 }] }))).toBe("err.missing");
    const mine = await co.receive("Salt", 5, 5);
    expect(await key(rpc(co.manager, "update_receipt", { p_company: co.id, p_id: mine, p_item: flour, p_qty: 1, p_total: 1, p_on: day(), p_note: "" }))).toBe("err.missing");
    expect(rice).toBeTruthy();
  });
  it("never sends a chef any price", async () => {
    await co.use([["Rice", 2]]);
    const seen = JSON.stringify([await co.items(co.chef), await rpc(co.chef, "list_usages", { p_company: co.id, p_from: day(), p_to: day() })]);
    expect(seen).toContain("Rice");
    expect(seen).not.toMatch(/cost|total|value/);
  });
  it("gives a chef no hint of a price, however large the amount", async () => {
    await co.receive("Saffron", 1, 250000); const { id } = await co.item("Saffron");
    for (const qty of [2, 1e6, 39e7, 41e7, 999999999])
      expect(await key(rpc(co.chef, "add_usage", { p_company: co.id, p_dish: "X", p_meal: "lunch", p_on: day(), p_lines: [{ item: id, qty }] })), String(qty)).toBe("err.stock");
  });
  it("keeps new functions closed until someone opens them", () => {
    expect(sql("begin; create function public.zz() returns int language sql as 'select 1'; select has_function_privilege('anon', 'public.zz()', 'execute'), has_function_privilege('authenticated', 'public.zz()', 'execute'); rollback")).toBe("f|f");
  });
  it("lets nobody change the address they sign in with", async () => {
    const c = await makeCompany(admin.c);
    for (const who of [c.manager, c.chef]) {
      const token = (await who.auth.getSession()).data.session!.access_token;
      for (const change of [{ email: "thief@example.com" }, { phone: "+15555550100" }]) {
        const res = await fetch(`${URL}/auth/v1/user`, { method: "PUT", headers: { apikey: PUBLIC_KEY, authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(change) });
        expect(res.ok, JSON.stringify(change)).toBe(false);
      }
    }
    expect(sql(`select count(*) from auth.users u join app.members m on m.id = u.id where m.company_id = '${c.id}' and (u.email not like '%.invalid' or coalesce(u.email_change, '') <> '' or u.phone is not null)`)).toBe("0");
    expect((await c.chef.auth.updateUser({ password: "my-own-new-pass" })).error).toBeNull(); // their password is still theirs to change
  });
  it("does not let a stranger sign up", async () => {
    const res = await fetch(`${URL}/auth/v1/signup`, { method: "POST", headers: { apikey: PUBLIC_KEY, "content-type": "application/json" }, body: JSON.stringify({ email: "x@example.com", password: PASS }) });
    expect(res.ok).toBe(false);
  });
});

describe("users", () => {
  it("allows ten besides the manager, then stops, and a removed user frees a place", async () => {
    const c = await makeCompany(admin.c); // already has two
    const add = (i: number) => account({ action: "add_member", company: c.id, username: `user${i}`, full_name: `User ${i}`, role: "chef", password: PASS }, c.manager);
    for (let i = 0; i < 7; i++) await add(i);
    const race = await Promise.all([key(add(7)), key(add(8))]);
    expect(race.sort()).toEqual(["allowed", "err.seats"]);
    const list = await rpc<any[]>(c.manager, "list_members", { p_company: c.id });
    expect(list).toHaveLength(11);
    const chef = list.find((m) => m.username === "chef");
    await rpc(c.manager, "update_member", { p_company: c.id, p_id: chef.id, p_full_name: "chef", p_role: "chef", p_perms: {}, p_active: false });
    expect(await key(rpc(c.chef, "list_items", { p_company: c.id }))).toBe("err.signin"); // at once, not at next sign-in
    expect(sql(`select count(*) from auth.sessions where user_id = '${chef.id}'`)).toBe("0"); // so access given back later needs a new sign-in
    await add(9);
    expect(await key(rpc(c.manager, "update_member", { p_company: c.id, p_id: chef.id, p_full_name: "chef", p_role: "chef", p_perms: {}, p_active: true }))).toBe("err.seats");
  });
  it("gives a custom role exactly what the manager ticks", async () => {
    await account({ action: "add_member", company: co.id, username: "viewer", full_name: "V", role: "custom", perms: { received: 1, available: 1, prices: false }, password: PASS }, co.manager);
    const v = await signIn("viewer", co.slug);
    const rows = await rpc<any[]>(v, "list_receipts", { p_company: co.id, p_from: day(), p_to: day() });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]).not.toHaveProperty("total");
    expect(await key(rpc(v, "add_receipt", { p_company: co.id, ...calls.add_receipt }))).toBe("err.forbidden");
    expect(await key(rpc(v, "list_usages", { p_company: co.id, p_from: day(), p_to: day() }))).toBe("err.forbidden");
  });
  it("stops a chef, or another company, adding users or changing passwords", async () => {
    const add = { action: "add_member", company: co.id, username: "sneaky", full_name: "S", role: "custom", perms: { reports: 1 }, password: PASS };
    for (const who of [co.chef, other.manager]) expect(await key(account(add, who))).toBe("err.forbidden");
    expect(await key(account(add))).toBe("err.signin");
    const boss = (await rpc<any[]>(co.manager, "list_members", { p_company: co.id })).find((m) => m.role === "manager");
    for (const who of [co.chef, other.manager]) expect(await key(account({ action: "set_password", company: co.id, member: boss.id, password: "stolen-pass-1" }, who))).toBe("err.forbidden");
    expect(await key(account({ action: "set_password", company: other.id, member: boss.id, password: "stolen-pass-1" }, other.manager))).toBe("err.missing");
    expect(await key(account({ ...add, role: "manager" }, co.manager))).toBe("err.role");
  });
  it("lets the manager reset a password, which ends the old sessions", async () => {
    const chef = (await rpc<any[]>(co.manager, "list_members", { p_company: co.id })).find((m) => m.username === "chef");
    await account({ action: "set_password", company: co.id, member: chef.id, password: "new-password-1" }, co.manager);
    expect(await key(signIn("chef", co.slug))).toBe("err.login");
    await signIn("chef", co.slug, "new-password-1");
    expect(await key(rpc(co.chef, "list_items", { p_company: co.id }))).toBe("err.signin"); // a phone already signed in stops at once
    expect((await co.chef.auth.refreshSession()).error).toBeTruthy();
    expect(await key(account({ action: "set_password", company: co.id, member: chef.id, password: "short" }, co.manager))).toBe("err.password");
  });
  it("shows nothing to a signed-in person who belongs nowhere", async () => {
    const c = client();
    expect(await key(rpc(c, "me"))).not.toBe("allowed");
  });
});
