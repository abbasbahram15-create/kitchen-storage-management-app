/* The preview's stand-in for the server: the same rules as supabase/migrations, on sample data kept in this page
 * only. vite.config.ts puts this in place of @supabase/supabase-js, so every screen is the real one. */
import "./storage"; // before anything here keeps something
import { addDays, isoDay } from "../src/lib/tools";

type Row = Record<string, any>; // eslint-disable-line
const HOUR = 36e5, DAY = 24 * HOUR;
const id = () => crypto.randomUUID();
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const r3 = (n: number) => Math.round(n * 1e3) / 1e3, r4 = (n: number) => Math.round(n * 1e4) / 1e4;
const key = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
const copy = <T>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
class Fail extends Error { constructor(k: string, public vars: Row = {}) { super(`err.${k}`); } }
const fail = (k: string, vars?: Row): never => { throw new Fail(k, vars); };
const text = (v: any, max: number, k: string) => { const s = String(v ?? "").replace(/\s+/g, " ").trim(); return s && s.length <= max ? s : fail(k); };

export const PASSWORD = "sample-2026", FREE_CODE = "TRYK-TCHN-2345-6789";
const config: Row = { price_month: 100, price_year: 1000, whatsapp: "", phone: "+964 000 000 0000", email: "sales@example.com", notice: "", site: "https://kitchen.example.com", build: 1, folder: "", min_apk: 0, apk_url: "#android" };
const owner = { id: id(), email: "owner@example.com", name: "Owner" };
const passwords = new Map<string, string>([[owner.id, PASSWORD]]);
const companies: Row[] = [], members: Row[] = [], items: Row[] = [], receipts: Row[] = [], usages: Row[] = [], heads: Row[] = [], history: Row[] = [], help: Row[] = [], codes: Row[] = [];
const sent = new Map<string, { body: string; result: unknown }>();
let serial = 1, factors: Row[] = [];

// Who is calling ----------------------------------------------------------------
let session: Row | null = null;
const listeners = new Set<(event: string, s: Row | null) => void>();
const enter = (who: string | null) => {
  session = who ? { access_token: "sample", user: { id: who, email: mail(who) } } : null;
  if (who) localStorage.setItem("axialkitchen-session", "{}"); else localStorage.removeItem("axialkitchen-session"); // the app checks that it is there
};
const mail = (who: string) => { const m = members.find((x) => x.id === who); return m ? `${m.username}@${companies.find((c) => c.id === m.company_id)!.slug}.axialkitchen.invalid` : owner.email; };
const me = () => session?.user.id as string | undefined;
const isOwner = () => me() === owner.id;
const status = (c: Row) => (c.locked ? "locked" : Date.parse(c.expires_at) <= Date.now() ? "expired" : "active");
const FULL = { received: 2, used: 2, available: 1, customers: 2, reports: 1, prices: true };
const find = (list: Row[], x: string, company?: string) => list.find((r) => r.id === x && (!company || r.company_id === company)) ?? (fail("missing") as never);
const needOwner = () => { if (!isOwner()) fail("forbidden"); };

function guard(company: string, tab: string, level = 1): Row {
  if (!me()) fail("signin");
  if (isOwner()) { find(companies, company); return { id: null, name: owner.name, support: true, company, perms: FULL }; }
  const m = members.find((x) => x.id === me() && x.active) ?? (fail("signin") as never);
  if (m.company_id !== company) fail("forbidden");
  const s = status(find(companies, company));
  if (s !== "active") fail(s);
  const a = { id: m.id, name: m.full_name, support: false, company, perms: m.role === "manager" ? FULL : m.perms };
  if (m.role === "manager" || tab === "any") return a;
  const p = a.perms;
  if (!(tab === "items" ? p.available || p.used || p.received : tab !== "manager" && p[tab] >= level)) fail("forbidden");
  return a;
}
const record = (a: Row, action: string, before: Row | null, after: Row | null) =>
  history.push({ id: serial++, company_id: a.company, at: ago(0), by_name: a.name, by_support: a.support, action, before: copy(before), after: copy(after) });
function once<T>(company: string, send: string | undefined, body: unknown, run: () => T): T {
  const k = `${company} ${send}`, b = JSON.stringify(body), had = send && sent.get(k);
  if (had) return had.body === b ? (had.result as T) : fail("sent_before");
  const result = run();
  if (send) sent.set(k, { body: b, result });
  return result;
}

