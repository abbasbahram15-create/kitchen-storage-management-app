import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { day, key, makeAdmin, makeCompany, rpc, sql } from "./helpers";

let admin: Awaited<ReturnType<typeof makeAdmin>>;
let co: Awaited<ReturnType<typeof makeCompany>>;
beforeAll(async () => { admin = await makeAdmin(); });
beforeEach(async () => { co = await makeCompany(admin.c); });
const usages = () => rpc<any[]>(co.manager, "list_usages", { p_company: co.id, p_from: day(-30), p_to: day() });

describe("stock", () => {
  it("shows received minus used", async () => {
    await co.receive("Rice", 50, 100);
    await co.receive("Rice", 25.5, 60);
    await co.use([["Rice", 10.25]]);
    expect(await co.item("Rice")).toMatchObject({ received: 75.5, used: 10.25, left: 65.25 });
  });
  it("treats different spellings of one item as one item", async () => {
    for (const name of ["أرز بسمتي", "ارز  بسمتى", " أَرز بسمتي "]) await co.receive(name, 1, 1);
    for (const name of ["Olive Oil", "olive  oil"]) await co.receive(name, 1, 1);
    expect(await co.items()).toHaveLength(2);
  });
  it("keeps one unit per item", async () => {
    await co.receive("Eggs", 30, 5, day(), "piece");
    expect(await key(co.receive("eggs", 2, 5, day(), "kg"))).toBe("err.item_unit");
  });
  it("refuses to use more than there is, and saves none of the dish", async () => {
    await co.receive("Rice", 5, 10);
    await co.receive("Meat", 5, 50);
    expect(await key(co.use([["Rice", 1], ["Meat", 5.001]]))).toBe("err.stock");
    expect((await co.item("Rice")).left).toBe(5);
    expect(await key(co.use([["Rice", 3], ["Rice", 3]]))).toBe("err.stock"); // same item twice in one dish
  });
  it("lets only one of two cooks have the last of it", async () => {
    await co.receive("Rice", 10, 10);
    await co.receive("Meat", 10, 10);
    const got = await Promise.all([[["Rice", 6], ["Meat", 6]], [["Meat", 6], ["Rice", 6]], [["Rice", 6]]].map((l) => key(co.use(l as any))));
    expect(got.filter((g) => g === "allowed")).toHaveLength(1);
    expect((await co.item("Rice")).left).toBe(4);
  });
  it("will not let a delivery be cut below what was already used", async () => {
    const r = await co.receive("Rice", 10, 10);
    await co.use([["Rice", 8]]);
    const { id } = await co.item("Rice");
    expect(await key(rpc(co.manager, "delete_receipt", { p_company: co.id, p_id: r }))).toBe("err.stock");
    const edit = (q: number) => rpc(co.manager, "update_receipt", { p_company: co.id, p_id: r, p_item: id, p_qty: q, p_total: 10, p_on: day(), p_note: "" });
    expect(await key(edit(7))).toBe("err.stock");
    await edit(8);
    expect((await co.item("Rice")).left).toBe(0);
  });
  it("takes no number below zero anywhere, on the way in or in the tables", async () => {
    const co = await makeCompany(admin.c), on = day();
    await co.receive("Rice", 10, 10000); await co.use([["Rice", 2]]);
    const rice = await co.item("Rice"), one = (t: string) => sql(`select id from app.${t} where company_id = '${co.id}'`);
    await rpc(co.chef, "add_headcount", { p_company: co.id, p_on: on, p_meal: "dinner", p_customers: 5, p_employees: 0 });
    const delivery = { p_id: one("receipts"), p_item: rice.id, p_qty: 10, p_total: 10000, p_on: on, p_note: "" }, meal = { p_meal: "lunch", p_on: on }, people = { ...meal, p_customers: 5, p_employees: 5, p_contractors: [] };
    const before = JSON.stringify(await co.items());
    for (const bad of [-1, -0.0004, -1e9, "-Infinity"]) {
      const tries: [string, object, string][] = [
        ["add_receipt", { p_item: "Rice", p_unit: "kg", p_qty: bad, p_total: 5, p_on: on }, "err.amount"], ["add_receipt", { p_item: "Rice", p_unit: "kg", p_qty: 5, p_total: bad, p_on: on }, "err.cost"],
        ["update_receipt", { ...delivery, p_qty: bad }, "err.amount"], ["update_receipt", { ...delivery, p_total: bad }, "err.cost"],
        ["add_usage", { ...meal, p_dish: "X", p_lines: [{ item: rice.id, qty: bad }] }, "err.amount"], ["update_usage", { ...meal, p_id: one("usages"), p_item: rice.id, p_dish: "X", p_qty: bad }, "err.amount"],
        ["update_item", { p_id: rice.id, p_name: "Rice", p_unit: "kg", p_low: bad }, "err.amount"],
        ["add_headcount", { ...people, p_contractors: [{ name: "C", workers: bad }] }, "err.people"], ["update_headcount", { ...people, p_id: one("headcounts"), p_contractors: [{ name: "C", workers: bad }] }, "err.people"],
      ];
      if (bad === -1) for (const part of ["p_customers", "p_employees"]) tries.push(["add_headcount", { ...people, [part]: bad }, "err.people"], ["update_headcount", { ...people, p_id: one("headcounts"), [part]: bad }, "err.people"]);
      for (const [name, args, says] of tries) expect(await key(rpc(co.manager, name, { p_company: co.id, ...args })), `${name} ${JSON.stringify(args)}`).toBe(says);
    }
    for (const price of ["price_month", "price_year"]) expect(await key(rpc(admin.c, "admin_save_config", { p: { price_month: "100", price_year: "1000", [price]: "-5" } }))).toBe("err.cost");
    expect(JSON.stringify(await co.items())).toBe(before);
    // Even written straight into the tables.
    for (const [table, change] of [["receipts", "qty = -1"], ["receipts", "total_cost = -1"], ["usages", "qty = -1"], ["usages", "cost = -1"], ["items", "used_qty = received_qty + 1"], ["items", "avg_cost = -1"], ["items", "low_level = -1"], ["headcounts", "customers = -1"], ["headcounts", "employees = -1"]])
      expect(() => sql(`update app.${table} set ${change} where company_id = '${co.id}'`), `${table} ${change}`).toThrow(/check constraint/);
  });
  it("refuses empty, negative, huge and future entries", async () => {
    for (const q of [0, -1, 0.0001, 1e12]) expect(await key(co.receive("Rice", q, 1)), String(q)).toBe("err.amount");
    expect(await key(co.receive("Rice", 1, -1))).toBe("err.cost");
    expect(await key(co.receive("Rice", 1, 1, day(3)))).toBe("err.date");
    expect(await key(co.receive("Rice", 1, 1, "0026-12-28"))).toBe("err.year");
    const between = (p_from: string, p_to: string) => key(rpc(co.manager, "list_receipts", { p_company: co.id, p_from, p_to }));
    expect([await between(day(), day(-1)), await between(day(-401), day()), await between(day(-400), day())]).toEqual(["err.range_order", "err.range", "allowed"]);
    expect(await key(co.receive("  ", 1, 1))).toBe("err.item_name");
    expect(await key(co.receive("ًٌ", 1, 1))).toBe("err.item_name"); // only accent marks
    expect(await key(co.receive("Rice", 1, 1, day(), "box"))).toBe("err.unit");
  });
});

