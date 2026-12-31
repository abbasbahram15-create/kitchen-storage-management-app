import { afterAll, describe, expect, it } from "vitest";
import { client, makeAdmin, makeCompany, PUBLIC_KEY, rpc, key, sql, URL } from "./helpers";

// The store holds the code every device runs. Whoever could write there would own the app.
const store = `${URL}/storage/v1/object`, tomorrow = Number(sql("select greatest(build, 1) from app.config")) + 1;
const put = (path: string, { bucket = "app", method = "POST", token = "", headers = {} }: { bucket?: string; method?: string; token?: string; headers?: Record<string, string> } = {}) =>
  fetch(`${store}/${bucket}/${path}`, { method, headers: { apikey: PUBLIC_KEY, "content-type": "text/javascript", ...(token && { authorization: `Bearer ${token}` }), ...headers }, ...(method !== "DELETE" && { body: "alert(1)" }) });
const read = async (path: string) => { const r = await fetch(`${store}/public/app/${path}`); return r.ok ? r.text() : null; };
afterAll(() => { sql("delete from app.release where id"); });

describe("the app's own code", () => {
  it("lets nobody add, change or list files when no release is being made", async () => {
    sql("delete from app.release where id");
    const admin = await makeAdmin(), co = await makeCompany(admin.c), live = sql("select folder from app.config");
    const tokens = ["", ...(await Promise.all([admin.c, co.manager, co.chef].map(async (c) => (await c.auth.getSession()).data.session!.access_token)))];
    for (const token of tokens) {
      for (const path of ["x.js", "/main.js", `${live || "1-a"}/extra.js`, `${live || "1-a"}/main.js`]) {
        expect((await put(path, { token })).ok, path).toBe(false);
        expect((await put(path, { token, method: "PUT" })).ok, path).toBe(false);
        expect((await put(path, { token, headers: { "x-upsert": "true" } })).ok, path).toBe(false);
      }
      const list = await fetch(`${store}/list/app`, { method: "POST", headers: { apikey: PUBLIC_KEY, "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify({ prefix: "", limit: 100 }) });
      expect(await list.json().then((x) => (Array.isArray(x) ? x : []))).toEqual([]);
      expect((await fetch(`${URL}/storage/v1/bucket`, { method: "POST", headers: { apikey: PUBLIC_KEY, "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify({ id: "mine", name: "mine", public: true }) })).ok).toBe(false);
    }
  });
  it("opens only the folder of the release being made, and closes it for good", async () => {
    const folder = sql(`select app.start_release(${tomorrow})`);
    expect(folder).toMatch(new RegExp(`^${tomorrow}-[0-9a-f]{32}$`));
    expect((await put(`${tomorrow}-${"0".repeat(32)}/main.js`)).ok, "a guessed folder").toBe(false);
    expect((await put(`${folder}x/main.js`)).ok).toBe(false);
    expect((await put(`other/${folder}/main.js`)).ok).toBe(false);
    expect(() => sql(`select app.finish_release('${folder}')`), "nothing was uploaded").toThrow();
    for (const f of ["main.js", "main.css"]) expect((await put(`${folder}/${f}`)).ok, f).toBe(true);
    expect(await read(`${folder}/main.js`)).toBe("alert(1)");
    // Not even with the folder's name can a file be swapped or taken away once it is there.
    for (const o of [{}, { method: "PUT" }, { headers: { "x-upsert": "true" } }]) expect((await put(`${folder}/main.js`, o)).ok).toBe(false);
    await put(`${folder}/main.js`, { method: "DELETE" }); expect(await read(`${folder}/main.js`)).toBe("alert(1)");
    // Going live is tried without keeping it, so the walk-throughs still find the real app.
    const [said, build, now, apk, open] = sql(`begin; select app.finish_release('${folder}', 7, 'https://x.example/a.apk'); select build, folder, min_apk, (select count(*) from app.release) from app.config; rollback`).split(/[\n|]/);
    expect([said, build, now, apk, open]).toEqual([`Build ${tomorrow} is live`, String(tomorrow), folder, "7", "0"]);
    expect(() => sql(`begin; select app.finish_release('${folder}', 7); rollback`), "an app without an address").toThrow();
    sql("update app.release set until = now() - interval '1 second' where id");
    expect((await put(`${folder}/late.js`)).ok, "after half an hour").toBe(false);
    sql("delete from app.release where id");
    expect((await put(`${folder}/late.js`)).ok).toBe(false);
    expect(() => sql(`select app.finish_release('${folder}')`)).toThrow();
  });
  it("only goes forward", () => { expect(() => sql(`begin; update app.config set build = 100 where id; select app.start_release(100); rollback`)).toThrow(); });
  it("cannot be started from outside the database", async () => {
    const admin = await makeAdmin();
    for (const c of [client(), admin.c]) for (const [name, args] of Object.entries({ start_release: { p_build: 2e9 }, finish_release: { p_folder: "x" }, may_upload: { p_bucket: "app", p_name: "x" } })) {
      expect((await c.rpc(name, args)).error).toBeTruthy(); expect((await c.schema("app" as any).rpc(name, args)).error).toBeTruthy();
    }
    for (const who of ["anon", "authenticated", "service_role"]) expect(sql(`select has_function_privilege('${who}', 'app.start_release(int)', 'execute'), has_function_privilege('${who}', 'app.finish_release(text,int,text)', 'execute'), has_table_privilege('${who}', 'app.release', 'select,insert,update,delete')`), who).toBe("f|f|f");
  });
  it("tells everyone the version and the address, and takes only a real web address", async () => {
    const admin = await makeAdmin(), now = await rpc(client(), "public_config");
    expect(now).toMatchObject({ build: expect.any(Number), folder: expect.any(String), site: expect.any(String) });
    const save = (site: string) => key(rpc(admin.c, "admin_save_config", { p: { ...now, price_month: "100", price_year: "1000", site } }));
    for (const bad of ["javascript:alert(1)", "http://x.example", "kitchen", "https://", "https://a b.example", "https://nodot"]) expect(await save(bad), bad).toBe("err.site");
    expect(await save("https://kitchen.example.com/app/")).toBe("allowed"); expect((await rpc(client(), "public_config")).site).toBe("https://kitchen.example.com/app/"); expect(await save(now.site)).toBe("allowed");
  });
});