// Stock -------------------------------------------------------------------------
const inOrder = (a: Row, b: Row) => a.date.localeCompare(b.date) || a.k - b.k || a.at.localeCompare(b.at);
/** Checks that no more was used than received, then works out every cost again as a moving average. */
function settle(item: string) {
  const i = find(items, item);
  const got = r3(receipts.filter((r) => r.item_id === item).reduce((s, r) => s + r.qty, 0)), used = r3(usages.filter((u) => u.item_id === item).reduce((s, u) => s + u.qty, 0));
  if (used > got) fail("stock", { item: i.name, unit: i.unit, short: r3(used - got) });
  let q = 0, v = 0, avg = 0, top = 0;
  const owed: { u: Row; qty: number }[] = [];
  for (const e of [...receipts.filter((r) => r.item_id === item).map((r) => ({ ...r, k: 0, row: r }) as Row), ...usages.filter((u) => u.item_id === item).map((u) => ({ ...u, k: 1, row: u }) as Row)].sort(inOrder)) {
    if (e.k === 0) {
      let rest = e.qty, money = e.total;
      while (rest > 0 && owed.length) {
        const part = Math.min(rest, owed[0].qty), c = part === rest ? money : r4(money * part / rest);
        rest = r3(rest - part); money = r4(money - c); owed[0].qty = r3(owed[0].qty - part); owed[0].u.cost = r4(owed[0].u.cost + c);
        if (!owed[0].qty) owed.shift();
      }
      q = r3(q + rest); v = r4(v + money); avg = q > 0 ? v / q : e.total / e.qty; top = q;
    } else {
      const part = Math.min(q, e.qty), c = part === q ? v : r4(v * part / q);
      q = r3(q - part); v = r4(v - c); if (q > 0) avg = v / q;
      e.row.cost = c;
      if (part < e.qty) owed.push({ u: e.row, qty: r3(e.qty - part) });
    }
  }
  Object.assign(i, { received: got, used, avg_cost: avg, full: top });
}
/** Does a change and settles its items; when that is refused, everything is put back. */
function change<T>(run: () => { touched: string[]; result: T }): T {
  const before = [items, receipts, usages, history].map((l) => [l, copy(l)] as const);
  try { const { touched, result } = run(); [...new Set(touched)].forEach(settle); return result; } catch (e) { before.forEach(([l, old]) => l.splice(0, l.length, ...old)); throw e; }
}
const day = (d: string) => { if (!d) fail("date_empty"); if (d < "2000") fail("year"); if (d > addDays(isoDay(), 1)) fail("date"); };
const range = (p: Row) => { if (p.p_from > p.p_to) fail("range_order"); if (Date.parse(p.p_to) - Date.parse(p.p_from) > 400 * DAY) fail("range"); return (r: Row) => r.company_id === p.p_company && r.date >= p.p_from && r.date <= p.p_to; };
const amount = (n: any) => { if (!(r3(n) > 0) || n > 999999999) fail("amount"); return r3(n); };
const unit = (u: string) => { if (u !== "kg" && u !== "piece") fail("unit"); };
const meal = (m: string) => { if (!["breakfast", "lunch", "dinner"].includes(m)) fail("meal"); };
const newest = (a: Row, b: Row) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at);
const named = (r: Row) => { const i = find(items, r.item_id); return { item: i.name, unit: i.unit }; };
const receiptJson = (r: Row) => ({ ...named(r), qty: r.qty, total: r.total, date: r.date, note: r.note });
const usageJson = (u: Row) => ({ ...named(u), qty: u.qty, dish: u.dish, meal: u.meal, date: u.date });
const headJson = ({ company_id: _c, ...h }: Row) => h;
const memberJson = (m: Row) => ({ id: m.id, username: m.username, full_name: m.full_name, role: m.role, active: m.active, last_seen_at: m.last_seen_at, perms: m.perms });
const memberNote = (m: Row) => { const { id: _i, last_seen_at: _l, ...n } = memberJson(m); return n; };
function contractors(list: any): Row[] {
  const seen = new Set<string>();
  return (Array.isArray(list) ? list : fail("contractor")).map((c: Row) => {
    const name = text(c.name, 80, "contractor");
    if (!Number.isInteger(c.workers) || c.workers < 1) fail("people");
    if (seen.has(key(name))) fail("contractor_twice", { name });
    seen.add(key(name));
    return { name, workers: c.workers };
  }).sort((a: Row, b: Row) => a.name.localeCompare(b.name));
}
function people(p: Row) {
  for (const n of [p.p_customers, p.p_employees]) if (!Number.isInteger(n) || n < 0 || n > 1e6) fail("people");
  if (p.p_customers + p.p_employees === 0 && !p.p_contractors?.length) fail("people_none");
}
const ate = (h: Row) => h.customers + h.employees + h.contractors.reduce((s: number, c: Row) => s + c.workers, 0);
function rolePerms(role: string, given: Row): Row {
  if (role === "chef") return { received: 0, used: 2, available: 1, customers: 2, reports: 0, prices: false };
  if (role === "storage") return { received: 2, used: 0, available: 1, customers: 0, reports: 0, prices: true };
  if (role !== "custom") fail("role");
  const v: Row = { received: 0, used: 0, available: 0, customers: 0, reports: 0, prices: false, ...given };
  v.available = Math.min(v.available, 1); v.reports = Math.min(v.reports, 1);
  if (!(v.received + v.used + v.available + v.customers + v.reports)) fail("role_empty");
  if (v.reports === 1 || v.received === 2) v.prices = true;
  return v;
}
const seats = (company: string) => members.filter((m) => m.company_id === company && m.active && m.role !== "manager").length;

// Codes and messages --------------------------------------------------------------
const clean = (c: string) => String(c ?? "").replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).toUpperCase().replace(/[^A-Z0-9]/g, "");
const codeJson = (k: Row) => ({ id: k.id, code: k.code, days: k.days, redeem_by: k.redeem_by, note: k.note, created_at: k.created_at, redeemed_at: k.redeemed_at, company: companies.find((c) => c.id === k.company_id)?.name ?? null,
  status: k.redeemed_at ? "used" : k.revoked ? "cancelled" : Date.parse(k.redeem_by) <= Date.now() ? "expired" : "ready" });
function usable(code: string) {
  const k = codes.find((x) => clean(x.code) === clean(code));
  if (!k || k.revoked) return fail("code") as never;
  if (k.redeemed_at) fail("code_used");
  if (Date.parse(k.redeem_by) <= Date.now()) fail("code_expired");
  return k;
}
const later = (from: string, days: number) => new Date(Math.max(Date.parse(from), Date.now()) + days * DAY).toISOString();
const thread = (member: string) => help.filter((h) => h.member_id === member).map(({ id: n, from_support, body, at }) => ({ id: n, from_support, body, at }));
const says = (member: string, from_support: boolean, body: string, at = ago(0), read = false) =>
  help.push({ id: serial++, member_id: member, company_id: find(members, member).company_id, from_support, body, at, read });

