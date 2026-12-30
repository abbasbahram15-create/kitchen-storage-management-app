// Makes the files to publish, and refuses if anything about them is wrong.
//   npm run release            the site
//   npm run release -- --apk   the site and a new Android app (raise versionCode in android/app/build.gradle first)
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";

const fail = (why) => { console.error(`\nNot ready to publish: ${why}`); process.exit(1); };
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: "inherit", ...opts });

if (!existsSync(".env.production")) fail("create .env.production from .env.example with the live Supabase address and publishable key");
const env = Object.fromEntries(readFileSync(".env.production", "utf8").split("\n").filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(env.VITE_SUPABASE_URL ?? "")) fail("VITE_SUPABASE_URL is not a live Supabase address");
if (!/^(sb_publishable_|eyJ)/.test(env.VITE_SUPABASE_KEY ?? "") || /service_role/.test(Buffer.from((env.VITE_SUPABASE_KEY.split(".")[1] ?? ""), "base64").toString())) fail("VITE_SUPABASE_KEY must be the publishable key, never the secret one");

if (process.argv.includes("--apk")) {
  if (!existsSync("android/keystore.properties")) fail("the signing key is missing. Put axialkitchen.keystore and keystore.properties in android/. A different key makes an app that phones refuse to install over the old one");
  run("gradle", ["--no-daemon", "-q", ":app:assembleRelease", ":app:lintRelease"], { cwd: "android" });
  mkdirSync("public/download", { recursive: true });
  copyFileSync("android/app/build/outputs/apk/release/app-release.apk", "public/download/AxialKitchen.apk");
}

run("npx", ["tsc", "--noEmit"]);
run("npx", ["vite", "build"], { env: { ...process.env, ...env } }); // wins over .env.local, which points at this computer

const { build } = JSON.parse(readFileSync("dist/version.json", "utf8"));
const headers = readFileSync("dist/_headers", "utf8");
const code = readdirSync("dist/assets").filter((f) => f.endsWith(".js")).map((f) => readFileSync(`dist/assets/${f}`, "utf8")).join("");
if (!headers.includes(`connect-src 'self' ${env.VITE_SUPABASE_URL};`)) fail("the security headers do not name the live database");
if (!code.includes(env.VITE_SUPABASE_URL) || /127\.0\.0\.1:54321/.test(code)) fail("the app points at the wrong database");
// The Supabase library itself contains the bare words, so look for whole keys.
const tokens = (code.match(/eyJ[\w-]+\.eyJ[\w-]+/g) ?? []).map((k) => Buffer.from(k.split(".")[1], "base64url").toString());
if (/sb_secret_[\w-]{8,}/.test(code) || tokens.some((k) => k.includes("service_role"))) fail("a secret key is inside the app");
if (!existsSync("dist/download/AxialKitchen.apk")) console.warn("Note: there is no Android app in this release (public/download/AxialKitchen.apk).");

console.log(`
Ready: dist/ is build ${build}.
1. Deploy dist/ to the Netlify project "axialkitchen".
2. Check https://axialkitchen.netlify.app/version.json says ${build}.
3. Then make everyone update, by running this in the live database:
   update app.config set min_build = ${build} where id;`);
if (process.argv.includes("--apk")) {
  const version = readFileSync("android/app/build.gradle", "utf8").match(/versionCode (\d+)/)[1];
  console.log(`4. For the new Android app, also run:
   update app.config set min_apk = ${version}, apk_url = 'https://axialkitchen.netlify.app/download/AxialKitchen.apk' where id;`);
}