describe("cost of food", () => {
  it("uses the moving average at the time of cooking", async () => {
    await co.receive("Rice", 10, 10, day(-5)); // 1.00 each
    await co.use([["Rice", 5]], day(-4)); // costs 5
    await co.receive("Rice", 5, 15, day(-3)); // 5 left at 1.00 + 5 at 3.00 = 2.00
    await co.use([["Rice", 4]], day(-2)); // costs 8
    expect((await usages()).map((u) => u.cost)).toEqual([8, 5]);
    expect(await co.item("Rice")).toMatchObject({ left: 6, avg_cost: 2, value: 12 });
  });
  it("corrects later costs when the manager fixes a price", async () => {
    const r = await co.receive("Rice", 10, 100, day(-2)); // typed ten times too much
    await co.use([["Rice", 5]], day(-1));
    expect((await usages())[0].cost).toBe(50);
    const { id } = await co.item("Rice");
    await rpc(co.manager, "update_receipt", { p_company: co.id, p_id: r, p_item: id, p_qty: 10, p_total: 10, p_on: day(-2), p_note: "" });
    expect((await usages())[0].cost).toBe(5);
  });
  it("accounts for every coin: received equals used plus what is left", async () => {
    await co.receive("Rice", 7, 10, day(-9));
    await co.use([["Rice", 3]], day(-8));
    await co.receive("Rice", 11, 23.5, day(-7));
    await co.use([["Rice", 9.5]], day(-6));
    await co.receive("Rice", 3, 1, day(-6));
    const spent = (await usages()).reduce((s, u) => s + u.cost, 0);
    expect(spent + (await co.item("Rice")).value).toBeCloseTo(34.5, 2);
  });
  it("costs food dated before its delivery at that delivery's price, and loses no money", async () => {
    for (const [name, first, second, cost] of [["Lamb", 10, 50, 35], ["Oil", 50, 10, 55]] as const) {
      await co.receive(name, 10, first, day(-9)); await co.receive(name, 10, second, day(-6));
      await co.use([[name, 15]], day(-7)); // ten were there, five came later
      expect((await usages()).find((u) => u.item === name).cost, name).toBe(cost);
      expect((await co.item(name)).value + cost, name).toBeCloseTo(60, 4);
    }
    await co.receive("Salt", 3, 1, day(-1)); await co.use([["Salt", 2]], day(-5)); await co.use([["Salt", 1]], day(-5));
    expect((await usages()).filter((u) => u.item === "Salt").reduce((n, u) => n + u.cost, 0)).toBeCloseTo(1, 4);
  });
  it("keeps bought = used + left through any mix of late, early, changed and deleted entries", async () => {
    let seed = 7; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const receipts: string[] = []; let allowed = 0;
    await co.receive("A", 40, 33.33, day(-10)); await co.receive("B", 40, 7, day(-10));
    const ids = Object.fromEntries((await co.items()).map((i) => [i.name, i.id]));
    for (let n = 0; n < 70; n++) {
      const name = rnd(2) ? "A" : "B", on = day(-rnd(10)), qty = (rnd(9000) + 1) / 1000;
      const step = async () => {
        const kind = rnd(6), all = await usages(), u = all[rnd(all.length || 1)];
        if (kind < 2) receipts.push(await co.receive(name, qty, rnd(5000) / 100, on));
        else if (kind < 4) await co.use([[name, qty], [name === "A" ? "B" : "A", 0.5]], on);
        else if (kind === 4 && u) await rpc(co.manager, "update_usage", { p_company: co.id, p_id: u.id, p_item: ids[name], p_dish: "X", p_meal: "lunch", p_qty: qty, p_on: on, p_rev: u.rev });
        else if (receipts.length) await rpc(co.manager, "delete_receipt", { p_company: co.id, p_id: receipts.splice(rnd(receipts.length), 1)[0] });
      };
      const got = await key(step()); expect(["allowed", "err.stock"]).toContain(got); if (got === "allowed") allowed++;
    }
    expect(allowed).toBeGreaterThan(40);
    const off = sql(`select i.name, r.t, u.t, (i.received_qty - i.used_qty) * i.avg_cost from app.items i, lateral (select sum(total_cost) t from app.receipts where item_id = i.id) r,
      lateral (select coalesce(sum(cost), 0) t from app.usages where item_id = i.id) u where i.company_id = '${co.id}' and abs(r.t - u.t - (i.received_qty - i.used_qty) * i.avg_cost) > 0.0002`);
    expect(off).toBe("");
  });
  it("never prices anything below nothing when one cheap delivery pays for many earlier dishes", async () => {
    await co.receive("Ice", 9.001, 0.7);
    for (let n = 0; n < 9; n++) await co.use([["Ice", 1]], day(-1));
    expect((await co.item("Ice")).avg_cost).toBeGreaterThanOrEqual(0);
    await co.use([["Ice", 0.001]]);
    const costs = (await rpc<any[]>(co.manager, "list_usages", { p_company: co.id, p_from: day(-1), p_to: day() })).filter((u) => u.item === "Ice").map((u) => u.cost);
    expect(costs).toHaveLength(10);
    expect(Math.min(...costs)).toBeGreaterThanOrEqual(0);
    expect(costs.reduce((s, c) => s + c, 0)).toBeCloseTo(0.7, 4);
  });
  it("moves stock when the manager changes which item was used", async () => {
    await co.receive("Rice", 10, 10);
    await co.receive("Pasta", 10, 20);
    await co.use([["Rice", 4]]);
    const [u] = await usages();
    const { id } = await co.item("Pasta");
    await rpc(co.manager, "update_usage", { p_company: co.id, p_id: u.id, p_item: id, p_dish: "Pasta bake", p_meal: "dinner", p_qty: 3, p_on: day() });
    expect((await co.item("Rice")).left).toBe(10);
    expect((await co.item("Pasta")).left).toBe(7);
    expect((await usages())[0]).toMatchObject({ dish: "Pasta bake", meal: "dinner", cost: 6 });
  });
  it("leaves another person's dish of the same name alone", async () => {
    await co.receive("Rice", 50, 50);
    await co.use([["Rice", 5]]); await co.use([["Rice", 7]], day(), co.manager);
    const u = (await usages()).find((x) => x.qty === 7);
    await rpc(co.manager, "update_usage", { p_company: co.id, p_id: u.id, p_item: u.item_id, p_dish: "Stew", p_meal: "dinner", p_qty: 7, p_on: day(), p_rev: u.rev });
    expect((await usages()).map((x) => [x.qty, x.meal]).sort()).toEqual([[5, "lunch"], [7, "dinner"]]);
  });
  it("corrects the name, meal and date of the whole dish, and costs it again", async () => {
    await co.receive("Rice", 10, 10, day(-3)); await co.receive("Meat", 10, 50, day(-3)); await co.receive("Rice", 10, 30, day(-1));
    await co.use([["Rice", 4], ["Meat", 2]]);
    const [u] = (await usages()).filter((x) => x.item === "Meat");
    await rpc(co.manager, "update_usage", { p_company: co.id, p_id: u.id, p_item: u.item_id, p_dish: "Biryani", p_meal: "dinner", p_qty: 3, p_on: day(-2) });
    const now = await usages();
    expect(now.map((x) => [x.item, x.dish, x.meal, x.date, x.qty, x.cost])).toEqual([["Meat", "Biryani", "dinner", day(-2), 3, 15], ["Rice", "Biryani", "dinner", day(-2), 4, 4]]);
    expect((await rpc<any[]>(co.manager, "list_history", { p_company: co.id })).filter((h) => h.action === "usage.edit")).toHaveLength(2);
  });
});