// Every function the app calls -------------------------------------------------------
const api: Record<string, (p: any) => unknown> = {
  public_config: () => config,
  me() {
    if (isOwner()) return { kind: "admin", verified: true, config, unread: help.filter((h) => !h.from_support && !h.read).length };
    const m = members.find((x) => x.id === me() && x.active);
    if (!m) return me() ? { kind: "none" } : fail("signin");
    m.last_seen_at = ago(0);
    const c = find(companies, m.company_id);
    return { kind: "member", member: memberJson(m), config, unread: help.filter((h) => h.member_id === m.id && h.from_support && !h.read).length,
      company: { id: c.id, slug: c.slug, name: c.name, expires_at: c.expires_at, status: status(c) } };
  },
  list_items(p) {
    const { perms } = guard(p.p_company, "items");
    return items.filter((i) => i.company_id === p.p_company).sort((a, b) => a.name.localeCompare(b.name)).map((i) => ({
      id: i.id, name: i.name, unit: i.unit,
      ...((perms.available >= 1 || perms.used >= 2) && { low_level: i.low_level, received: i.received, used: i.used, left: r3(i.received - i.used), full: i.full }),
      ...(perms.prices && perms.available >= 1 && { avg_cost: r4(i.avg_cost), value: r3((i.received - i.used) * i.avg_cost) }),
    }));
  },
  update_item(p) {
    const a = guard(p.p_company, "manager"), i = find(items, p.p_id, p.p_company), used = [...receipts, ...usages].some((r) => r.item_id === i.id);
    unit(p.p_unit);
    if (p.p_unit !== i.unit && !p.p_relabel && used) fail("unit_used");
    if (p.p_low < 0) fail("amount");
    const name = text(p.p_name, 80, "item_name");
    if (items.some((x) => x !== i && x.company_id === i.company_id && key(x.name) === key(name))) fail("item_exists");
    const before = { item: i.name, unit: i.unit, low_level: i.low_level };
    Object.assign(i, { name, unit: p.p_unit, low_level: p.p_low });
    record(a, "item.edit", before, { item: name, unit: i.unit, low_level: i.low_level });
  },
  delete_item(p) {
    const a = guard(p.p_company, "manager"), i = find(items, p.p_id, p.p_company);
    if ([...receipts, ...usages].some((r) => r.item_id === i.id)) fail("item_in_use");
    items.splice(items.indexOf(i), 1);
    record(a, "item.delete", { item: i.name, unit: i.unit }, null);
  },
  add_receipt(p) {
    const a = guard(p.p_company, "received", 2), name = text(p.p_item, 80, "item_name");
    unit(p.p_unit); const qty = amount(p.p_qty); if (!(p.p_total >= 0)) fail("cost"); day(p.p_on);
    return once(p.p_company, p.p_send, ["receipt", p.p_item, p.p_unit, p.p_qty, p.p_total, p.p_on, p.p_note], () => change(() => {
      let i = items.find((x) => x.company_id === p.p_company && key(x.name) === key(name));
      if (!i) items.push(i = { id: id(), company_id: p.p_company, name, unit: p.p_unit, low_level: null, received: 0, used: 0, avg_cost: 0, full: 0 });
      if (i.unit !== p.p_unit) fail("item_unit", { item: i.name, unit: i.unit });
      const r = { id: id(), company_id: p.p_company, item_id: i.id, qty, total: r3(p.p_total), date: p.p_on, note: (p.p_note ?? "").trim(), by: a.name, at: ago(0), rev: 0 };
      receipts.push(r);
      return { touched: [i.id], result: r.id };
    }));
  },
  update_receipt(p) {
    const a = guard(p.p_company, "manager"), qty = amount(p.p_qty); day(p.p_on); if (!(p.p_total >= 0)) fail("cost");
    change(() => {
      const r = find(receipts, p.p_id, p.p_company), old = r.item_id, before = receiptJson(r);
      find(items, p.p_item, p.p_company); if (p.p_rev !== r.rev) fail("changed");
      Object.assign(r, { rev: r.rev + 1, item_id: p.p_item, qty, total: r3(p.p_total), date: p.p_on, note: (p.p_note ?? "").trim() });
      record(a, "receipt.edit", before, receiptJson(r));
      return { touched: [old, r.item_id], result: null };
    });
  },
  delete_receipt(p) {
    const a = guard(p.p_company, "manager");
    change(() => { const r = find(receipts, p.p_id, p.p_company); record(a, "receipt.delete", receiptJson(r), null); receipts.splice(receipts.indexOf(r), 1); return { touched: [r.item_id], result: null }; });
  },
  list_receipts(p) {
    const { perms } = guard(p.p_company, "received");
    return receipts.filter(range(p)).sort(newest).map(({ company_id: _c, total, ...r }) => ({ ...r, ...named(r), ...(perms.prices && { total, unit_cost: r4(total / r.qty) }) }));
  },
  add_usage(p) {
    const a = guard(p.p_company, "used", 2), dish = text(p.p_dish, 120, "dish");
    meal(p.p_meal); day(p.p_on); if (!p.p_lines?.length) fail("lines");
    return once(p.p_company, p.p_send, ["usage", p.p_dish, p.p_meal, p.p_on, p.p_lines], () => change(() => {
      const group = id(), at = ago(0);
      for (const l of p.p_lines) { find(items, l.item, p.p_company); usages.push({ id: id(), company_id: p.p_company, dish_id: group, item_id: l.item, qty: amount(l.qty), dish, meal: p.p_meal, date: p.p_on, by: a.name, at, rev: 0, cost: 0 }); }
      return { touched: p.p_lines.map((l: Row) => l.item), result: group };
    }));
  },
  update_usage(p) {
    const a = guard(p.p_company, "manager"), dish = text(p.p_dish, 120, "dish"), qty = amount(p.p_qty); meal(p.p_meal); day(p.p_on);
    change(() => {
      const u = find(usages, p.p_id, p.p_company), touched = [u.item_id, p.p_item], before = usageJson(u);
      find(items, p.p_item, p.p_company); if (p.p_rev !== u.rev) fail("changed");
      const whole = { dish, meal: p.p_meal, date: p.p_on };
      Object.assign(u, { ...whole, rev: u.rev + 1, item_id: p.p_item, qty });
      record(a, "usage.edit", before, usageJson(u));
      for (const o of usages.filter((x) => x.dish_id === u.dish_id && x !== u && (x.dish !== dish || x.meal !== p.p_meal || x.date !== p.p_on))) {
        const was = usageJson(o); Object.assign(o, { ...whole, rev: o.rev + 1 }); touched.push(o.item_id); record(a, "usage.edit", was, usageJson(o));
      }
      return { touched, result: null };
    });
  },
  delete_usage(p) {
    const a = guard(p.p_company, "manager");
    change(() => { const u = find(usages, p.p_id, p.p_company); record(a, "usage.delete", usageJson(u), null); usages.splice(usages.indexOf(u), 1); return { touched: [u.item_id], result: null }; });
  },
  list_usages(p) {
    const { perms } = guard(p.p_company, "used");
    return usages.filter(range(p)).map(({ company_id: _c, cost, ...u }): Row => ({ ...u, ...named(u), ...(perms.prices && { cost }) })).sort((a, b) => newest(a, b) || a.item.localeCompare(b.item));
  },
  add_headcount(p) {
    const a = guard(p.p_company, "customers", 2); day(p.p_on); meal(p.p_meal); people(p);
    return once(p.p_company, p.p_send, ["people", p.p_on, p.p_meal, p.p_customers, p.p_employees, p.p_contractors], () => {
      if (heads.some((h) => h.company_id === p.p_company && h.date === p.p_on && h.meal === p.p_meal)) fail("meal_exists");
      const h = { id: id(), company_id: p.p_company, date: p.p_on, meal: p.p_meal, customers: p.p_customers, employees: p.p_employees, by: a.name, at: ago(0), rev: 0, contractors: contractors(p.p_contractors ?? []) };
      heads.push(h);
      return h.id;
    });
  },
  update_headcount(p) {
    const a = guard(p.p_company, "manager"), h = find(heads, p.p_id, p.p_company); day(p.p_on); meal(p.p_meal); people(p);
    if (p.p_rev !== h.rev) fail("changed");
    if (heads.some((x) => x !== h && x.company_id === h.company_id && x.date === p.p_on && x.meal === p.p_meal)) fail("meal_exists");
    const list = contractors(p.p_contractors), { rev: _r, ...before } = copy(headJson(h));
    Object.assign(h, { rev: h.rev + 1, date: p.p_on, meal: p.p_meal, customers: p.p_customers, employees: p.p_employees, contractors: list });
    for (const x of heads) if (x !== h && x.company_id === h.company_id) for (const c of x.contractors) {
      const now = list.find((l) => key(l.name) === key(c.name) && l.name !== c.name);
      if (now) { c.name = now.name; x.rev++; }
    }
    const { rev: _n, ...after } = headJson(h);
    record(a, "people.edit", before, after);
  },
  delete_headcount(p) {
    const a = guard(p.p_company, "manager"), h = find(heads, p.p_id, p.p_company), { rev: _r, ...before } = headJson(h);
    heads.splice(heads.indexOf(h), 1);
    record(a, "people.delete", before, null);
  },
  list_headcounts(p) {
    guard(p.p_company, "customers");
    const order = ["dinner", "lunch", "breakfast"];
    return heads.filter(range(p)).sort((a, b) => b.date.localeCompare(a.date) || order.indexOf(a.meal) - order.indexOf(b.meal)).map(headJson);
  },
  list_contractors(p) { guard(p.p_company, "customers"); return [...new Set(heads.filter((h) => h.company_id === p.p_company).flatMap((h) => h.contractors.map((c: Row) => c.name)))].sort(); },
  report(p) {
    guard(p.p_company, "reports");
    const on = range(p), rs = receipts.filter(on), us = usages.filter(on), hs = heads.filter(on);
    const sum = (list: Row[], f: (r: Row) => number) => r4(list.reduce((s, r) => s + f(r), 0));
    const days: Row[] = [];
    for (let d = p.p_from; d <= p.p_to; d = addDays(d, 1)) {
      const fed = (m: string) => sum(hs.filter((h) => h.date === d && h.meal === m), ate);
      days.push({ d, received: sum(rs.filter((r) => r.date === d), (r) => r.total), used: sum(us.filter((u) => u.date === d), (u) => u.cost), breakfast: fed("breakfast"), lunch: fed("lunch"), dinner: fed("dinner") });
    }
    const top = new Map<string, Row>(), crews = new Map<string, number>();
    for (const u of us) { const t = top.get(u.item_id) ?? { ...named(u), qty: 0, cost: 0 }; t.qty = r3(t.qty + u.qty); t.cost = r4(t.cost + u.cost); top.set(u.item_id, t); }
    for (const c of hs.flatMap((h) => h.contractors)) crews.set(c.name, (crews.get(c.name) ?? 0) + c.workers);
    return {
      received: sum(rs, (r) => r.total), used: sum(us, (u) => u.cost), customers: sum(hs, (h) => h.customers), employees: sum(hs, (h) => h.employees), workers: sum(hs, (h) => ate(h) - h.customers - h.employees),
      stock_value: r3(items.filter((i) => i.company_id === p.p_company).reduce((s, i) => s + (i.received - i.used) * i.avg_cost, 0)), days,
      meals: Object.fromEntries(["breakfast", "lunch", "dinner"].map((m) => [m, { people: sum(hs.filter((h) => h.meal === m), ate), cost: sum(us.filter((u) => u.meal === m), (u) => u.cost) }])),
      top_items: [...top.values()].sort((a, b) => b.cost - a.cost).slice(0, 8), contractors: [...crews].map(([name, workers]) => ({ name, workers })).sort((a, b) => b.workers - a.workers),
    };
  },
  list_history(p) { guard(p.p_company, "manager"); return history.filter((h) => h.company_id === p.p_company && (!p.p_before || h.id < p.p_before)).sort((a, b) => b.id - a.id).slice(0, 50).map(({ company_id: _c, ...h }) => h); },
  list_members(p) { guard(p.p_company, "manager"); return members.filter((m) => m.company_id === p.p_company).sort((a, b) => Number(b.role === "manager") - Number(a.role === "manager") || Number(b.active) - Number(a.active)).map(memberJson); },
  update_member(p) {
    const a = guard(p.p_company, "manager"), m = find(members, p.p_id, p.p_company), before = memberNote(m), full_name = text(p.p_full_name, 60, "full_name");
    if (m.role === "manager") m.full_name = full_name;
    else {
      const perms = rolePerms(p.p_role, p.p_perms), active = p.p_active ?? true;
      if (active && !m.active && seats(p.p_company) >= 10) fail("seats");
      Object.assign(m, { full_name, role: p.p_role, perms, active });
    }
    record(a, "member.edit", before, memberNote(m));
  },
  update_company(p) {
    const a = guard(p.p_company, "manager"), c = find(companies, p.p_company), before = { name: c.name };
    c.name = text(p.p_name, 80, "company_name");
    record(a, "company.edit", before, { name: c.name });
  },
  help_list() { const m = find(members, me() ?? ""); help.forEach((h) => { if (h.member_id === m.id && h.from_support) h.read = true; }); return thread(m.id); },
  help_send(p) { const m = find(members, me() ?? ""), body = String(p.p_body ?? "").trim(); if (!body) fail("message"); once(m.company_id, p.p_send, ["help", m.id, body], () => says(m.id, false, body)); },
  renew_with_code(p) {
    const m = members.find((x) => x.id === me() && x.role === "manager") ?? (fail("forbidden") as never), c = find(companies, m.company_id);
    if (c.locked) fail("locked");
    if (codes.some((k) => clean(k.code) === clean(p.p_code) && k.company_id === c.id && Date.now() - Date.parse(k.redeemed_at) < HOUR)) return c.expires_at;
    const k = usable(p.p_code);
    c.expires_at = later(c.expires_at, k.days);
    Object.assign(k, { redeemed_at: ago(0), company_id: c.id });
    record({ company: c.id, name: m.full_name, support: false }, "licence.renew", null, { days: k.days, expires_at: c.expires_at });
    return c.expires_at;
  },
  admin_companies() {
    needOwner();
    return [...companies].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((c) => {
      const team = members.filter((m) => m.company_id === c.id);
      return { ...c, status: status(c), users: team.filter((m) => m.active).length, manager: team.find((m) => m.role === "manager")!.full_name,
        last_seen_at: team.map((m) => m.last_seen_at).filter(Boolean).sort().pop() ?? null, unread: help.filter((h) => h.company_id === c.id && !h.from_support && !h.read).length };
    });
  },
  admin_update_company(p) {
    needOwner();
    if (!Number.isInteger(p.p_add_days) || Math.abs(p.p_add_days) > 3650) fail("days");
    const c = find(companies, p.p_company), a = { company: c.id, name: owner.name, support: true };
    once(c.id, p.p_send, ["company", p.p_add_days, p.p_locked, p.p_note], () => {
      const was = c.locked, n = p.p_add_days;
      Object.assign(c, { locked: p.p_locked ?? c.locked, note: p.p_note ?? c.note });
      if (n) { c.expires_at = n > 0 ? later(c.expires_at, n) : new Date(Date.parse(c.expires_at) + n * DAY).toISOString(); record(a, n > 0 ? "licence.renew" : "licence.shorten", null, { days: n, expires_at: c.expires_at }); }
      if (was !== c.locked) record(a, c.locked ? "licence.lock" : "licence.unlock", null, null);
    });
  },
  admin_codes() { needOwner(); return [...codes].sort((a, b) => b.created_at.localeCompare(a.created_at)).map(codeJson); },
  admin_create_codes(p) {
    needOwner();
    if (!Number.isInteger(p.p_count) || p.p_count < 1 || p.p_count > 100) fail("count");
    if (!Number.isInteger(p.p_days) || p.p_days < 1 || p.p_days > 3650) fail("days");
    if (!(Date.parse(p.p_redeem_by) > Date.now())) fail("redeem_by");
    const letters = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    return Array.from({ length: p.p_count }, () => {
      const code = [...crypto.getRandomValues(new Uint8Array(16))].map((b, n) => (n && n % 4 === 0 ? "-" : "") + letters[b % 32]).join("");
      const k = { id: id(), code, days: p.p_days, redeem_by: p.p_redeem_by, note: (p.p_note ?? "").trim(), created_at: ago(0), redeemed_at: null, company_id: null, revoked: false };
      codes.push(k);
      return codeJson(k);
    });
  },
  admin_cancel_code(p) { needOwner(); const k = find(codes, p.p_id); if (k.redeemed_at || k.revoked) fail("missing"); k.revoked = true; },
  admin_threads() {
    needOwner();
    return [...new Set(help.map((h) => h.member_id))].map((m) => {
      const who = find(members, m), all = help.filter((h) => h.member_id === m), last = all[all.length - 1];
      return { member_id: m, full_name: who.full_name, role: who.role, company_id: who.company_id, company: find(companies, who.company_id).name, last_at: last.at, unread: all.filter((h) => !h.from_support && !h.read).length, last_body: last.body };
    }).sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0) || b.last_at.localeCompare(a.last_at));
  },
  admin_thread(p) { needOwner(); help.forEach((h) => { if (h.member_id === p.p_member && !h.from_support) h.read = true; }); return thread(p.p_member); },
  admin_reply(p) { needOwner(); const body = String(p.p_body ?? "").trim(); if (!body) fail("message"); once(find(members, p.p_member).company_id, p.p_send, ["reply", p.p_member, body], () => says(p.p_member, true, body)); },
  admin_save_config({ p }) {
    needOwner();
    if (!/^\d{0,15}$/.test(p.whatsapp ?? "") || !/^[0-9+ ()-]{0,25}$/.test(p.phone ?? "")) fail("phone");
    if (!/^([^@\s]+@[^@\s]+\.[^@\s]+)?$/.test(p.email ?? "")) fail("email");
    if (!(Number(p.price_month) >= 0) || !(Number(p.price_year) >= 0)) fail("cost");
    Object.assign(config, { whatsapp: p.whatsapp ?? "", phone: p.phone ?? "", email: p.email ?? "", notice: (p.notice ?? "").trim(), price_month: Number(p.price_month), price_year: Number(p.price_year) });
  },
};

