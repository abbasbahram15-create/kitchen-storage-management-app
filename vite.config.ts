import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";

// Minutes since 1970: always rises, so "newer" never depends on anyone remembering to bump a number.
const build = Number(process.env.BUILD) || Math.floor(Date.now() / 60_000);

/** Writes the files that only exist once the build number and database address are known. */
const siteFiles = (supabaseUrl: string): Plugin => ({
  name: "site-files",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ build }) });
    const csp = [
      "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'",
      `connect-src 'self' ${supabaseUrl}`, "worker-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
    ].join("; ");
    this.emitFile({
      type: "asset", fileName: "_headers", source: `/*
  Content-Security-Policy: ${csp}
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
  Cache-Control: no-cache
/assets/*
  Cache-Control: public, max-age=31536000, immutable
`,
    });
    this.emitFile({ type: "asset", fileName: "_redirects", source: "/assets/* /404.html 404\n/* /index.html 200\n" });
  },
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_KEY) throw new Error("Set VITE_SUPABASE_URL and VITE_SUPABASE_KEY (see .env.example)");
  return {
    plugins: [react(), siteFiles(new URL(env.VITE_SUPABASE_URL).origin)],
    define: { __BUILD__: build },
    build: { target: "es2020", assetsInlineLimit: 0 },
  };
});
