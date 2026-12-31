import { beforeAll, describe, expect, it } from "vitest";
import { PASS, account, client, day, inDays, key, makeAdmin, makeCode, makeCompany, rpc, signIn, sql, unique } from "./helpers";

let admin: Awaited<ReturnType<typeof makeAdmin>>;
beforeAll(async () => { admin = await makeAdmin(); });

const redeem = (code: string, slug = unique("lc")) =>
  account({ action: "redeem", code, slug, company: "مطبخ بغداد", username: "boss", full_name: "Boss", password: PASS, currency: "IQD" });

describe("codes", () => {
  it("makes many codes that are all different and readable", async () => {
    const made = await rpc<any[]>(admin.c, "admin_create_codes", { p_count: 100, p_days: 30, p_redeem_by: inDays(3), p_note: "" });
    expect(new Set(made.map((k) => k.code)).size).toBe(100);
    for (const k of made) expect(k.code).toMatch(/^([2-9A-HJ-NP-Z]{4}-){3}[2-9A-HJ-NP-Z]{4}$/);
  });
  it("opens a company for exactly the bought days, however the code is typed", async () => {
    const slug = unique("lc");
    const code = await makeCode(admin.c, 30);
    await redeem(` ${code.toLowerCase().replaceAll("-", " ")} `, slug);
    const me = await rpc(await signIn("boss", slug), "me");
    expect(me.company).toMatchObject({ name: "مطبخ بغداد", currency: "IQD", status: "active" });
    expect((Date.parse(me.company.expires_at) - Date.now()) / 864e5).toBeCloseTo(30, 1);
  });
  it("works once, even when two people race", async () => {
    const code = await makeCode(admin.c);
    const slugs = [unique("race"), unique("race"), unique("race")];
    const got = await Promise.all(slugs.map((s) => key(redeem(code, s))));
    expect(got.sort()).toEqual(["allowed", "err.code_used", "err.code_used"]);
    // The losers leave no half-made sign-in behind.
    expect(sql(`select count(*) from auth.users where email in (${slugs.map((s) => `'boss@${s}.axialkitchen.invalid'`)})`)).toBe("1");
  });
  it("refuses a company ID that is taken, and the code stays usable", async () => {
    const slug = unique("lc");
    await redeem(await makeCode(admin.c), slug);
    const code = await makeCode(admin.c);
    expect(await key(redeem(code, slug))).toBe("err.slug_taken");
    await redeem(code);
  });
  it("refuses wrong, cancelled and out-of-date codes", async () => {
    expect(await key(redeem("ABCD-ABCD-ABCD-ABCD"))).toBe("err.code");
    const [k] = await rpc<any[]>(admin.c, "admin_create_codes", { p_count: 1, p_days: 30, p_redeem_by: inDays(1), p_note: "" });
    await rpc(admin.c, "admin_cancel_code", { p_id: k.id });
    expect(await key(redeem(k.code))).toBe("err.code");
    const old = await makeCode(admin.c);
    sql(`update app.license_codes set redeem_by = now() - interval '1 minute' where code = '${old.replaceAll("-", "")}'`);
    expect(await key(redeem(old))).toBe("err.code_expired");
  });
});