/** Opening companies, adding users and setting passwords: supabase/functions/account. */
function account(b: Row): unknown {
  const pass = (v: any) => (typeof v === "string" && v.length >= 8 ? v : fail("password"));
  const join = (company_id: string, role: string, perms: Row) => {
    const username = String(b.username ?? "").trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(username)) fail("username");
    if (members.some((m) => m.company_id === company_id && m.username === username)) fail("username_taken");
    const m = { id: id(), company_id, username, full_name: text(b.full_name, 60, "full_name"), role, active: true, last_seen_at: null, perms };
    passwords.set(m.id, pass(b.password)); members.push(m);
    return m;
  };
  if (b.action === "check_code") return { days: usable(b.code).days };
  if (b.action === "redeem") {
    const slug = String(b.slug ?? "").trim().toLowerCase(), k = usable(b.code), name = text(b.company, 80, "company_name");
    pass(b.password); text(b.full_name, 60, "full_name");
    if (!/^[a-z0-9][a-z0-9-]{2,29}$/.test(slug)) fail("slug");
    if (companies.some((c) => c.slug === slug)) fail("slug_taken");
    const c = { id: id(), slug, name, expires_at: later(ago(0), k.days), locked: false, note: "", created_at: ago(0) };
    const m = join(c.id, "manager", FULL);
    companies.push(c); Object.assign(k, { redeemed_at: ago(0), company_id: c.id });
    record({ company: c.id, name: m.full_name, support: false }, "licence.start", null, { days: k.days, expires_at: c.expires_at });
    return { ok: true };
  }
  const a = guard(b.company, "manager");
  if (b.action === "add_member") {
    const perms = rolePerms(b.role, b.perms ?? {});
    if (seats(b.company) >= 10) fail("seats");
    record(a, "member.add", null, memberNote(join(b.company, b.role, perms)));
  } else {
    const m = find(members, b.member, b.company);
    passwords.set(m.id, pass(b.password));
    record(a, "member.password", null, { username: m.username, full_name: m.full_name });
  }
  return { ok: true };
}

