// Makes a new version and puts it where every device gets it: the app's public store in the live database project.
// The owner's website only has the starter (dist/site) and is not touched.
//   npm run release                   build and check. Prints the first line to run in the live database
//   npm run release -- --apk          the same with a new Android app (raise versionCode in android/app/build.gradle first)
//   npm run release -- send <folder>  upload to the folder that line gave, and check. Prints the last line to run
//   npm run release -- local          publish what is in dist/ to the database on this computer, for the walk-throughs
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { extname, resolve } from "node:path";

const out = process.env.OUT ?? "dist", apk = "AxialKitchen.apk";
const fail = (why) => { console.error(`\nNot published: ${why}`); process.exit(1); };
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: "inherit", ...opts });
const made = () => JSON.parse(readFileSync(`${out}/build.json`, "utf8"));
const TYPES = { ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".apk": "application/vnd.android.package-archive" };

/** Uploads every file, then reads each one back the way a browser on the owner's website does. */
async function send(folder) {
  const { build, database, key } = made(), files = readdirSync(`${out}/app`);
  if (!folder?.startsWith(`${build}-`)) fail(`dist/ holds build ${build}, but the folder is ${folder}`);
  for (const f of files) {
    const type = TYPES[extname(f)] ?? fail(`what kind of file is ${f}?`), body = readFileSync(`${out}/app/${f}`);
    const put = await fetch(`${database}/storage/v1/object/app/${folder}/${f}`, { method: "POST", headers: { apikey: key, "content-type": type, "cache-control": "max-age=31536000" }, body });
    // A second try after a lost connection finds the file there already. What counts is what comes back.
    if (!put.ok && !/exists|Duplicate/i.test(await put.clone().text())) fail(`${f}: ${put.status} ${await put.text()}`);
    const got = await fetch(`${database}/storage/v1/object/public/app/${folder}/${f}`, { headers: { origin: "https://example.com" } });
    if (!got.ok || !Buffer.from(await got.arrayBuffer()).equals(body)) fail(`${f} did not arrive as it was sent`);
    if (!got.headers.get("content-type")?.startsWith(type)) fail(`${f} is served as ${got.headers.get("content-type")}`);
    if (got.headers.get("access-control-allow-origin") !== "*") fail(`${f} may not be used from the owner's website`);
  }
  console.log(`${files.length} files are there and right.`);
  return files.includes(apk) ? `, ${made().apk}, '${database}/storage/v1/object/public/app/${folder}/${apk}'` : "";
}

const [what, folder] = process.argv.slice(2);
if (what === "local") {
  const sql = (q) => execFileSync("psql", ["postgresql://postgres:postgres@127.0.0.1:54322/postgres", "-qAtX", "-v", "ON_ERROR_STOP=1", "-c", q], { encoding: "utf8" }).trim();
  if (!made().database.includes("127.0.0.1")) fail("dist/ was made for the live database. Run npm run build");
  sql("update app.config set build = 0 where id"); // the same build may be published again here
  const to = sql(`select app.start_release(${made().build})`);
  console.log(sql(`select app.finish_release('${to}'${await send(to)})`));
} else if (what === "send") {
  const last = await send(folder);
  console.log(`\nNow run this in the live database. From that moment everyone has to use the new version:\n  select app.finish_release('${folder}'${last});`);
} else {
  if (!existsSync(".env.live")) fail("create .env.live from .env.example with the live Supabase address and publishable key");
  const env = Object.fromEntries(readFileSync(".env.live", "utf8").split("\n").filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(env.VITE_SUPABASE_URL ?? "")) fail("VITE_SUPABASE_URL is not a live Supabase address");
  if (!/^sb_publishable_/.test(env.VITE_SUPABASE_KEY ?? "")) fail("VITE_SUPABASE_KEY must be the publishable key, never the secret one");
  run("npx", ["tsc", "--noEmit"]);
  run("npx", ["vite", "build", "--logLevel", "warn"], { env: { ...process.env, ...env } }); // wins over .env.local, which points at this computer

  const code = [`${out}/app`, `${out}/site`].flatMap((d) => readdirSync(d).filter((f) => /\.(js|html|css)$/.test(f)).map((f) => readFileSync(`${d}/${f}`, "utf8"))).join("");
  if (!code.includes(env.VITE_SUPABASE_URL) || /127\.0\.0\.1:54321/.test(code)) fail("the app points at the wrong database");
  // The Supabase library itself contains the bare words, so look for whole keys.
  const tokens = (code.match(/eyJ[\w-]+\.eyJ[\w-]+/g) ?? []).map((k) => Buffer.from(k.split(".")[1], "base64url").toString());
  if (/sb_secret_[\w-]{8,}/.test(code) || tokens.some((k) => k.includes("service_role"))) fail("a secret key is inside the app");
  if (/%(RULES|DATABASE|KEY)%/.test(code)) fail("the starter was not filled in");

  if (what === "--apk") {
    const live = await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/rpc/public_config`, { method: "POST", headers: { apikey: env.VITE_SUPABASE_KEY, "content-type": "application/json" }, body: "{}" });
    if (!live.ok) fail(`the live database does not say which Android app is current (${live.status})`);
    if (!existsSync("android/keystore.properties")) fail("the signing key is missing. Put axialkitchen.keystore and keystore.properties in android/. A different key makes an app that phones refuse to install over the old one");
    run("gradle", ["--no-daemon", "-q", ":app:assembleRelease", ":app:lintRelease", `-Pstarter=${resolve(out, "site")}`], { cwd: "android" });
    const from = "android/app/build/outputs/apk/release", { min_apk, apk_url } = await live.json(), now = apk_url ? min_apk : 0; // no address yet: this is the first one
    // The number inside the app that was built. Telling phones to install a higher one would stop them all.
    const version = JSON.parse(readFileSync(`${from}/output-metadata.json`, "utf8")).elements[0].versionCode;
    if (version <= now) fail(`phones already have Android app number ${now}. Raise versionCode in android/app/build.gradle above it, then run this again`);
    copyFileSync(`${from}/app-release.apk`, `${out}/app/${apk}`);
    writeFileSync(`${out}/build.json`, JSON.stringify({ ...made(), apk: version }));
  }
  console.log(`\nBuild ${made().build} is ready in ${out}/.\n1. Run in the live database, it answers with a folder:\n   select app.start_release(${made().build});\n2. npm run release -- send <folder>`);
}