describe("expiry", () => {
  it("shuts everyone out when time runs out, keeps the data, and a renewal brings it back", async () => {
    const co = await makeCompany(admin.c);
    await co.receive("Rice", 50, 100);
    sql(`update app.companies set expires_at = now() - interval '1 second' where id = '${co.id}'`);
    for (const who of [co.manager, co.chef, co.storage]) expect(await key(rpc(who, "list_items", { p_company: co.id }))).toBe("err.expired");
    expect(await key(co.receive("Rice", 1, 1))).toBe("err.expired");
    expect((await rpc(co.manager, "me")).company.status).toBe("expired");
    await rpc(co.chef, "help_send", { p_body: "Please renew" }); // help still works
    expect(await key(rpc(co.chef, "renew_with_code", { p_code: await makeCode(admin.c) }))).toBe("err.forbidden");
    await rpc(co.manager, "renew_with_code", { p_code: await makeCode(admin.c, 365) });
    expect((await co.item("Rice")).left).toBe(50);
    expect((Date.parse((await rpc(co.manager, "me")).company.expires_at) - Date.now()) / 864e5).toBeCloseTo(365, 1);
  });
  it("adds renewed days to the time left", async () => {
    const co = await makeCompany(admin.c);
    await rpc(admin.c, "admin_update_company", { p_company: co.id, p_add_days: 30, p_locked: null, p_note: null });
    expect((Date.parse((await rpc(co.manager, "me")).company.expires_at) - Date.now()) / 864e5).toBeCloseTo(60, 1);
  });
  it("renews once when the reply is lost and the same code is sent again", async () => {
    const co = await makeCompany(admin.c), other = await makeCompany(admin.c);
    const p_code = await makeCode(admin.c, 30);
    const until = await rpc<string>(co.manager, "renew_with_code", { p_code });
    expect(await rpc(co.manager, "renew_with_code", { p_code })).toBe(until);
    expect((Date.parse(until) - Date.now()) / 864e5).toBeCloseTo(60, 1);
    expect(await key(rpc(other.manager, "renew_with_code", { p_code }))).toBe("err.code_used");
    sql(`update app.license_codes set redeemed_at = now() - interval '2 hours' where company_id = '${co.id}'`);
    expect(await key(rpc(co.manager, "renew_with_code", { p_code }))).toBe("err.code_used");
  });
  it("lets the owner add days while the kitchen is saving", async () => {
    const co = await makeCompany(admin.c);
    for (let round = 0; round < 12; round++) {
      sql(`insert into app.sent (company_id, id, body, at) values ('${co.id}', gen_random_uuid(), '[]', now() - interval '4 days')`);
      const got = await Promise.all([
        key(rpc(admin.c, "admin_update_company", { p_company: co.id, p_add_days: 1, p_locked: null, p_note: null, p_send: crypto.randomUUID() })),
        key(rpc(co.storage, "add_receipt", { p_company: co.id, p_item: "Rice", p_unit: "kg", p_qty: 1, p_total: 1, p_on: day(), p_send: crypto.randomUUID() })),
        key(rpc(co.storage, "help_send", { p_body: `Hello ${round}`, p_send: crypto.randomUUID() })),
      ]);
      expect(got).toEqual(["allowed", "allowed", "allowed"]);
    }
  });
  it("lets the owner take back days added by mistake", async () => {
    const co = await makeCompany(admin.c);
    const add = (p_add_days: number) => rpc(admin.c, "admin_update_company", { p_company: co.id, p_add_days, p_locked: null, p_note: null });
    await add(365); await add(-365);
    expect((Date.parse((await rpc(co.manager, "me")).company.expires_at) - Date.now()) / 864e5).toBeCloseTo(30, 1);
    expect((await rpc<any[]>(co.manager, "list_history", { p_company: co.id }))[0].action).toBe("licence.shorten");
    expect(await key(add(-99999))).toBe("err.days");
  });
  it("lets the owner lock a company, and a code cannot undo that", async () => {
    const co = await makeCompany(admin.c);
    await rpc(admin.c, "admin_update_company", { p_company: co.id, p_add_days: 0, p_locked: true, p_note: null });
    expect(await key(co.items())).toBe("err.locked");
    expect(await key(rpc(co.manager, "renew_with_code", { p_code: await makeCode(admin.c) }))).toBe("err.locked");
    await rpc(admin.c, "admin_update_company", { p_company: co.id, p_add_days: 0, p_locked: false, p_note: null });
    expect(await co.items()).toEqual([]);
  });
});