// What the app imports instead of supabase-js --------------------------------------------
const wait = () => new Promise((ok) => setTimeout(ok, 90));
const tell = (event: string) => listeners.forEach((f) => f(event, session));
export function createClient(_url: string, _key: string, options: Row = {}) {
  const real = options.auth?.persistSession !== false;
  return {
    rpc(name: string, args: Row) {
      const answer = (async () => {
        await wait();
        try { return { data: copy(api[name](copy(args)) ?? null), error: null, status: 200 }; } catch (e) {
          if (!(e instanceof Fail)) console.error(name, e);
          return { data: null, status: 400, error: { message: (e as Error).message, details: JSON.stringify((e as Fail).vars ?? {}) } };
        }
      })();
      return Object.assign(answer, { setHeader: () => answer });
    },
    auth: {
      getSession: async () => ({ data: { session } }),
      refreshSession: async () => ({ error: null }),
      onAuthStateChange(f: (event: string, s: Row | null) => void) {
        listeners.add(f); void Promise.resolve().then(() => f("INITIAL_SESSION", session));
        return { data: { subscription: { unsubscribe: () => listeners.delete(f) } } };
      },
      async signInWithPassword({ email, password }: Row) {
        await wait();
        const who = [owner.id, ...members.map((m) => m.id)].find((x) => mail(x) === String(email).trim().toLowerCase());
        if (!who || passwords.get(who) !== password) return { error: { status: 400, name: "AuthApiError" } };
        if (real) { enter(who); tell("SIGNED_IN"); }
        return { error: null };
      },
      async signOut({ scope }: Row = {}) { if (scope !== "others") { enter(null); tell("SIGNED_OUT"); } return { error: null }; },
      mfa: {
        listFactors: async () => ({ data: { totp: factors.filter((f) => f.status === "verified"), all: factors } }),
        unenroll: async ({ factorId }: Row) => { factors = factors.filter((f) => f.id !== factorId); return {}; },
        enroll: async () => {
          const f = { id: id(), status: "unverified" }; factors.push(f);
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect x="10" y="10" width="180" height="180" rx="12" fill="none" stroke="#8fa0a6" stroke-dasharray="6 6"/><text x="100" y="96" text-anchor="middle" font-family="sans-serif" font-size="15">Your own square</text><text x="100" y="118" text-anchor="middle" font-family="sans-serif" font-size="15">code comes here</text></svg>`;
          return { data: { id: f.id, totp: { qr_code: `data:image/svg+xml,${encodeURIComponent(svg)}`, secret: "SAMPLE" } }, error: null };
        },
        challengeAndVerify: async ({ factorId, code }: Row) => { if (!/^\d{6}$/.test(code)) return { error: {} }; factors.forEach((f) => { if (f.id === factorId) f.status = "verified"; }); return { error: null }; },
      },
    },
  };
}

/** Pretends that a newer version was published. */
export const publish = () => { config.build = 2; };
window.fetch = async (url, init) => {
  await wait();
  if (String(url).includes("/auth/v1/")) { if (init?.method === "PUT") passwords.set(me()!, JSON.parse(String(init.body)).password); return Response.json({}); }
  try { return Response.json(account(JSON.parse(String(init?.body)))); } catch (e) { return Response.json({ error: (e as Error).message, detail: JSON.stringify((e as Fail).vars ?? {}) }, { status: 400 }); }
};

// Sample data ------------------------------------------------------------------------------
const wave = (d: number, size: number) => Math.round((Math.sin(d * 2.4) + 1) / 2 * size);
type Good = [name: string, qty: number, price: number, unit: string, low: number];
function company(name: string, slug: string, team: [string, string, string, Row?][], daysLeft: number, born: number, note = "") {
  const c = { id: id(), slug, name, expires_at: ago(-daysLeft * DAY - HOUR), locked: false, note, created_at: ago(born * DAY) };
  companies.push(c);
  const ids = team.map(([full_name, username, role, perms], n) => {
    const m = { id: id(), company_id: c.id, username, full_name, role, active: true, last_seen_at: ago((n * 5 + 1) * HOUR / 2 + (daysLeft < 0 ? 3 * DAY : 0)), perms: role === "manager" ? FULL : rolePerms(role, perms ?? {}) };
    members.push(m); passwords.set(m.id, PASSWORD);
    return m.id;
  });
  return { c, ids };
}
/** Weeks of deliveries and meals, entered in the order they happened. */
function fill(c: Row, days: number, goods: Good[], menu: Record<string, [string, Record<string, number>][]>, by: [string, string], crews: [string, number][], short: string[]) {
  const left: Record<string, number> = {}, ids: Record<string, string> = {}, today = isoDay();
  for (const [name, , , u, low] of goods) { ids[name] = id(); left[name] = 0; items.push({ id: ids[name], company_id: c.id, name, unit: u, low_level: low, received: 0, used: 0, avg_cost: 0, full: 0 }); }
  for (let d = days; d >= 0; d--) {
    const date = addDays(today, -d), rest = new Date(`${date}T12:00:00`).getDay() === 5, at = (h: number) => new Date(Math.min(Date.parse(`${date}T00:00:00`) + h * HOUR, Date.now() - 6e4)).toISOString();
    if (d % 7 === days % 7) goods.forEach(([name, qty, price], k) => {
      if (d < 7 && short.includes(name)) return;
      receipts.push({ id: id(), company_id: c.id, item_id: ids[name], qty, total: Math.round(qty * price * (1 + ((k + d) % 4) * 0.04) / 250) * 250, date, note: k === 1 && d < 7 ? "Two boxes came late" : "", by: by[0], at: at(7 + k / 60), rev: 0 });
      left[name] += qty;
    });
    for (const [m, hour] of [["breakfast", 8], ["lunch", 13], ["dinner", 19]] as const) {
      if ((rest && m !== "lunch") || (d === 0 && (m === "dinner" || new Date().getHours() < hour))) continue;
      const [dish, need] = menu[m][d % menu[m].length], group = id(), scale = 0.9 + wave(d, 20) / 100;
      for (const [name, base] of Object.entries(need)) {
        const good = goods.find((g) => g[0] === name);
        if (!good) continue;
        const qty = good[3] === "piece" ? Math.round(base * scale) : Math.round(base * scale * 10) / 10;
        if (left[name] < qty) continue;
        left[name] = r3(left[name] - qty);
        usages.push({ id: id(), company_id: c.id, dish_id: group, item_id: ids[name], qty, dish, meal: m, date, by: by[1], at: at(hour), rev: 0, cost: 0 });
      }
      heads.push({ id: id(), company_id: c.id, date, meal: m, customers: (m === "lunch" ? 18 : 9) + wave(d, 9), employees: (m === "dinner" ? 14 : 24) + wave(d + 2, 6), by: by[1], at: at(hour + 1), rev: 0,
        contractors: m === "lunch" ? crews.map(([name, n]) => ({ name, workers: n + wave(d + n, 5) })) : [] });
    }
  }
  Object.values(ids).forEach(settle);
}
// Prices in dinars, rounded to 250, the smallest note.
const goods: Good[] = [["Basmati rice", 46, 2250, "kg", 15], ["Chicken", 34, 4500, "kg", 8], ["Lamb", 12, 20000, "kg", 3], ["Tomatoes", 26, 1000, "kg", 6], ["Cooking oil", 8, 3000, "piece", 5], ["Eggs", 195, 225, "piece", 40], ["Onions", 14, 750, "kg", 3], ["Flatbread", 400, 125, "piece", 60], ["Lentils", 14, 2250, "kg", 4], ["Tea", 1.4, 10000, "kg", 0.3]];
const menu: Record<string, [string, Record<string, number>][]> = {
  breakfast: [["Fried eggs and bread", { Eggs: 32, Flatbread: 40, "Cooking oil": 1, Tea: 0.2 }], ["Tomato omelette", { Eggs: 30, Tomatoes: 2, Flatbread: 38, Tea: 0.2 }]],
  lunch: [["Chicken biryani", { "Basmati rice": 7.5, Chicken: 9, Onions: 1.6, "Cooking oil": 1 }], ["Lamb stew with bread", { Lamb: 5.5, Flatbread: 45, Tomatoes: 4 }], ["Grilled chicken and rice", { "Basmati rice": 7, Chicken: 10, Tomatoes: 2 }], ["Lentil soup and rice", { Lentils: 4.5, "Basmati rice": 6, Onions: 1.4 }]],
  dinner: [["Tomato stew", { Tomatoes: 2.5, Onions: 1.5, "Basmati rice": 3, "Cooking oil": 1 }], ["Lentil soup", { Lentils: 2, Onions: 1, Flatbread: 20 }]],
};
const main = company("Tigris Camp Kitchen", "tigris", [["Sara Karim", "sara", "manager"], ["Omar Hassan", "omar", "chef"], ["Ali Jabbar", "ali", "storage"], ["Huda Salim", "huda", "custom", { reports: 1, available: 1 }]], 23, 37);
const second = company("Zagros Works Canteen", "zagros", [["Dana Aziz", "dana", "manager"], ["Karwan Ali", "karwan", "chef"], ["Rebin Omer", "rebin", "storage"]], 4, 26, "Pays monthly, by bank transfer");
const third = company("Harbour Site Meals", "harbour", [["Noor Saleh", "noor", "manager"], ["Yusuf Adel", "yusuf", "chef"]], -3, 33);
fill(main.c, 29, goods, menu, ["Ali Jabbar", "Omar Hassan"], [["Delta Builders", 11], ["North Star Electric", 6]], ["Cooking oil", "Lentils"]);
fill(second.c, 22, goods.slice(0, 8), { ...menu, dinner: [menu.dinner[0]], lunch: menu.lunch.slice(0, 3) }, ["Rebin Omer", "Karwan Ali"], [["Peak Scaffolding", 8]], ["Lamb"]);
fill(third.c, 29, goods.slice(0, 7), { breakfast: [["Eggs and tea", { Eggs: 28 }]], lunch: [menu.lunch[0], menu.lunch[2]], dinner: [menu.dinner[0]] }, ["Noor Saleh", "Yusuf Adel"], [], []);

for (const [code, days, by, note, redeemed, c, revoked] of [
  [FREE_CODE, 30, -30, "Try this one", null, null], ["H7QK-M2WD-9RXB-4TFA", 30, 30, "Tigris, first month", 37, main.c], ["P3NV-8YGC-K5LE-J6ZS", 30, 1, "Tigris, second month", 7, main.c], ["W9BD-R4HM-2QTX-7CVK", 30, 19, "Zagros", 26, second.c],
  ["A6FJ-T8PL-N3WY-5GRE", 30, 26, "Harbour", 33, third.c], ["Z2XC-6MKQ-V7DB-H4NP", 365, -14, "One year, waiting for the money", null, null], ["J8RT-3EWL-Y6SA-9KFM", 30, 5, "Never used", null, null], ["C5GN-7VQH-B2ZD-T4XR", 90, -9, "Wrong number of days", null, null, true],
] as [string, number, number, string, number | null, Row | null, boolean?][])
  codes.push({ id: id(), code, days, redeem_by: ago(by * DAY), note, created_at: ago((redeemed ?? (code === FREE_CODE ? 0 : 12)) * DAY + HOUR), redeemed_at: redeemed === null ? null : ago(redeemed * DAY), company_id: c?.id ?? null, revoked: !!revoked });

{ // A little history, made by the same functions the app calls.
  enter(main.ids[0]);
  const co = main.c.id, chicken = [...receipts].reverse().find((r) => r.company_id === co && named(r).item === "Chicken")!, stew = [...usages].reverse().find((u) => u.company_id === co && u.dish === "Tomato stew")!;
  record({ company: co, name: "Sara Karim", support: false }, "licence.renew", null, { days: 30, expires_at: main.c.expires_at });
  api.update_receipt({ p_company: co, p_id: chicken.id, p_item: chicken.item_id, p_qty: chicken.qty, p_total: chicken.total - 6000, p_on: chicken.date, p_note: chicken.note, p_rev: 0 });
  api.update_usage({ p_company: co, p_id: stew.id, p_item: stew.item_id, p_dish: "Tomato and onion stew", p_meal: stew.meal, p_qty: stew.qty, p_on: stew.date, p_rev: 0 });
  record({ company: co, name: "Sara Karim", support: false }, "member.add", null, memberNote(find(members, main.ids[3])));
  history.forEach((h, n) => { h.at = ago((history.length - n) * 9 * HOUR); });
  enter(null);
}
says(main.ids[0], false, "Can our accountant see the charts but not change anything?", ago(52 * HOUR), true);
says(main.ids[0], true, "Yes. Add them in Users, choose your own role, and turn on only Overview.", ago(51 * HOUR), true);
says(second.ids[0], false, "Our time ends this week. How do we pay for one more month?", ago(3 * HOUR));

export const PEOPLE: Record<string, string | null> = { buyer: null, manager: main.ids[0], chef: main.ids[1], storage: main.ids[2], owner: owner.id };
export const signInAs = (who: string) => enter(PEOPLE[who]);
export const nowIs = () => Object.keys(PEOPLE).find((k) => PEOPLE[k] === (me() ?? null)) ?? "";
export const onChange = (f: () => void) => { listeners.add(f); };
