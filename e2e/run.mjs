// Walks through the built app as the owner, a manager, a storage keeper and a chef.
// Needs: the local database (npx supabase start) and a build made for it (npm run build).
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { createHmac } from "node:crypto";
import { PASS, account, signIn as apiSignIn, day, makeAdmin, makeCode, makeCompany, rpc, sql, unique } from "../tests/helpers.ts";
import { serve } from "./server.mjs";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? "playwright");
const shots = new URL("./shots/", import.meta.url).pathname;
await mkdir(shots, { recursive: true });
const dist = process.env.DIST ?? new URL("../dist", import.meta.url).pathname;
const app = await serve(dist);
const browser = await chromium.launch();
const problems = [];

async function person(name, { lang = "en", phone = false, apk = 0 } = {}) {
  const context = await browser.newContext({ ...(apk && { userAgent: `Mozilla/5.0 (Linux; Android 14; wv) Chrome/140 Mobile AxialKitchenApp/${apk}` }), viewport: phone ? { width: 390, height: 844 } : { width: 1366, height: 820 }, hasTouch: phone, locale: lang === "ar" ? "ar-IQ" : "en-GB", acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("console", (m) => m.type() === "error" && !/status of 4\d\d|ERR_FAILED|ERR_INTERNET_DISCONNECTED/.test(m.text()) && problems.push(`${name}: ${m.text()}`));
  page.on("pageerror", (e) => problems.push(`${name}: ${e.message}`));
  await page.goto(app.url);
  return page;
}
const click = (p, name, exact = true) => p.getByRole("button", { name, exact }).last().click(); // "Close" is also the corner cross
const fill = (p, label, v) => p.getByLabel(label, { exact: true }).fill(v);
const tab = (p, name) => p.getByRole("link", { name }).locator("visible=true").first().click();
const toast = (p, text) => p.locator(".toast", { hasText: text }).waitFor();
const shot = async (p, name) => { await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(250); await p.screenshot({ path: `${shots}${name}.png` }); };
async function signIn(p, slug, user, pass = PASS) {
  await p.goto(`${app.url}/signin`);
  await fill(p, "Company ID", slug); await fill(p, "Username", user); await fill(p, "Password", pass);
  await click(p, "Sign in");
}
/** Nothing may stick out sideways at phone width. */
const fits = async (p, where) => { const [w, c] = await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]); if (w > c) problems.push(`${where}: page is ${w - c}px too wide: ${await p.evaluate(() => [...document.querySelectorAll('main *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 4).map((e) => (e.className || e.tagName) + ' ' + (e.type ?? '') + JSON.stringify(e.getBoundingClientRect())).join(', '))}`); };

