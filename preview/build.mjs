// Makes dist-preview/: the real screens on sample data, for showing before or without the live system.
// index.html is the bar on top, app.html is the whole app in one file.   node preview/build.mjs
import { copyFileSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { build } from "vite";

const here = (p) => fileURLToPath(new URL(p, import.meta.url)), out = here("../dist-preview");
const swap = { name: "stand-ins", enforce: "pre", resolveId: (id) => (id === "@supabase/supabase-js" ? here("server.ts") : /\/lib\/install$/.test(id) ? here("install.ts") : null) };
const result = await build({
  root: here("."), configFile: false, publicDir: false, logLevel: "warn", plugins: [swap, react()],
  define: { __BUILD__: 1, "import.meta.env.VITE_SUPABASE_URL": '"https://sample.invalid"', "import.meta.env.VITE_SUPABASE_KEY": '"sample"' },
  build: { target: "es2022", write: false, assetsInlineLimit: 1e6, cssCodeSplit: false, modulePreload: false, rollupOptions: { input: here("app.html"), output: { codeSplitting: false } } },
});
const files = result.output, script = files.filter((f) => f.type === "chunk"), css = files.find((f) => f.fileName.endsWith(".css"));
if (script.length !== 1 || !css) throw new Error(`Expected one script and one stylesheet, got ${files.map((f) => f.fileName)}`);
const page = readFileSync(here("app.html"), "utf8")
  .replace("</head>", () => `<style>${css.source}</style></head>`)
  .replace(/<script type="module".*?<\/script>/, () => `<script type="module">${script[0].code.replace(/<\/script/gi, "<\\/script")}</script>`);
rmSync(out, { recursive: true, force: true });
(await import("node:fs")).mkdirSync(out);
writeFileSync(`${out}/app.html`, page);
copyFileSync(here("index.html"), `${out}/index.html`);
console.log(`dist-preview/ ready, ${Math.round(page.length / 1024)} KB`);