describe("two people, weak Wi-Fi", () => {
  it("saves once when Save is pressed again after a lost reply", async () => {
    const id = randomUUID();
    const send = (o: object = {}) => rpc(co.storage, "add_receipt", { p_company: co.id, p_item: "Rice", p_unit: "kg", p_qty: 5, p_total: 5, p_on: day(), p_send: id, ...o });
    const both = await Promise.all([send(), send()]);
    expect(both[0]).toBe(both[1]); expect((await co.item("Rice")).received).toBe(5);
    expect(await key(send({ p_qty: 6 }))).toBe("err.sent_before");
    const { id: rice } = await co.item("Rice"), dish = { p_company: co.id, p_dish: "Rice", p_meal: "lunch", p_on: day(), p_lines: [{ item: rice, qty: 2 }], p_send: randomUUID() };
    expect(await rpc(co.chef, "add_usage", dish)).toBe(await rpc(co.chef, "add_usage", dish)); expect((await co.item("Rice")).used).toBe(2);
    const people = { p_company: co.id, p_on: day(), p_meal: "lunch", p_customers: 3, p_employees: 0, p_send: randomUUID() };
    expect(await rpc(co.chef, "add_headcount", people)).toBe(await rpc(co.chef, "add_headcount", people));
  });
  it("does not remember a save that was refused", async () => {
    const args = { p_company: co.id, p_dish: "Rice", p_meal: "lunch", p_on: day(), p_send: randomUUID() };
    await co.receive("Rice", 1, 1); const { id } = await co.item("Rice");
    expect(await key(rpc(co.chef, "add_usage", { ...args, p_lines: [{ item: id, qty: 2 }] }))).toBe("err.stock");
    expect(await key(rpc(co.chef, "add_usage", { ...args, p_lines: [{ item: id, qty: 1 }] }))).toBe("allowed");
  });
  it("refuses a correction typed over an older copy", async () => {
    await co.receive("Rice", 10, 100); await co.use([["Rice", 1]]);
    await rpc(co.chef, "add_headcount", { p_company: co.id, p_on: day(), p_meal: "lunch", p_customers: 3, p_employees: 0 });
    const range = { p_company: co.id, p_from: day(), p_to: day() };
    const [r] = await rpc<any[]>(co.manager, "list_receipts", range), [u] = await usages(), [h] = await rpc<any[]>(co.manager, "list_headcounts", range);
    const edits: [string, object][] = [
      ["update_receipt", { p_id: r.id, p_item: r.item_id, p_qty: 12, p_total: 120, p_on: day(), p_note: "", p_rev: r.rev }],
      ["update_usage", { p_id: u.id, p_item: u.item_id, p_dish: "Soup", p_meal: "lunch", p_qty: 2, p_on: day(), p_rev: u.rev }],
      ["update_headcount", { p_id: h.id, p_on: day(), p_meal: "lunch", p_customers: 4, p_employees: 0, p_contractors: [], p_rev: h.rev }],
    ];
    for (const [name, args] of edits) {
      expect(await key(rpc(co.manager, name, { p_company: co.id, ...args })), name).toBe("allowed");
      expect(await key(rpc(co.manager, name, { p_company: co.id, ...args })), name).toBe("err.changed");
    }
  });
  it("copes with everyone saving at once", async () => {
    await co.receive("Rice", 100, 100); await co.receive("Meat", 100, 300);
    await co.use([["Rice", 1], ["Meat", 1]]);
    const { id: rice } = await co.item("Rice"), { id: meat } = await co.item("Meat"), all = await usages();
    const jobs = Array.from({ length: 24 }, (_, n) => key(n % 4 === 0 ? co.receive("Rice", 1, 1) : n % 4 === 1 ? co.use([["Meat", 1], ["Rice", 1]]) : n % 4 === 2 ? co.use([["Rice", 1], ["Meat", 1]])
      : rpc(co.manager, "update_usage", { p_company: co.id, p_id: all[n % all.length].id, p_item: n % 8 === 3 ? rice : meat, p_dish: "X", p_meal: "lunch", p_qty: 1, p_on: day() })));
    expect(new Set(await Promise.all(jobs))).toEqual(new Set(["allowed"]));
    expect((await co.item("Rice")).received).toBe(106);
  });
});

