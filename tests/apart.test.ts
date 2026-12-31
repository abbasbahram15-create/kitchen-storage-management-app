import { beforeAll, describe, expect, it } from "vitest";
import { account, day, key, makeAdmin, makeCompany, rpc, sql } from "./helpers";

// Two kitchens that look the same from outside: the same item, dish, contractor and user names.
// Only the words "only-a" and "only-b" and the numbers tell them apart.
type Kitchen = Awaited<ReturnType<typeof makeCompany>>;
let a: Kitchen, b: Kitchen, admin: Awaited<ReturnType<typeof makeAdmin>>;
const range = { p_from: day(-3), p_to: day(1) };

async function work(co: Kitchen, mark: string, size: number) {
  const call = (who: "manager" | "chef" | "storage", name: string, args = {}) => rpc<any>(co[who], name, { p_company: co.id, ...args });
  await Promise.all(["Rice", "Oil"].map((p_item, n) => call("storage", "add_receipt", { p_item, p_unit: "kg", p_qty: 100 * size, p_total: 1000 * size * (n + 1), p_on: day(-1), p_note: mark })));
  const rice = await co.item("Rice");
  await Promise.all([
    call("chef", "add_usage", { p_dish: "Stew", p_meal: "lunch", p_on: day(-1), p_lines: [{ item: rice.id, qty: 10 * size }] }),
    call("chef", "add_headcount", { p_on: day(-1), p_meal: "lunch", p_customers: size, p_employees: 0, p_contractors: [{ name: "Al Noor", workers: size }, { name: mark, workers: 1 }] }),
    rpc(co.chef, "help_send", { p_body: mark }),
    call("manager", "update_company", { p_name: `Kitchen ${mark}` }),
  ]);
}
/** Everything a person can read, as text. */
const sees = async (co: Kitchen, who: any = co.manager) => JSON.stringify(await Promise.all([
  ...["list_items", "list_contractors", "list_members", "list_history"].map((n) => rpc(who, n, { p_company: co.id })),
  ...["list_receipts", "list_usages", "list_headcounts", "report"].map((n) => rpc(who, n, { p_company: co.id, ...range })),
]));
const tables = () => sql("select string_agg(table_name, ',') from information_schema.columns where table_schema = 'app' and column_name = 'company_id'").split(",");
/** The company's rows in every table, squeezed to one line. */
const rowsOf = (co: Kitchen) => sql(tables().map((t) => `select '${t}', md5(coalesce(string_agg(t::text, '|' order by t::text), '')) from app.${t} t where company_id = '${co.id}'`).join(" union all ") + " order by 1");

beforeAll(async () => {
  admin = await makeAdmin();
  [a, b] = await Promise.all([makeCompany(admin.c), makeCompany(admin.c)]);
  await Promise.all([work(a, "only-a", 1), work(b, "only-b", 7)]); // both at the same moment
});