describe("owner", () => {
  it("can open and correct any company, and it is written down as support", async () => {
    const co = await makeCompany(admin.c);
    const r = await co.receive("Oil", 10, 30);
    const { id: item } = await co.item("Oil");
    await rpc(admin.c, "update_receipt", { p_company: co.id, p_id: r, p_item: item, p_qty: 12, p_total: 30, p_on: new Date().toISOString().slice(0, 10), p_note: "" });
    const [h] = await rpc<any[]>(co.manager, "list_history", { p_company: co.id });
    expect(h).toMatchObject({ action: "receipt.edit", by_support: true, before: { qty: 10 }, after: { qty: 12 } });
  });
  it("answers help messages, and each person sees only their own", async () => {
    const co = await makeCompany(admin.c);
    await rpc(co.chef, "help_send", { p_body: "How do I add a dish?" });
    const thread = (await rpc<any[]>(admin.c, "admin_threads")).find((t) => t.company_id === co.id);
    expect(thread).toMatchObject({ unread: 1, last_body: "How do I add a dish?" });
    await rpc(admin.c, "admin_reply", { p_member: thread.member_id, p_body: "Open Used" });
    expect((await rpc(co.chef, "me")).unread).toBe(1);
    expect(await rpc(co.chef, "help_list")).toHaveLength(2);
    expect((await rpc(co.chef, "me")).unread).toBe(0);
    expect(await rpc(co.storage, "help_list")).toHaveLength(0);
    // Sent again after a lost reply, a message arrives once, in both directions.
    const p_send = crypto.randomUUID(), back = crypto.randomUUID();
    for (let n = 0; n < 2; n++) await rpc(co.storage, "help_send", { p_body: "Hello", p_send });
    for (let n = 0; n < 2; n++) await rpc(admin.c, "admin_reply", { p_member: (await rpc(co.storage, "me")).member.id, p_body: "Hi", p_send: back });
    expect((await rpc<any[]>(co.storage, "help_list")).map((m) => m.body)).toEqual(["Hello", "Hi"]);
  });
  it("must use the authenticator once one is set up", async () => {
    const a = await makeAdmin();
    sql(`insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret) values (gen_random_uuid(), '${a.id}', 'phone', 'totp', 'verified', now(), now(), 'x')`);
    expect(await key(rpc(a.c, "admin_codes"))).toBe("err.forbidden");
    expect(await rpc(a.c, "me")).toMatchObject({ kind: "admin", verified: false });
  });
});

describe("update gate", () => {
  it("refuses an old build once a newer one is required", async () => {
    // Checked inside a rolled-back transaction so tests running alongside are not locked out.
    const co = await makeCompany(admin.c);
    const claims = Buffer.from((await co.chef.auth.getSession()).data.session!.access_token.split(".")[1], "base64url").toString();
    const call = (build: string) => sql(`begin; update app.config set min_build = 50;
      select set_config('request.headers', '{"x-app-build":"${build}"}', true), set_config('request.jwt.claims', '${claims}', true);
      set local role authenticated; select public.list_items('${co.id}'); rollback;`);
    expect(() => call("49")).toThrow(/err\.update/);
    expect(() => call("")).toThrow(/err\.update/);
    expect(call("50")).toContain("[]");
  });
  it("saves contact details and refuses bad ones", async () => {
    const now = await rpc(client(), "public_config");
    const save = (o: object) => rpc(admin.c, "admin_save_config", { p: { whatsapp: "", phone: "", email: "", notice: "", price_month: "100", price_year: "1000", ...o } });
    await save({ phone: "+964 770 000 0000", notice: "مرحباً" });
    expect(await rpc(client(), "public_config")).toMatchObject({ phone: "+964 770 000 0000", notice: "مرحباً" });
    expect(await key(save({ email: "not an email" }))).toBe("err.email");
    expect(await key(save({ whatsapp: "+964" }))).toBe("err.phone");
    expect(await key(save({ price_month: "free" }))).toBe("err.cost");
    await save(now);
  });
  it("shows prices and contact details before sign in", async () => {
    expect(await rpc(client(), "public_config")).toMatchObject({ price_month: 100, price_year: 1000 });
  });
});
