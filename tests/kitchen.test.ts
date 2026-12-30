import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { day, key, makeAdmin, makeCompany, rpc } from "./helpers";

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
  it("refuses empty, negative, huge and future entries", async () => {
    for (const q of [0, -1, 0.0001, 1e12]) expect(await key(co.receive("Rice", q, 1)), String(q)).toBe("err.amount");
    expect(await key(co.receive("Rice", 1, -1))).toBe("err.cost");
    expect(await key(co.receive("Rice", 1, 1, day(3)))).toBe("err.date");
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

describe("people", () => {
  const add = (o: object = {}) => rpc<string>(co.chef, "add_headcount", { p_company: co.id, p_on: day(), p_meal: "lunch", p_customers: 40, p_employees: 12, p_contractors: [{ name: "Al Noor", workers: 25 }, { name: "Delta", workers: 8 }], ...o });
  const list = () => rpc<any[]>(co.manager, "list_headcounts", { p_company: co.id, p_from: day(-1), p_to: day() });
  it("keeps customers, employees and each contractor's workers", async () => {
    await add();
    expect((await list())[0]).toMatchObject({ customers: 40, employees: 12, contractors: [{ name: "Al Noor", workers: 25 }, { name: "Delta", workers: 8 }] });
    expect(await rpc(co.chef, "list_contractors", { p_company: co.id })).toEqual(["Al Noor", "Delta"]);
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
    expect((await list())[0]).toMatchObject({ meal: "dinner", customers: 1, contractors: [{ name: "Delta", workers: 3 }] });
    expect(await rpc(co.chef, "list_contractors", { p_company: co.id })).toEqual(["Delta"]); // Al Noor is in no entry any more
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