describe("two kitchens", () => {
  it("each sees its own numbers, although every name is the same", async () => {
    for (const [co, size] of [[a, 1], [b, 7]] as const) {
      const rice = await co.item("Rice");
      expect([rice.received, rice.used, rice.left, rice.value]).toEqual([100 * size, 10 * size, 90 * size, 900 * size]);
      expect(await rpc(co.manager, "report", { p_company: co.id, ...range })).toMatchObject({ received: 3000 * size, used: 100 * size, customers: size, workers: size + 1, stock_value: 2900 * size });
    }
  });
  it("neither can read a word of the other", async () => {
    const ids = (co: Kitchen) => sql(["items", "receipts", "usages", "headcounts", "contractors", "members"].map((t) => `select id from app.${t} where company_id = '${co.id}'`).join(" union all ")).split("\n");
    for (const [co, other, mine, theirs] of [[a, b, "only-a", "only-b"], [b, a, "only-b", "only-a"]] as const) {
      const text = await sees(co) + JSON.stringify([await rpc(co.manager, "me"), await rpc(co.chef, "me"), await rpc(co.chef, "help_list"), await rpc(co.storage, "help_list")]);
      expect(text).toContain(mine);
      expect(text).not.toContain(theirs);
      for (const id of [other.id, other.slug, ...ids(other)]) expect(text).not.toContain(id);
    }
  });
  it("the owner looking into one kitchen sees that one only", async () => {
    expect(await sees(a, admin.c)).toBe(await sees(a));
    expect(await sees(a, admin.c)).not.toContain("only-b");
  });
  it("nobody can change, delete or use the other's records, whichever kitchen they claim to be in", async () => {
    const one = (t: string) => sql(`select id from app.${t} where company_id = '${b.id}' limit 1`);
    const [item, receipt, usage, people, member] = ["items", "receipts", "usages", "headcounts", "members"].map(one);
    const own = await a.item("Rice"), ownReceipt = sql(`select id from app.receipts where company_id = '${a.id}' limit 1`), ownUsage = sql(`select id from app.usages where company_id = '${a.id}' limit 1`);
    const delivery = { p_qty: 1, p_total: 1, p_on: day(), p_note: "" }, meal = { p_dish: "X", p_meal: "lunch", p_qty: 1, p_on: day() };
    const tries: Record<string, Record<string, unknown>[]> = {
      update_receipt: [{ p_id: receipt, p_item: item, ...delivery }, { p_id: receipt, p_item: own.id, ...delivery }, { p_id: ownReceipt, p_item: item, ...delivery }],
      update_usage: [{ p_id: usage, p_item: item, ...meal }, { p_id: usage, p_item: own.id, ...meal }, { p_id: ownUsage, p_item: item, ...meal }],
      add_usage: [{ p_dish: "X", p_meal: "lunch", p_on: day(), p_lines: [{ item: own.id, qty: 1 }, { item, qty: 1 }] }],
      update_headcount: [{ p_id: people, p_on: day(), p_meal: "lunch", p_customers: 1, p_employees: 0, p_contractors: [] }],
      update_item: [{ p_id: item, p_name: "X", p_unit: "kg", p_low: null }],
      update_member: [{ p_id: member, p_full_name: "X", p_role: "chef", p_perms: {}, p_active: false }],
      delete_receipt: [{ p_id: receipt }], delete_usage: [{ p_id: usage }], delete_headcount: [{ p_id: people }], delete_item: [{ p_id: item }],
      can_set_password: [{ p_member: member }],
    };
    // Every function that is given a record, so a new one cannot be forgotten here.
    expect(sql("select string_agg(proname, ',') from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', oid, 'execute') and 'p_company' = any (proargnames) and proargnames && array['p_id', 'p_item', 'p_member', 'p_lines'] and not (proname = 'add_receipt')").split(",").sort()).toEqual(Object.keys(tries).sort());
    const before = [rowsOf(a), rowsOf(b)];
    for (const [name, list] of Object.entries(tries)) for (const args of list) {
      expect(await key(rpc(a.manager, name, { p_company: a.id, ...args })), name).toBe("err.missing");
      expect(await key(rpc(a.manager, name, { p_company: b.id, ...args })), name).toBe("err.forbidden");
    }
    expect(await key(account({ action: "set_password", company: a.id, member, password: "stolen-pass-1" }, a.manager))).toBe("err.missing");
    expect([rowsOf(a), rowsOf(b)]).toEqual(before);
  });
  it("a busy day in one leaves every row of the other as it was", async () => {
    const before = rowsOf(b), rice = await a.item("Rice");
    const call = (name: string, args: object) => rpc<any>(a.manager, name, { p_company: a.id, ...args });
    const id = await a.receive("Rice", 5, 5000);
    await call("update_receipt", { p_id: id, p_item: rice.id, p_qty: 6, p_total: 1, p_on: day(), p_note: "" });
    await call("delete_receipt", { p_id: id });
    await call("update_item", { p_id: rice.id, p_name: "Rice", p_unit: "kg", p_low: 5 });
    const [people] = await call("list_headcounts", range);
    await call("update_headcount", { p_id: people.id, p_on: people.date, p_meal: people.meal, p_customers: 3, p_employees: 3, p_contractors: [{ name: "Al Noor", workers: 9 }] });
    await call("delete_headcount", { p_id: people.id });
    const chef = (await call("list_members", {})).find((m: any) => m.username === "chef");
    await call("update_member", { p_id: chef.id, p_full_name: "chef", p_role: "chef", p_perms: {}, p_active: false });
    expect(rowsOf(b)).toBe(before);
  });
});