const parts = {
  async "buying, from the first page to the kitchen"() {
    const admin = await makeAdmin();
    const owner = await person("owner");
    await owner.getByText("$100", { exact: false }).first().waitFor();
    assert.ok(await owner.getByText("$1,000").first().isVisible());
    await shot(owner, "land-pc");
    await owner.getByRole("link", { name: "Owner sign in" }).click();
    await fill(owner, "Email", admin.email); await fill(owner, "Password", PASS); await click(owner, "Sign in");
    await tab(owner, "Codes"); await click(owner, "Make codes");
    await fill(owner, "How many codes", "3"); await owner.getByLabel("Who is it for (optional)").fill("Baghdad Steel");
    await owner.locator("dialog").getByRole("button", { name: "Make codes" }).click();
    const code = await owner.locator(".secret .code").first().innerText();
    assert.match(code, /^([2-9A-Z]{4}-){3}[2-9A-Z]{4}$/);
    await shot(owner, "owner-codes"); await click(owner, "Close");
    await owner.locator(".row, .customer").first().waitFor();

    const boss = await person("manager");
    await boss.getByRole("link", { name: "Enter your code" }).click();
    await fill(boss, "Code", "WRONG-CODE"); await click(boss, "Continue"); await boss.getByRole("alert").waitFor();
    await fill(boss, "Code", code); await click(boss, "Continue");
    await boss.getByText("30 days").waitFor();
    const slug = unique("steel");
    await fill(boss, "Company name", "Baghdad Steel"); assert.equal(await boss.getByLabel("Company ID").inputValue(), "baghdad-steel");
    await fill(boss, "Company ID", slug); await fill(boss, "Your name", "Sara"); await fill(boss, "Username", "sara"); await fill(boss, "Password", PASS);
    await shot(boss, "start-pc"); await click(boss, "Open account");
    await boss.getByRole("heading", { name: "Overview" }).waitFor();

    const made = {};
    await tab(boss, "Users");
    for (const [role, name] of [["Storage keeper", "omar"], ["Chef", "ali"]]) {
      await click(boss, "Add user"); const d = boss.locator("dialog");
      await d.getByLabel("Name", { exact: true }).fill(name); await d.getByRole("radio", { name: role }).check(); await d.getByLabel("Username", { exact: true }).fill(name);
      made[name] = await d.getByLabel("Password", { exact: true }).inputValue();
      await d.getByRole("button", { name: "Add user" }).click(); await boss.getByText(`${name} can sign in now`).waitFor(); await click(boss, "Close");
      await boss.locator("dialog").waitFor({ state: "detached" });
    }
    await shot(boss, "users-pc");

    const omar = await person("storage", { phone: true });
    await signIn(omar, slug, "omar", made.omar);
    await omar.getByRole("heading", { name: "Received" }).waitFor();
    await click(omar, "Add delivery");
    await omar.getByRole("combobox", { name: "Item" }).fill("Basmati rice"); await fill(omar, "Amount", "40");
    // Dinars: three digits after a dot are thousands. The boxes hold plain digits, and the amount is written out under them.
    await fill(omar, "Price per kg", "1.250"); assert.equal(await omar.getByLabel("Total cost").inputValue(), "50000"); await omar.locator(".field-help", { hasText: /IQD\s50,000/ }).waitFor(); await omar.locator(".field-help", { hasText: /IQD\s1,250/ }).waitFor();
    await shot(omar, "receipt-phone");
    await fill(omar, "Total cost", "60000"); await omar.getByLabel("Total cost").blur(); assert.deepEqual([await omar.getByLabel("Total cost").inputValue(), await omar.getByLabel("Price per kg").inputValue()], ["60000", "1500"]);
    await click(omar, "Save and add another"); await toast(omar, "Basmati rice");
    await omar.getByRole("combobox", { name: "Item" }).fill("Eggs"); await omar.getByRole("radio", { name: "Pieces" }).check();
    await fill(omar, "Amount", "٣٠"); await fill(omar, "Total cost", "٦٥٠٠"); assert.equal(await omar.getByLabel("Price per piece").inputValue(), "216.67"); await click(omar, "Save");
    await toast(omar, "Eggs"); const eggs = omar.locator(".row", { hasText: "30 pcs" }); await eggs.waitFor(); assert.match(await eggs.innerText(), /IQD\s6,500, IQD\s217\/piece/); await fits(omar, "received");
    assert.equal(await omar.getByRole("link", { name: "Used" }).count(), 0);

    const ali = await person("chef", { phone: true });
    await signIn(ali, slug, "ali", made.ali);
    await ali.getByRole("heading", { name: "Used" }).waitFor();
    await click(ali, "Add food cooked"); await fill(ali, "What was cooked", "Biryani"); await ali.getByRole("radio", { name: "Lunch" }).check();
    await ali.getByRole("combobox", { name: "Item" }).fill("bas"); await ali.getByRole("option", { name: /Basmati rice/ }).click();
    await fill(ali, "Amount", "41"); await ali.getByText("Only 40 kg left").waitFor(); await shot(ali, "cook-over-phone");
    await click(ali, "Save"); await ali.getByRole("alert").filter({ hasText: "Not enough Basmati rice. It is 1 kg short." }).waitFor();
    await fill(ali, "Amount", "34"); await click(ali, "Save"); await toast(ali, "Biryani");
    assert.doesNotMatch(await ali.locator("main").innerText(), /\$|IQD|Cost/);
    await ali.goto(`${app.url}/received`); await ali.getByRole("heading", { name: "Used" }).waitFor();
    await tab(ali, "Customers"); await click(ali, "Add who ate"); await ali.getByRole("radio", { name: "Lunch" }).check();
    await ali.getByLabel("Customers", { exact: true }).fill("40"); await fill(ali, "Employees", "12"); await click(ali, "Add a contractor");
    await ali.getByRole("combobox", { name: "Contractor name" }).fill("Al Noor"); await fill(ali, "Workers", "25"); await ali.locator(".sum", { hasText: "77" }).waitFor();
    await shot(ali, "people-phone"); await click(ali, "Save"); await ali.getByText("77 people ate").waitFor();
    await tab(ali, "Available"); await ali.getByText("6 kg").first().waitFor(); await ali.locator(".tag-low").waitFor(); await fits(ali, "available"); await shot(ali, "available-phone");

    // The manager fixes the chef's entry; it is written down.
    await tab(boss, "Used"); await boss.getByRole("button", { name: /Basmati rice/ }).click();
    await fill(boss, "Amount", "30"); await click(boss, "Save"); await toast(boss, "Saved"); await boss.locator(".row-side", { hasText: "30 kg" }).waitFor();
    await tab(boss, "History"); await boss.getByText("edited an item used").waitFor(); await shot(boss, "history-pc");
    // Help reaches the owner, who can open the company.
    await tab(ali, "Help"); await fill(ali, "Message", "How do I fix a mistake?"); await click(ali, "Send"); await ali.locator(".chat .mine").waitFor();
    await tab(owner, "Messages"); await owner.getByRole("button", { name: /^ali.*How do I/ }).first().click(); await fill(owner, "Message", "Ask Sara to edit it."); await click(owner, "Send"); await owner.locator(".chat .mine").waitFor(); await shot(owner, "owner-messages");
    await owner.getByRole("link", { name: "Open" }).click(); await owner.getByText("You are inside Baghdad Steel as support").waitFor(); await owner.getByRole("heading", { name: "Overview" }).waitFor(); await shot(owner, "support-pc");
    await click(owner, "Leave"); await owner.getByRole("heading", { name: "Companies" }).waitFor(); await shot(owner, "owner-companies");
    await owner.getByRole("button", { name: "Manage" }).first().waitFor();
    await ali.reload(); await ali.getByText("Ask Sara to edit it.").waitFor();
  },

  async "a month of data: charts, Excel, Arabic"() {
    const admin = await makeAdmin();
    const co = await makeCompany(admin.c);
    await rpc(co.manager, "update_company", { p_company: co.id, p_name: "مطبخ شركة الرافدين" });
    const goods = [["أرز بسمتي", 60, 2250, "kg"], ["دجاج", 45, 4500, "kg"], ["لحم غنم", 20, 20000, "kg"], ["طماطم", 30, 1000, "kg"], ["زيت طبخ", 24, 3000, "piece"], ["بيض", 180, 225, "piece"], ["بصل", 25, 750, "kg"]];
    for (let w = 4; w >= 0; w--) await Promise.all(goods.map(([n, q, c, u], k) => co.receive(n, q, Math.round(q * c * (1 + (k + w) % 3 * 0.05) / 250) * 250, day(-w * 7 - 1), u)));
    const items = await co.items(); const id = (n) => items.find((i) => i.name === n).id;
    const jobs = [];
    for (let d = 34; d >= 0; d--) for (const [meal, dish, lines] of [["breakfast", "بيض مقلي", [["بيض", 22], ["زيت طبخ", 1]]], ["lunch", d % 2 ? "برياني دجاج" : "تبسي لحم", d % 2 ? [["أرز بسمتي", 6], ["دجاج", 8.5]] : [["لحم غنم", 2.6], ["طماطم", 5]]], ["dinner", "مرق طماطم", [["طماطم", 1.2], ["بصل", 2.1], ["زيت طبخ", 1]]]]) {
      if (d % 7 === 5) continue;
      jobs.push(() => rpc(co.chef, "add_usage", { p_company: co.id, p_dish: dish, p_meal: meal, p_on: day(-d), p_lines: lines.map(([n, qty]) => ({ item: id(n), qty })) }).catch((e) => { if (e.key !== "err.stock") throw e; }));
      jobs.push(() => rpc(co.chef, "add_headcount", { p_company: co.id, p_on: day(-d), p_meal: meal, p_customers: 18 + (d * 7) % 13, p_employees: 25 + d % 5, p_contractors: meal === "lunch" ? [{ name: "شركة النور", workers: 12 + d % 6 }, { name: "Delta Works", workers: 7 }] : [] }));
    }
    for (const j of jobs) await j();
    const boss = await person("manager ar", { lang: "ar" });
    assert.equal(await boss.evaluate(() => document.documentElement.dir), "rtl"); await shot(boss, "land-pc-ar");
    await boss.evaluate((s) => localStorage.setItem("company", s), co.slug); await boss.goto(`${app.url}/signin`);
    await boss.getByLabel("اسم المستخدم").fill("boss"); await boss.getByLabel("كلمة المرور", { exact: true }).fill(PASS); await click(boss, "تسجيل الدخول");
    await boss.locator(".chart svg").first().waitFor(); await boss.screenshot({ path: `${shots}overview-pc-ar.png`, fullPage: true });
    await boss.locator(".chart svg").first().hover({ position: { x: 400, y: 100 } }); await boss.locator(".tip").waitFor(); await shot(boss, "overview-tip-ar");
    const [file] = await Promise.all([boss.waitForEvent("download"), click(boss, "تصدير إلى إكسل")]);
    await file.saveAs(`${shots}export.xlsx`); assert.match(file.suggestedFilename(), /^AxialKitchen-.*\.xlsx$/);
    const names = execFileSync("unzip", ["-p", `${shots}export.xlsx`, "xl/workbook.xml"], { encoding: "utf8" });
    for (const n of ["الملخص", "الوارد", "المصروف", "المتوفر", "عدد الأشخاص"]) assert.ok(names.includes(n), `${n} missing from Excel`);
    for (const [name, word] of [["received", "الوارد"], ["used", "المصروف"], ["available", "المتوفر"], ["customers", "عدد الأشخاص"], ["users", "المستخدمون"], ["settings", "الإعدادات"]]) { await tab(boss, word); await boss.getByRole("heading", { name: word, level: 1 }).waitFor(); await boss.locator(".loading").waitFor({ state: "detached" }); await shot(boss, `${name}-pc-ar`); }
    const phone = await person("manager phone", { phone: true }); await signIn(phone, co.slug, "boss"); await phone.locator(".chart svg").first().waitFor(); await fits(phone, "overview");
    await phone.screenshot({ path: `${shots}overview-phone.png`, fullPage: true }); await phone.getByRole("button", { name: "Show as table" }).first().click(); await fits(phone, "overview table");
    await phone.getByRole("combobox", { name: "Period" }).selectOption("7"); await phone.setViewportSize({ width: 340, height: 700 });
    for (const w of ["Received", "Used", "Available"]) { await tab(phone, w); await phone.getByRole("heading", { name: w, level: 1 }).waitFor(); await phone.locator(".loading").waitFor({ state: "detached" }); await fits(phone, `${w} at 340px`); await shot(phone, `${w.toLowerCase()}-phone`); }
    await click(phone, "More"); await shot(phone, "more-phone"); await phone.locator("dialog").getByRole("link", { name: "Customers" }).click(); await phone.getByRole("heading", { name: "Customers" }).waitFor(); await fits(phone, "customers at 340px");
  },

  async "a new version, and a subscription that ends"() {
    const admin = await makeAdmin(); const co = await makeCompany(admin.c); await co.receive("Rice", 10, 10);
    const chef = await person("chef update", { phone: true }); await signIn(chef, co.slug, "chef"); await click(chef, "Add food cooked"); await fill(chef, "What was cooked", "Half typed stew");
    const boss = await person("manager ended"); await signIn(boss, co.slug, "boss"); await boss.getByRole("heading", { name: "Overview" }).waitFor();
    sql(`update app.companies set expires_at = now() - interval '1 second' where id = '${co.id}'`);
    await tab(boss, "Received"); await boss.getByRole("heading", { name: "Your subscription has ended" }).waitFor(); await shot(boss, "ended-pc");
    const code = await makeCode(admin.c, 365); await click(boss, "Renew with a code"); await fill(boss, "Code", code); await click(boss, "Renew"); await toast(boss, "Renewed until");
    await tab(boss, "Available"); await boss.getByText("10 kg").first().waitFor();
    // A newer version is published: this person must update, and keeps what they typed.
    const old = JSON.parse(await readFile(`${dist}/version.json`, "utf8")).build;
    await chef.route("**/version.json*", (r) => r.fulfill({ json: { build: old + 1 } }));
    await chef.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await chef.getByRole("alertdialog").waitFor(); await shot(chef, "update-phone");
    await chef.unroute("**/version.json*"); await click(chef, "Update now");
    await click(chef, "Add food cooked"); assert.equal(await chef.getByLabel("What was cooked").inputValue(), "Half typed stew");
  },

  async "authenticator, Android app and a custom role"() {
    const admin = await makeAdmin(); const co = await makeCompany(admin.c); await co.receive("Rice", 10, 25);
    // The owner turns on the authenticator, signs out, and then needs it to get back in.
    const owner = await person("owner two-step"); await owner.goto(`${app.url}/admin`);
    const login = async () => { await fill(owner, "Email", admin.email); await fill(owner, "Password", PASS); await click(owner, "Sign in"); };
    await login(); await tab(owner, "Settings"); await click(owner, "Set up authenticator"); await owner.locator("dialog img").waitFor();
    const key = await owner.locator("dialog .code").innerText(); await shot(owner, "authenticator-pc");
    await fill(owner, "6-digit code from your authenticator app", "000000"); await click(owner, "Verify"); await owner.getByRole("alert").waitFor();
    await fill(owner, "6-digit code from your authenticator app", totp(key)); await click(owner, "Verify"); await owner.getByText("You need your authenticator app to sign in").waitFor();
    await click(owner, "Sign out"); await owner.getByRole("heading", { name: "Owner sign in" }).waitFor(); await login();
    await owner.getByRole("heading", { name: "Authenticator" }).waitFor(); assert.equal(await owner.getByText("Companies").count(), 0);
    await fill(owner, "6-digit code from your authenticator app", totp(key, 1)); await click(owner, "Verify"); await owner.getByRole("heading", { name: "Companies" }).waitFor();
    // Prices and contact details reach the first page.
    await tab(owner, "Settings"); await fill(owner, "WhatsApp", "+964 770 123 4567"); await click(owner, "Save"); await toast(owner, "Saved");
    const visitor = await person("visitor", { phone: true }); await visitor.getByRole("link", { name: /WhatsApp/ }).waitFor(); assert.equal(await visitor.getByRole("link", { name: /WhatsApp/ }).getAttribute("href"), "https://wa.me/9647701234567"); await fits(visitor, "first page"); await visitor.screenshot({ path: `${shots}land-phone.png`, fullPage: true });
    // A custom role sees only what was ticked.
    const boss = await person("manager custom"); await signIn(boss, co.slug, "boss"); await tab(boss, "Users"); await click(boss, "Add user"); const d = boss.locator("dialog");
    await d.getByLabel("Name", { exact: true }).fill("Accountant"); await d.getByRole("radio", { name: "Custom" }).check(); await d.getByRole("group", { name: "Overview" }).getByRole("radio", { name: "Can see" }).check(); await d.getByRole("group", { name: "Received" }).getByRole("radio", { name: "Can see" }).check();
    assert.ok(await d.getByRole("checkbox", { name: "Sees prices" }).isDisabled()); await d.getByLabel("Username", { exact: true }).fill("acc"); const pass = await d.getByLabel("Password", { exact: true }).inputValue(); await d.getByRole("button", { name: "Add user" }).click(); await boss.getByText("Accountant can sign in now").waitFor(); await click(boss, "Close");
    // Inside the Android app: the Excel file is handed over, and an old app is stopped.
    const phone = await person("accountant on Android", { phone: true, apk: 1 }); await phone.addInitScript(() => { window.AxialAndroid = { postMessage: (m) => { window.sent = JSON.parse(m); } }; });
    await signIn(phone, co.slug, "acc", pass); await phone.getByRole("heading", { name: "Overview" }).waitFor(); assert.deepEqual(await phone.locator(".bottom .nav-link").allInnerTexts(), ["Overview", "Received", "Available", "Settings", "Help"]);
    await tab(phone, "Received"); await phone.locator(".row-side", { hasText: "10 kg" }).waitFor(); assert.equal(await phone.getByRole("button", { name: "Add delivery" }).count(), 0);
    await tab(phone, "Overview"); await click(phone, "Export to Excel"); await phone.waitForFunction(() => window.sent); const sent = await phone.evaluate(() => window.sent);
    assert.equal(sent.type, "save"); assert.match(sent.name, /\.xlsx$/); assert.equal(Buffer.from(sent.data, "base64").subarray(0, 2).toString(), "PK");
    await phone.route("**/rpc/public_config", async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, json: { ...(await res.json()), min_apk: 2, apk_url: "https://example.com/new.apk" } }); });
    await phone.reload(); await phone.getByRole("alertdialog", { name: "Install the new app" }).waitFor(); assert.equal(await phone.getByRole("link", { name: "Download" }).getAttribute("href"), "https://example.com/new.apk");
  },

  async "slips: wrong keys, lost replies, midnight, Arabic digits"() {
    const admin = await makeAdmin(); const co = await makeCompany(admin.c);
    await co.receive("Rice flour", 20, 40); await co.receive("Oil", 12, 24, day(), "piece");
    const boss = await person("manager slips"); await signIn(boss, co.slug, "boss"); await tab(boss, "Received");
    const item = boss.getByRole("combobox", { name: "Item" }), form = boss.locator("dialog");
    // Enter keeps the new name that was typed, and the first field is ready for typing.
    await click(boss, "Add delivery"); assert.equal(await item.evaluate((e) => e === document.activeElement), true);
    await boss.keyboard.type("Rice"); await boss.keyboard.press("Enter"); assert.equal(await item.inputValue(), "Rice");
    await item.fill("Ri"); await boss.keyboard.press("ArrowDown"); await boss.keyboard.press("Enter"); assert.equal(await item.inputValue(), "Rice flour");
    await item.fill("oil"); await boss.keyboard.press("Enter"); assert.equal(await item.inputValue(), "Oil"); assert.ok(await form.getByRole("radio", { name: "Pieces" }).isChecked());
    // A date typed as tomorrow is refused by its own field.
    await item.fill("Rice"); await boss.keyboard.press("Escape"); await form.getByRole("radio", { name: "Kilograms" }).check(); await fill(boss, "Amount", "3"); await fill(boss, "Total cost", "10"); assert.equal(await boss.getByLabel("Price per kg").inputValue(), "3.33");
    await fill(boss, "Received on", day(1)); await click(boss, "Save"); await form.locator(".field-error", { hasText: "not in the future" }).waitFor(); await fill(boss, "Received on", day());
    // No number box takes a minus sign, typed or pasted, whichever minus it is.
    const noMinus = async (p, scope, label) => { const box = scope.getByLabel(label, { exact: true }).first(), was = await box.inputValue(); for (const bad of ["-5", "−5", "–5", "٥-", "5-", "(5)", "1e3"]) { await box.evaluate((e, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, v); e.dispatchEvent(new Event("input", { bubbles: true })); }, bad); assert.equal(await box.inputValue(), was, `${label} took ${bad}`); } await box.fill(""); await box.press("-"); await box.press("7"); assert.equal(await box.inputValue(), "7", label); await box.fill(was); };
    for (const label of ["Amount", "Price per kg", "Total cost"]) await noMinus(boss, form, label);
    await fill(boss, "Total cost", "10");
    // Correcting a price by one digit is ten times as much or a tenth, never a thousandth. Tab into a box and type replaces what is there.
    const total = boss.getByLabel("Total cost"), price = boss.getByLabel("Price per kg"), both = async () => [await price.inputValue(), await total.inputValue()];
    await total.fill("150,000"); await total.press("Tab"); assert.deepEqual(await both(), ["50000", "150000"]);
    await total.click(); await total.press("End"); await total.press("0"); await form.locator(".field-help", { hasText: /IQD\s1,500,000/ }).waitFor(); assert.deepEqual(await both(), ["500000", "1500000"]);
    await price.click(); await price.press("End"); await price.press("Backspace"); assert.deepEqual(await both(), ["50000", "150000"]);
    await total.press("Home"); await total.press("2"); await total.press("Tab"); assert.deepEqual(await both(), ["716666.67", "2150000"]);
    await price.focus(); await price.press("Tab"); await boss.keyboard.type("90"); assert.deepEqual(await both(), ["30", "90"]);
    await total.fill("150,0000"); await total.press("Tab"); await form.locator(".field-error", { hasText: "This amount is not clear" }).waitFor(); await click(boss, "Save"); await boss.getByRole("alert").waitFor(); assert.equal(await price.inputValue(), "");
    await fill(boss, "Total cost", "10");
    // The reply is lost, Save is pressed again, and it is there once.
    await boss.route("**/rpc/add_receipt", async (r) => { await r.fetch(); await r.abort(); }, { times: 1 });
    await click(boss, "Save"); await boss.getByRole("alert").filter({ hasText: "Can't reach the server" }).waitFor();
    await click(boss, "Save"); await toast(boss, "Rice"); assert.equal((await co.item("Rice")).received, 3);
    // Lost again, but this time the amount was changed before the second try.
    await click(boss, "Add delivery"); await item.fill("Rice"); await boss.keyboard.press("Enter"); await fill(boss, "Amount", "5"); await fill(boss, "Total cost", "5");
    await boss.route("**/rpc/add_receipt", async (r) => { await r.fetch(); await r.abort(); }, { times: 1 });
    await click(boss, "Save"); await boss.getByRole("alert").waitFor(); await fill(boss, "Amount", "6"); await click(boss, "Save"); await boss.getByRole("heading", { name: "Is this a new entry?" }).waitFor(); await shot(boss, "is-it-new-pc"); await click(boss, "No, the same one");
    assert.equal((await co.item("Rice")).received, 8); await click(boss, "Add delivery"); assert.equal(await boss.getByLabel("Amount").inputValue(), ""); await click(boss, "Close");
    // Lost once more, and then the next delivery was typed over it. Nothing typed may disappear.
    await click(boss, "Add delivery"); await item.fill("Tomatoes"); await boss.keyboard.press("Enter"); await fill(boss, "Amount", "10"); await fill(boss, "Total cost", "8");
    await boss.route("**/rpc/add_receipt", async (r) => { await r.fetch(); await r.abort(); }, { times: 1 });
    await click(boss, "Save"); await boss.getByRole("alert").waitFor(); await item.fill("Chicken"); await boss.keyboard.press("Enter"); await fill(boss, "Amount", "45"); await fill(boss, "Total cost", "90"); await click(boss, "Save");
    await boss.getByRole("heading", { name: "Is this a new entry?" }).waitFor(); await boss.keyboard.press("Escape"); assert.equal(await boss.getByLabel("Amount").inputValue(), "45");
    await click(boss, "Save"); await click(boss, "Yes, save it too"); await toast(boss, "Chicken"); assert.deepEqual([(await co.item("Tomatoes")).received, (await co.item("Chicken")).received], [10, 45]);
    // Two managers' screens: the second save says the entry has changed.
    await boss.getByRole("button", { name: /Oil/ }).click(); const [oil] = (await rpc(co.manager, "list_receipts", { p_company: co.id, p_from: day(), p_to: day() })).filter((r) => r.item === "Oil");
    await rpc(co.manager, "update_receipt", { p_company: co.id, p_id: oil.id, p_item: oil.item_id, p_qty: 14, p_total: 28, p_on: day(), p_note: "", p_rev: oil.rev });
    await shot(boss, "edit-delivery-pc"); await fill(boss, "Note (optional)", "late"); await click(boss, "Save"); await boss.getByRole("alert").filter({ hasText: "Someone else has just changed" }).waitFor(); await click(boss, "Close");
    // Kilograms to pieces is asked about.
    await tab(boss, "Available"); await boss.getByRole("button", { name: /Rice flour/ }).click(); await form.getByRole("radio", { name: "Pieces" }).check(); await click(boss, "Save");
    await boss.getByText("20 kg received becomes 20 pcs").waitFor(); await shot(boss, "unit-change-pc");
    // Cancel goes back to the form, with what was typed.
    await click(boss, "Cancel"); assert.ok(await form.getByRole("radio", { name: "Pieces" }).isChecked()); await click(boss, "Save"); await click(boss, "Change unit"); await boss.getByRole("button", { name: /20 pcs.*Rice flour/ }).waitFor();
    // Past midnight, "7 days" moves on and so does today.
    await boss.clock.install({ time: new Date() }); await tab(boss, "Received"); await boss.getByRole("heading", { name: "Today" }).waitFor();
    const asked = boss.waitForRequest((r) => r.url().includes("list_receipts") && r.postDataJSON().p_to === day(1)); await boss.clock.fastForward("24:00:30"); await asked; await boss.getByRole("heading", { name: "Yesterday" }).waitFor();

    // A chef on a phone: the refusal is in view above the buttons, and there is a way out.
    const chef = await person("chef slips", { phone: true }); await signIn(chef, co.slug, "chef"); await click(chef, "Add food cooked"); await fill(chef, "What was cooked", "Bread");
    for (let n = 0; n < 5; n++) await click(chef, "Add another item");
    await chef.getByRole("combobox", { name: "Item" }).first().fill("Oil"); await chef.getByRole("option", { name: /Oil/ }).click(); await chef.getByLabel("Amount").first().fill("99"); await click(chef, "Save");
    const alert = chef.getByRole("alert").filter({ hasText: "Not enough Oil" }); await alert.waitFor(); const box = await alert.boundingBox(); assert.ok(box.y > 0 && box.y + box.height <= 844, `error at ${JSON.stringify(box)}`); await shot(chef, "error-phone");
    await chef.getByLabel("Amount").first().fill(""); await click(chef, "Save"); await chef.waitForFunction(() => document.activeElement?.getAttribute("aria-invalid") === "true"); await click(chef, "Close");
    await tab(chef, "Settings"); await shot(chef, "settings-phone"); await chef.locator("main").getByRole("button", { name: "Sign out" }).click(); await chef.getByRole("link", { name: "Enter your code" }).waitFor();

    // Arabic: a code typed with Arabic digits, the unit beside the number, and nothing too wide.
    const code = await makeCode(admin.c, 2); const ar = await person("new company ar", { lang: "ar", phone: true }); await ar.setViewportSize({ width: 340, height: 720 }); await fits(ar, "first page ar"); await ar.goto(`${app.url}/start`); await fits(ar, "code page ar");
    await ar.getByLabel("الرمز", { exact: true }).fill(code.replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d])); await click(ar, "متابعة"); await ar.getByText("مدة الاشتراك بهذا الرمز: يومان").waitFor(); await fits(ar, "new company ar"); await shot(ar, "start-phone-ar");
    const boss2 = await person("manager ar phone", { lang: "ar", phone: true }); await boss2.goto(`${app.url}/signin`); await boss2.getByLabel("معرّف الشركة").fill(co.slug); await boss2.getByLabel("اسم المستخدم").fill("boss"); await boss2.getByLabel("كلمة المرور", { exact: true }).fill(PASS); await click(boss2, "تسجيل الدخول");
    await tab(boss2, "الوارد"); await click(boss2, "إضافة وارد"); await boss2.getByRole("combobox", { name: "المادة" }).fill("Tahini"); await boss2.keyboard.press("Enter"); await boss2.getByLabel("الكمية").fill("123456"); await boss2.getByLabel("التكلفة الكلية").fill("9876543210");
    for (const label of ["الكمية", "سعر الكيلوغرام", "التكلفة الكلية"]) assert.ok(await boss2.getByLabel(label).evaluate((e) => { const c = getComputedStyle(e), s = e.nextElementSibling.getBoundingClientRect(), b = e.getBoundingClientRect(); return b.left + parseFloat(c.paddingLeft) >= s.right; }), `${label} sits on its unit`);
    await shot(boss2, "receipt-phone-ar"); await click(boss2, "حفظ"); await boss2.locator(".row-side").first().waitFor();
    await tab(boss2, "نظرة عامة"); await boss2.locator(".kpis dd").first().waitFor(); assert.deepEqual(await boss2.locator(".kpis dd").evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent)), []); await boss2.locator(".kpis").screenshot({ path: `${shots}kpis-phone-ar.png` });
    // The subscription ends while they are there: the header still fits, and help still reaches the owner.
    sql(`update app.companies set expires_at = now() - interval '1 day' where id = '${co.id}'`); await boss2.reload(); await boss2.getByRole("heading", { name: "انتهى اشتراكك" }).waitFor(); await boss2.setViewportSize({ width: 340, height: 720 }); await fits(boss2, "ended ar"); await shot(boss2, "ended-phone-ar");
    await boss2.getByLabel("الرسالة").fill("أريد التجديد"); await boss2.reload(); await boss2.getByRole("heading", { name: "انتهى اشتراكك" }).waitFor(); assert.equal(await boss2.getByLabel("الرسالة").inputValue(), "أريد التجديد"); await click(boss2, "إرسال"); await boss2.locator(".chat .mine").waitFor();
    // The owner on a phone reads one conversation at a time.
    const owner = await person("owner phone", { phone: true }); await owner.goto(`${app.url}/admin`); await fill(owner, "Email", admin.email); await fill(owner, "Password", PASS); await click(owner, "Sign in");
    await owner.getByText(/^Ended on/).first().waitFor(); await tab(owner, "Messages"); const row = owner.getByRole("button", { name: /أريد التجديد/ }).first(); await row.click(); await owner.locator(".chat li").first().waitFor(); assert.equal(await row.isVisible(), false); await shot(owner, "message-phone"); await fits(owner, "message"); await owner.locator(".split-back").click(); await row.waitFor();
  },

  async "second review: signed out, lost replies, typed dates, Back"() {
    const admin = await makeAdmin(); const co = await makeCompany(admin.c); await co.receive("Rice", 20, 40);
    const lose = (p, path) => p.route(path, async (r) => { await r.fetch(); await r.abort(); }, { times: 1 });
    const offline = (p) => p.getByRole("alert").filter({ hasText: "Can't reach the server" }).waitFor();
    // Opening the company: the first reply is lost, the second press lets them in.
    const slug = unique("lost"), code = await makeCode(admin.c, 30), boss = await person("manager lost"); await boss.goto(`${app.url}/start`);
    await fill(boss, "Code", code); await click(boss, "Continue"); await fill(boss, "Company name", "Lost Reply"); await fill(boss, "Company ID", slug); await fill(boss, "Your name", "Sara"); await fill(boss, "Username", "sara"); await fill(boss, "Password", PASS);
    await lose(boss, "**/functions/v1/account"); await click(boss, "Open account"); await offline(boss); await click(boss, "Open account"); await boss.getByRole("heading", { name: "Overview" }).waitFor();
    // Adding a user the same way. A name that really is taken is still refused.
    await tab(boss, "Users"); await click(boss, "Add user"); const d = boss.locator("dialog"); await d.getByLabel("Name", { exact: true }).fill("Ali"); await d.getByLabel("Username", { exact: true }).fill("ali");
    await lose(boss, "**/functions/v1/account"); await d.getByRole("button", { name: "Add user" }).click(); await offline(boss); await d.getByRole("button", { name: "Add user" }).click(); await boss.getByText("Ali can sign in now").waitFor(); await click(boss, "Close");
    await click(boss, "Add user"); await d.getByLabel("Name", { exact: true }).fill("Ali"); await d.getByLabel("Username", { exact: true }).fill("ali"); const add = d.getByRole("button", { name: "Add user" });
    for (let n = 0; n < 2; n++) { await add.click(); await boss.getByRole("alert").filter({ hasText: "taken" }).waitFor(); } await boss.keyboard.press("Escape");
    // Renewing, and a message to support.
    await tab(boss, "Settings"); await click(boss, "Renew with a code"); await fill(boss, "Code", await makeCode(admin.c, 30)); await lose(boss, "**/rpc/renew_with_code"); await click(boss, "Renew"); await offline(boss); await click(boss, "Renew"); await toast(boss, "Renewed until");
    assert.equal(sql(`select round(extract(epoch from expires_at - now()) / 86400) from app.companies where slug = '${slug}'`), "60");
    await tab(boss, "Help"); await fill(boss, "Message", "Hello there"); await lose(boss, "**/rpc/help_send"); await click(boss, "Send"); await offline(boss); await click(boss, "Send"); await boss.waitForFunction(() => document.querySelector("textarea").value === ""); assert.equal(await boss.locator(".chat .mine").count(), 1);

    // Dates typed on a month-first PC on the 30th, when February has no such day.
    const context = await browser.newContext({ locale: "en-US", viewport: { width: 1366, height: 820 } }); const pc = await context.newPage(); pc.setDefaultTimeout(8000); await pc.clock.setFixedTime(new Date("2026-12-30T10:00:00Z")); await signIn(pc, co.slug, "storage");
    await click(pc, "Add delivery"); await pc.getByRole("combobox", { name: "Item" }).fill("Onions"); await pc.keyboard.press("Enter"); await fill(pc, "Amount", "10"); await fill(pc, "Total cost", "5");
    const on = pc.getByLabel("Received on"); const type = async (keys) => { await on.focus(); for (let n = 0; n < 3; n++) await pc.keyboard.press("ArrowLeft"); await pc.keyboard.type(keys); };
    assert.equal(await on.inputValue(), "2026-12-30"); await type("02152026"); assert.equal(await on.inputValue(), "2026-02-15");
    await on.press("Backspace"); await click(pc, "Save"); await pc.locator(".field-error", { hasText: "Choose a date." }).waitFor();
    await fill(pc, "Received on", "0026-12-28"); await click(pc, "Save"); await pc.locator(".field-error", { hasText: "four digits" }).waitFor();
    await fill(pc, "Received on", "2026-02-15"); await click(pc, "Save"); await toast(pc, "Onions"); assert.equal(sql(`select received_on from app.receipts r join app.items i on i.id = r.item_id where i.company_id = '${co.id}' and i.name = 'Onions'`), "2026-02-15");
    await pc.getByLabel("Period").selectOption("custom"); await pc.getByLabel("From", { exact: true }).fill("2026-12-30"); await pc.getByLabel("To", { exact: true }).fill("2026-12-01"); await pc.getByText("The first date must come before the second.").waitFor(); await context.close();

    // On a phone: Back closes what is open, Cancel keeps what was typed, a tap on a chart shows its numbers.
    const m = await person("manager back", { phone: true }); await signIn(m, co.slug, "boss"); await m.locator(".chart svg").first().waitFor();
    const box = await m.locator(".chart svg").first().boundingBox(); await m.touchscreen.tap(box.x + box.width - 12, box.y + 90); await m.waitForTimeout(300); assert.ok(await m.locator(".tip").first().isVisible()); await shot(m, "chart-tap-phone");
    const back = () => m.evaluate(() => window.axialBack());
    await tab(m, "Received"); await m.getByRole("button", { name: /Rice/ }).click(); await fill(m, "Note (optional)", "two bags torn"); await click(m, "Delete"); await click(m, "Cancel"); assert.equal(await m.getByLabel("Note (optional)").inputValue(), "two bags torn");
    assert.equal(await back(), true); await m.locator("dialog").waitFor({ state: "detached" }); assert.equal(await back(), false); assert.ok(m.url().endsWith("/received"));
    await click(m, "More"); await m.locator("dialog").waitFor(); await m.goBack(); await m.locator("dialog").waitFor({ state: "detached" });

    // A new password for someone who is working: they are told, signed out, and their phone goes quiet.
    const chef = await person("chef out", { phone: true }); await signIn(chef, co.slug, "chef"); await chef.getByRole("heading", { name: "Used" }).waitFor(); await click(chef, "Add food cooked");
    let asked = 0; chef.on("request", (r) => { if (r.url().includes("/rpc/") && !r.url().includes("public_config")) asked++; });
    await account({ action: "set_password", company: co.id, member: (await rpc(co.chef, "me")).member.id, password: "another-horse-7" }, co.manager);
    await fill(chef, "What was cooked", "Soup"); await chef.getByRole("combobox", { name: "Item" }).fill("Rice"); await chef.getByRole("option", { name: /Rice/ }).click(); await fill(chef, "Amount", "1"); await click(chef, "Save");
    await toast(chef, "You have been signed out"); await chef.getByRole("link", { name: "Enter your code" }).waitFor(); assert.equal(await chef.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith("draft-")).length), 0); await chef.waitForTimeout(1500); assert.ok(asked <= 12, `${asked} calls after being signed out`);
  },
  async "last check: slow internet, slow clock, shared devices"() {
    const admin = await makeAdmin(); const co = await makeCompany(admin.c); await co.receive("Rice", 100, 200);
    // A form closed while its save is on the way must not take the next one with it.
    const boss = await person("manager slow"); await signIn(boss, co.slug, "boss"); await tab(boss, "Received"); const item = boss.getByRole("combobox", { name: "Item" });
    const slow = (ms) => boss.route("**/rpc/add_receipt", async (r) => { const reply = await r.fetch(); await new Promise((ok) => setTimeout(ok, ms)); await r.fulfill({ response: reply }); }, { times: 1 });
    const delivery = async (name, qty) => { await item.fill(name); await boss.keyboard.press("Enter"); await fill(boss, "Amount", qty); await fill(boss, "Total cost", "10"); };
    await click(boss, "Add delivery"); await delivery("Mint", "5"); await slow(1500); await click(boss, "Save"); await boss.keyboard.press("Escape");
    await click(boss, "Add delivery"); await delivery("Thyme", "7"); await toast(boss, "Mint"); await boss.waitForTimeout(200); assert.equal(await item.inputValue(), "Thyme");
    await boss.keyboard.press("Escape"); await click(boss, "Add delivery"); assert.equal(await item.inputValue(), "Thyme");
    await click(boss, "Save"); await click(boss, "Yes, save it too"); await toast(boss, "Thyme"); assert.deepEqual([(await co.item("Mint")).received, (await co.item("Thyme")).received], [5, 7]);
    // Refused after it was closed: still said.
    await tab(boss, "Used"); await click(boss, "Add food cooked"); await fill(boss, "What was cooked", "Soup"); await item.fill("Mint"); await boss.keyboard.press("Enter"); await fill(boss, "Amount", "5"); await co.use([["Mint", 3]]);
    await boss.route("**/rpc/add_usage", async (r) => { const reply = await r.fetch(); await new Promise((ok) => setTimeout(ok, 800)); await r.fulfill({ response: reply }); }, { times: 1 }); await click(boss, "Save"); await boss.keyboard.press("Escape"); await toast(boss, "Not enough Mint");

    // A name that is taken stays taken, however often the button is pressed and whatever the password.
    await tab(boss, "Users"); await click(boss, "Add user"); const d = boss.locator("dialog"); await d.getByLabel("Name", { exact: true }).fill("Omar"); await d.getByLabel("Username", { exact: true }).fill("storage"); await d.getByLabel("Password", { exact: true }).fill(PASS);
    for (let n = 0; n < 3; n++) { await d.getByRole("button", { name: "Add user" }).click(); await boss.waitForTimeout(400); } await boss.getByRole("alert").filter({ hasText: "taken" }).waitFor(); await boss.keyboard.press("Escape");

    // The server says the pass has ended, in two windows at once: both get a new one and nobody is signed out.
    const two = await boss.context().newPage(); two.setDefaultTimeout(8000); await two.goto(`${app.url}/available`); await two.getByRole("button", { name: /Rice/ }).waitFor();
    const spoil = (p) => p.evaluate(() => { const k = "axialkitchen-session", s = JSON.parse(localStorage.getItem(k)); s.access_token = s.access_token.slice(0, -6) + "AAAAAA"; localStorage.setItem(k, JSON.stringify(s)); });
    for (let round = 0; round < 3; round++) { await spoil(boss); await Promise.all([boss, two].map((p) => p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))))); await Promise.all([tab(boss, round % 2 ? "Received" : "Customers"), tab(two, round % 2 ? "Received" : "Customers")]); await boss.waitForTimeout(700); }
    for (const p of [boss, two]) assert.equal(await p.getByRole("link", { name: "Enter your code" }).count(), 0);
    await tab(boss, "Users"); await click(boss, "Add user"); await d.getByLabel("Name", { exact: true }).fill("Zain"); await d.getByLabel("Username", { exact: true }).fill("zain"); await spoil(boss); await d.getByRole("button", { name: "Add user" }).click(); await boss.getByText("Zain can sign in now").waitFor(); await click(boss, "Close");

    // Signing out here leaves the other phone alone, says nothing alarming, and the next person starts clean.
    const phone = await person("manager phone", { phone: true }); await signIn(phone, co.slug, "boss"); await phone.getByRole("heading", { name: "Overview" }).waitFor();
    await two.close(); await tab(boss, "Used"); await click(boss, "Add food cooked"); await fill(boss, "What was cooked", "Secret stew"); await boss.keyboard.press("Escape"); await boss.locator("aside").getByRole("button", { name: "Sign out" }).click(); await boss.getByRole("link", { name: "Enter your code" }).waitFor(); await boss.waitForTimeout(300); assert.equal(await boss.locator(".toast", { hasText: "signed out" }).count(), 0);
    await tab(phone, "Received"); await phone.getByText("Thyme").first().waitFor();
    // Signed out while the device slept: told on waking, and nothing of theirs is left.
    await click(phone, "Add delivery"); await fill(phone, "Note (optional)", "private"); await phone.keyboard.press("Escape");
    await account({ action: "set_password", company: co.id, member: (await rpc(co.manager, "me")).member.id, password: "another-horse-8" }, co.manager);
    await phone.evaluate(() => { const k = "axialkitchen-session", s = JSON.parse(localStorage.getItem(k)); s.expires_at = 1; localStorage.setItem(k, JSON.stringify(s)); }); await phone.reload(); await toast(phone, "You have been signed out"); assert.equal(await phone.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith("draft-")).length), 0);
    // A finger slid over a chart leaves nothing behind after a tap elsewhere; an old code says only that it is used.
    const chefCode = await makeCode(admin.c, 30); await rpc(await (async () => { const { signIn: enter } = await import("../tests/helpers.ts"); return enter("boss", co.slug, "another-horse-8"); })(), "renew_with_code", { p_code: chefCode });
    await phone.goto(`${app.url}/start`); await fill(phone, "Code", chefCode); await click(phone, "Continue"); await phone.getByRole("alert").filter({ hasText: "your company is open" }).waitFor();
    const own = await person("owner date"); await own.goto(`${app.url}/admin`); await fill(own, "Email", admin.email); await fill(own, "Password", PASS); await click(own, "Sign in"); await tab(own, "Codes"); await click(own, "Make codes"); await own.getByLabel("Must be used before the end of").fill(""); await own.locator("dialog").getByRole("button", { name: "Make codes" }).click(); await own.getByRole("alert").filter({ hasText: "from today on" }).waitFor();
  },
  async "two kitchens on one computer"() {
    const admin = await makeAdmin(), pc = await person("shared pc");
    const make = async (mark, size) => {
      const co = await makeCompany(admin.c), send = (who, name, args) => rpc(co[who], name, { p_company: co.id, ...args });
      await send("storage", "add_receipt", { p_item: "Rice", p_unit: "kg", p_qty: 100, p_total: 1000 * size, p_on: day(), p_note: mark });
      await send("chef", "add_usage", { p_dish: `Stew ${mark}`, p_meal: "lunch", p_on: day(), p_lines: [{ item: (await co.item("Rice")).id, qty: 10 }] });
      await send("chef", "add_headcount", { p_on: day(), p_meal: "lunch", p_customers: size, p_employees: 0, p_contractors: [{ name: `Crew ${mark}`, workers: 2 }] });
      await send("manager", "update_company", { p_name: `Kitchen ${mark}` }); await rpc(co.manager, "help_send", { p_body: `Hello ${mark}` });
      await account({ action: "add_member", company: co.id, username: "extra", full_name: `Extra ${mark}`, role: "chef", password: PASS }, co.manager);
      return co;
    };
    const [a, b] = await Promise.all([make("only-a", 111), make("only-b", 222)]);
    /** Everything shown on every tab, and everything this window keeps. */
    const walk = async () => {
      let text = "";
      for (const w of ["Overview", "Received", "Used", "Available", "Customers", "Users", "History", "Settings", "Help"]) { await tab(pc, w); await pc.locator("h1:visible").first().waitFor(); await pc.waitForTimeout(350); await pc.locator(".loading").waitFor({ state: "detached" }); text += await pc.locator("body").innerText(); }
      return text + await pc.evaluate(() => JSON.stringify(sessionStorage) + [...document.querySelectorAll("input, textarea")].map((e) => e.value).join(" "));
    };
    const only = (text, mine, theirs, when) => { assert.ok(text.split(mine).length > 8, `${when}: ${mine} is missing`); assert.ok(!text.includes(theirs), `${when}: ${theirs} is still there: ${text.slice(Math.max(0, text.indexOf(theirs) - 80), text.indexOf(theirs) + 40)}`); };
    const unfinished = async (mark) => { await tab(pc, "Received"); await click(pc, "Add delivery"); await fill(pc, "Note (optional)", `half typed ${mark}`); await pc.keyboard.press("Escape"); await tab(pc, "Help"); await pc.getByRole("textbox").fill(`half typed ${mark}`); };

    await signIn(pc, a.slug, "boss"); await pc.getByRole("heading", { name: "Overview" }).waitFor(); await unfinished("only-a"); only(await walk(), "only-a", "only-b", "first manager");
    await pc.locator("aside").getByRole("button", { name: "Sign out" }).click(); await pc.getByRole("link", { name: "Enter your code" }).waitFor();
    await signIn(pc, b.slug, "boss"); await pc.getByRole("heading", { name: "Overview" }).waitFor(); await unfinished("only-b"); only(await walk(), "only-b", "only-a", "second manager");
    await tab(pc, "Overview"); const [file] = await Promise.all([pc.waitForEvent("download"), click(pc, "Export to Excel")]); await file.saveAs(`${shots}only-b.xlsx`);
    const cells = execFileSync("unzip", ["-p", `${shots}only-b.xlsx`], { encoding: "latin1" }); assert.ok(cells.includes("only-b")); assert.ok(!cells.includes("only-a"));
    // Another window signs the first manager in again while this one sleeps: this one wakes up as theirs, and clean.
    const session = await a.manager.auth.getSession(); await tab(pc, "Help");
    await pc.evaluate((s) => { localStorage.setItem("axialkitchen-session", s); document.dispatchEvent(new Event("visibilitychange", { bubbles: true })); }, JSON.stringify(session.data.session));
    await pc.locator("aside", { hasText: "Kitchen only-a" }).waitFor(); only(await walk(), "only-a", "only-b", "after waking up");
  },

  /** The internet is slow, the next person is already signed in, and only then do the last one's answers arrive. */
  async "late answers on one computer"() {
    const admin = await makeAdmin(), pc = await person("late pc"); const [a, b] = await Promise.all([makeCompany(admin.c), makeCompany(admin.c)]);
    /** Lets a request reach the server and keeps its answer until `let go`. */
    const hold = async (url, method = "POST") => {
      let go, sent; const gate = new Promise((ok) => { go = ok; }), there = new Promise((ok) => { sent = ok; });
      await pc.route(url, async (r) => { if (r.request().method() !== method) return r.fallback(); const res = await r.fetch(); sent(); await gate; await r.fulfill({ response: res }).catch(() => {}); });
      return { there, go: async () => { go(); await pc.waitForTimeout(900); await pc.unroute(url); } };
    };
    // By the links, as people do: loading the page again would drop the answers by itself.
    const next = async (co, who, head) => { await pc.getByRole("link", { name: "Enter your code" }).waitFor(); await pc.getByRole("link", { name: "Sign in", exact: true }).click(); await fill(pc, "Company ID", co.slug); await fill(pc, "Username", who); await fill(pc, "Password", PASS); await click(pc, "Sign in"); await pc.getByRole("heading", { name: head, level: 1 }).waitFor(); };
    const out = () => pc.locator("aside").getByRole("button", { name: "Sign out" }).click(), screen = () => pc.locator("body").innerText();
    const opens = (co, who, password) => apiSignIn(who, co.slug, password).then(() => true, () => false);
    const newPassword = async (fresh) => { await tab(pc, "Settings"); await click(pc, "Change my password"); await fill(pc, "Current password", PASS); await fill(pc, "New password", fresh); await click(pc, "Save"); };

    // A password change half done: it must not land on the account of whoever is there when it goes on.
    await next(a, "boss", "Overview"); let late = await hold("**/auth/v1/token?grant_type=password"); await newPassword("first-managers-1"); await late.there;
    await click(pc, "Close"); await out(); await pc.unroute("**/auth/v1/token?grant_type=password"); await next(b, "boss", "Overview"); await late.go();
    assert.deepEqual([await opens(b, "boss", PASS), await opens(b, "boss", "first-managers-1"), await opens(a, "boss", PASS)], [true, false, true]);
    await out();
    // The server's answer to a new password holds a whole session: it must not sign the manager in again over the chef.
    await next(a, "boss", "Overview"); late = await hold("**/auth/v1/user*", "PUT"); await pc.route("**/auth/v1/logout*", (r) => r.abort()); await newPassword("first-managers-2"); await late.there;
    await click(pc, "Close"); await out(); await next(a, "chef", "Used"); await late.go(); await pc.unroute("**/auth/v1/logout*");
    assert.deepEqual(await pc.evaluate(() => JSON.parse(localStorage.getItem("axialkitchen-session")).user.email.split("@")[0]), "chef"); assert.doesNotMatch(await screen(), /Overview|IQD/);
    // What a save has to say is for the person who pressed Save.
    await click(pc, "Sign out"); await next(b, "boss", "Overview"); await tab(pc, "Received"); late = await hold("**/rpc/add_receipt"); await click(pc, "Add delivery"); await pc.getByRole("combobox", { name: "Item" }).fill("Secret"); await pc.keyboard.press("Enter"); await fill(pc, "Amount", "5"); await fill(pc, "Total cost", "5000"); await click(pc, "Save"); await late.there;
    await click(pc, "Close"); await out(); await next(a, "chef", "Used"); await late.go(); assert.doesNotMatch(await screen(), /Secret|Saved/); assert.equal((await b.item("Secret")).received, 5); assert.equal(sql(`select count(*) from app.items where company_id = '${a.id}'`), "0");
    // Signing out works at once when the pass ran out while the PC slept without internet.
    await click(pc, "Sign out"); await next(b, "boss", "Overview"); await pc.evaluate(() => { const s = JSON.parse(localStorage.getItem("axialkitchen-session")); s.expires_at = 1; localStorage.setItem("axialkitchen-session", JSON.stringify(s)); });
    await pc.context().setOffline(true); await out(); await pc.getByRole("link", { name: "Enter your code" }).waitFor({ timeout: 1500 }); assert.equal(await pc.evaluate(() => localStorage.getItem("axialkitchen-session")), null); await pc.context().setOffline(false);
    // A browser that was cleared closes the page too.
    await next(b, "boss", "Overview"); await pc.evaluate(() => { localStorage.clear(); document.dispatchEvent(new Event("visibilitychange", { bubbles: true })); }); await pc.getByRole("link", { name: "Enter your code" }).waitFor({ timeout: 1500 });
  },
};

/** What an authenticator app would show, `step` half-minutes from now. */
function totp(secret, step = 0) {
  const bits = [...secret.replace(/\W/g, "")].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const time = Buffer.alloc(8); time.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + step));
  const h = createHmac("sha1", Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)))).update(time).digest(); const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0");
}

const only = process.argv.slice(2);
const results = await Promise.all(Object.entries(parts).filter(([n]) => !only.length || only.some((o) => n.toLowerCase().includes(o))).map(async ([name, run]) => {
  const t = Date.now();
  try { await run(); return `PASS  ${name} (${Math.round((Date.now() - t) / 1000)}s)`; } catch (e) {
    process.exitCode = 1;
    for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${shots}fail-${name.slice(0, 8)}-${browser.contexts().indexOf(c)}.png` }).catch(() => {});
    return `FAIL  ${name}\n      ${String(e.stack).split("\n").slice(0, 14).join("\n      ")}`;
  }
}));
console.log(results.join("\n"));
if (problems.length) { process.exitCode = 1; console.log("Problems seen in the browser:\n" + [...new Set(problems)].map((p) => "  " + p).join("\n")); }
await browser.close(); app.close();