it("asks before past amounts change from kilograms to pieces", async () => {
  await co.receive("Flour", 50, 100); const { id } = await co.item("Flour");
  const change = (o: object = {}) => key(rpc(co.manager, "update_item", { p_company: co.id, p_id: id, p_name: "Flour", p_unit: "piece", p_low: null, ...o }));
  expect(await change()).toBe("err.unit_used");
  expect(await change({ p_relabel: true })).toBe("allowed");
  expect(await co.item("Flour")).toMatchObject({ unit: "piece", left: 50 });
});

describe("people", () => {
  const add = (o: object = {}) => rpc<string>(co.chef, "add_headcount", { p_company: co.id, p_on: day(), p_meal: "lunch", p_customers: 40, p_employees: 12, p_contractors: [{ name: "Al Noor", workers: 25 }, { name: "Delta", workers: 8 }], ...o });
  const list = () => rpc<any[]>(co.manager, "list_headcounts", { p_company: co.id, p_from: day(-1), p_to: day() });
  it("keeps customers, employees and each contractor's workers", async () => {
    await add();
    expect((await list())[0]).toMatchObject({ customers: 40, employees: 12, contractors: [{ name: "Al Noor", workers: 25 }, { name: "Delta", workers: 8 }] });
    expect(await rpc(co.chef, "list_contractors", { p_company: co.id })).toEqual(["Al Noor", "Delta"]);
  });
  it("lets a manager's correction fix how a contractor is written, and not a chef's typing", async () => {
    await add({ p_contractors: [{ name: "al noor", workers: 5 }] }); await add({ p_meal: "dinner", p_contractors: [{ name: "AL NOOR", workers: 6 }] });
    expect(await rpc(co.chef, "list_contractors", { p_company: co.id })).toEqual(["al noor"]);
    const h = (await list()).find((x) => x.meal === "lunch"), dinner = (await list()).find((x) => x.meal === "dinner");
    await rpc(co.manager, "update_headcount", { p_company: co.id, p_id: h.id, p_on: h.date, p_meal: "lunch", p_customers: 40, p_employees: 12, p_contractors: [{ name: "Al Noor", workers: 5 }], p_rev: h.rev });
    expect((await list()).map((x) => x.contractors[0].name)).toEqual(["Al Noor", "Al Noor"]);
    // A form of another meal, opened before the correction, still holds the old name: it must not put that back.
    const save = (o: object) => rpc(co.manager, "update_headcount", { p_company: co.id, p_id: dinner.id, p_on: dinner.date, p_meal: "dinner", p_customers: 12, p_employees: 12, ...o });
    expect(await key(save({ p_contractors: dinner.contractors, p_rev: dinner.rev }))).toBe("err.changed");
    const now = (await list()).find((x) => x.meal === "dinner"); await save({ p_contractors: now.contractors, p_rev: now.rev });
    const lunch = (await list()).find((x) => x.meal === "lunch"); expect(lunch.rev, "nothing was renamed, so nothing else changed").toBe(h.rev + 1);
    expect((await rpc<any[]>(co.manager, "list_history", { p_company: co.id }))[1]).toMatchObject({ action: "people.edit", before: { contractors: [{ name: "al noor" }] }, after: { contractors: [{ name: "Al Noor" }] } });
  });
  it("takes each meal once a day, and saves nothing from a refused entry", async () => {
    await add();
    expect(await key(add())).toBe("err.meal_exists");
    expect(await key(add({ p_meal: "dinner", p_contractors: [{ name: "Delta", workers: 1 }, { name: "DELTA", workers: 2 }] }))).toBe("err.contractor_twice");
    expect(await key(add({ p_meal: "dinner", p_customers: 0, p_employees: 0, p_contractors: [] }))).toBe("err.people_none");
    expect(await key(add({ p_meal: "dinner", p_contractors: [{ name: "Delta", workers: 1.5 }] }))).toBe("err.people");
    expect(await list()).toHaveLength(1);
  });
  it("lets the manager correct it", async () => {
    const id = await add();
    await rpc(co.manager, "update_headcount", { p_company: co.id, p_id: id, p_on: day(), p_meal: "dinner", p_customers: 1, p_employees: 2, p_contractors: [{ name: "delta", workers: 3 }] });
    expect((await list())[0]).toMatchObject({ meal: "dinner", customers: 1, contractors: [{ name: "delta", workers: 3 }] });
    expect(await rpc(co.chef, "list_contractors", { p_company: co.id })).toEqual(["delta"]); // Al Noor is in no entry any more
  });
});

it("adds up the overview", async () => {
  await co.receive("Rice", 10, 20);
  await co.use([["Rice", 5]]);
  await rpc(co.chef, "add_headcount", { p_company: co.id, p_on: day(), p_meal: "lunch", p_customers: 3, p_employees: 1, p_contractors: [{ name: "Delta", workers: 1 }] });
  const r = await rpc(co.manager, "report", { p_company: co.id, p_from: day(-6), p_to: day() });
  expect(r).toMatchObject({ received: 20, used: 10, customers: 3, employees: 1, workers: 1, stock_value: 10, meals: { lunch: { people: 5, cost: 10 } }, contractors: [{ name: "Delta", workers: 1 }], top_items: [{ item: "Rice", qty: 5, cost: 10 }] });
  expect(r.days).toHaveLength(7);
  expect(r.days[6]).toEqual({ d: day(), received: 20, used: 10, breakfast: 0, lunch: 5, dinner: 0 });
});