it("gives away nothing about how busy the other kitchen is", async () => {
  await rpc(a.manager, "help_send", { p_body: "Hello" });
  const ids = [...await rpc<any[]>(a.manager, "list_history", { p_company: a.id }), ...await rpc<any[]>(a.manager, "help_list")];
  expect(ids.length).toBeGreaterThan(1);
  for (const row of ids) { expect(row.id).toMatch(/^[0-9a-f]{8}-/); expect(Object.keys(row)).not.toContain("seq"); }
  // A number that counts for everybody would show up here again.
  expect(sql(`select string_agg(table_name || '.' || column_name, ', ' order by table_name) from information_schema.columns where table_schema = 'app' and (is_identity = 'YES' or column_default like 'nextval%')`)).toBe("help_messages.seq, history.seq");
});
it("pages through the history of one kitchen only", async () => {
  const [mine] = await rpc<any[]>(a.manager, "list_history", { p_company: a.id }), [theirs] = await rpc<any[]>(b.manager, "list_history", { p_company: b.id });
  for (let i = 0; i < 55; i++) sql(`insert into app.history (company_id, by_name, by_support, action) values ('${a.id}', 'x', false, 'n${i}')`);
  const page = await rpc<any[]>(a.manager, "list_history", { p_company: a.id }), next = await rpc<any[]>(a.manager, "list_history", { p_company: a.id, p_before: page.at(-1).id });
  expect(page.map((h) => h.action)).toEqual(Array.from({ length: 50 }, (_, i) => `n${54 - i}`));
  expect(next.slice(0, 6).map((h) => h.action)).toEqual(["n4", "n3", "n2", "n1", "n0", mine.action]);
  expect(await rpc(a.manager, "list_history", { p_company: a.id, p_before: theirs.id })).toEqual([]);
});

describe("the tables themselves", () => {
  it("label every row with its company", () => {
    const all = sql("select string_agg(tablename, ',') from pg_tables where schemaname = 'app'").split(",");
    expect(all.filter((t) => !tables().includes(t)).sort()).toEqual(["companies", "config", "platform_admins", "release"]);
  });
  it("cannot tie a row of one company to a row of another, even if a function had a mistake", () => {
    // Every link between two labelled tables must carry the label too.
    expect(sql(`select string_agg(c.conrelid::regclass || '.' || c.conname, ', ') from pg_constraint c
      join pg_attribute x on x.attrelid = c.conrelid and x.attname = 'company_id' join pg_attribute y on y.attrelid = c.confrelid and y.attname = 'company_id'
      where c.contype = 'f' and c.connamespace = 'app'::regnamespace and not (x.attnum = any (c.conkey) and y.attnum = any (c.confkey))`)).toBe("");
    const item = sql(`select id from app.items where company_id = '${b.id}' limit 1`);
    expect(() => sql(`insert into app.receipts (company_id, item_id, qty, total_cost, received_on, by_id, by_name) values ('${a.id}', '${item}', 1, 1, current_date, gen_random_uuid(), 'x')`)).toThrow(/foreign key/);
    expect(() => sql(`update app.items set company_id = '${a.id}', name = 'moved' where id = (select item_id from app.receipts where company_id = '${b.id}' limit 1)`)).toThrow(/foreign key/);
  });
});
