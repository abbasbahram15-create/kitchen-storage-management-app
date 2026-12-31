import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";

// Minutes since 1970: always rises, so "newer" never depends on anyone remembering to bump a number.
const build = Number(process.env.BUILD) || Math.floor(Date.now() / 60_000);
const out = process.env.OUT ?? "dist";

/** Makes out/site: the starter for the owner's website and the Android app, told which database is ours. It works from
 *  any host and any folder, because its rules are in the page itself and all its links are relative. */
const starter = (database: string, key: string): Plugin => ({
  name: "starter", apply: "build",
  closeBundle() {
    const code = `${database}/storage/v1/object/public/app/`;
    const rules = [
      "default-src 'none'", `script-src 'self' ${code}`, `style-src 'self' 'unsafe-inline' ${code}`, `font-src ${code}`, "img-src 'self' data: blob:",
      `connect-src ${database}`, "manifest-src 'self'", "worker-src 'self' blob:", "base-uri 'none'", "form-action 'self'",
    ].join("; ");
    rmSync(`${out}/site`, { recursive: true, force: true }); mkdirSync(`${out}/site`, { recursive: true });
    for (const f of readdirSync("site")) {
      if (!/\.(html|js)$/.test(f)) { copyFileSync(`site/${f}`, `${out}/site/${f}`); continue; }
      writeFileSync(`${out}/site/${f}`, readFileSync(`site/${f}`, "utf8").replace("%RULES%", rules).replace("%DATABASE%", database).replace("%KEY%", key));
    }
    writeFileSync(`${out}/build.json`, JSON.stringify({ build, database, key }));
  },
});

// out/app is the app itself. It goes to the database's public store, see scripts/release.mjs.
export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_KEY) throw new Error("Set VITE_SUPABASE_URL and VITE_SUPABASE_KEY (see .env.example)");
  return {
    plugins: [react(), starter(new URL(env.VITE_SUPABASE_URL).origin, env.VITE_SUPABASE_KEY)],
    define: { __BUILD__: build },
    base: command === "build" ? "./" : "/",
    publicDir: command === "build" ? false : "site",
    build: {
      target: "es2020", assetsInlineLimit: 0, chunkSizeWarningLimit: 700, outDir: `${out}/app`, emptyOutDir: true, cssCodeSplit: false, modulePreload: { polyfill: false },
      rollupOptions: { input: { main: "src/main.tsx" }, output: { entryFileNames: "main.js", chunkFileNames: "[name]-[hash].js", assetFileNames: (a) => (a.names[0]?.endsWith(".css") ? "main.css" : "[name]-[hash][extname]") } },
    },
  };
});
