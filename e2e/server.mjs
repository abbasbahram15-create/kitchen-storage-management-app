// Serves dist/ the way Netlify does: the same headers, the same fallbacks.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };

export async function serve(dir) {
  const site = { build: null };
  const headers = Object.fromEntries((await readFile(join(dir, "_headers"), "utf8")).split("/assets/*")[0].split("\n").slice(1).filter(Boolean).map((l) => { const i = l.indexOf(":"); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
  delete headers["Strict-Transport-Security"]; // plain http here
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (path === "/version.json" && site.build) return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ build: site.build }));
    const send = async (file, status) => {
      const body = await readFile(join(dir, file));
      res.writeHead(status, { ...headers, "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(body);
    };
    try { await send(path === "/" ? "index.html" : path, 200); } catch { await (path.startsWith("/assets/") ? send("404.html", 404) : send("index.html", 200)); }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${server.address().port}`, site, close: () => server.close() };
}
