// The plainest website there could be: the starter in some folder, "not found" for everything else, no special rules.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
/** One of the starter's files, for the website here or for the Android app, which has them inside it. */
export async function file(dir, path) {
  try { return { status: 200, headers: { "content-type": TYPES[extname(path)] }, body: await readFile(join(dir, normalize(path))) }; } catch { return { status: 404, body: "Not found" }; }
}
export async function serve(dir) {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const { status, headers, body } = path.startsWith("/kitchen/") ? await file(dir, path === "/kitchen/" ? "index.html" : path.slice(9)) : { status: 404, body: "Not found" };
    res.writeHead(status, headers).end(body);
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${server.address().port}/kitchen/`, close: () => server.close() };
}
