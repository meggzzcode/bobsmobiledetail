/**
 * Cloudflare Pages emulation server for the static build (tests only).
 *   node e2e/pages-server.mjs [port=4890] [root=.output/public]
 * Serves `root` with the real `_redirects` and `_headers` rules of the build (see scripts/lib/pages-emulator.mjs).
 * `/api/*` is not answered (Pages sends it to a separate Worker route in production): 404 here, so a test can
 * prove the community rewrite never swallows it.
 */
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { resolvePagesRequest } from "../scripts/lib/pages-emulator.mjs";

const PORT = Number(process.argv[2] ?? 4890);
const ROOT = process.argv[3] ?? ".output/public";
const redirects = existsSync(join(ROOT, "_redirects"))
  ? readFileSync(join(ROOT, "_redirects"), "utf8")
  : "";
const headersText = existsSync(join(ROOT, "_headers"))
  ? readFileSync(join(ROOT, "_headers"), "utf8")
  : "";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain",
  ".xml": "application/xml",
};

/** Minimal `_headers` parser: `/path/*` blocks followed by indented `Name: value` lines. */
function headersFor(pathname) {
  const out = {};
  let active = false;
  for (const raw of headersText.split("\n")) {
    if (!raw.trim()) continue;
    if (!/^\s/.test(raw)) {
      const pat = raw.trim();
      const re = new RegExp(
        "^" +
          pat
            .split("*")
            .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
            .join(".*") +
          "$",
      );
      active = re.test(pathname);
    } else if (active) {
      const i = raw.indexOf(":");
      out[raw.slice(0, i).trim().toLowerCase()] = raw.slice(i + 1).trim();
    }
  }
  return out;
}

const hasFile = (p) => {
  const f = join(ROOT, p);
  return existsSync(f) && statSync(f).isFile();
};

createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  const pathname = decodeURIComponent(url.pathname);
  if (pathname.includes("..")) return res.writeHead(400).end();
  const r = resolvePagesRequest(pathname, { hasFile, redirects });
  if (r.location) {
    res.writeHead(r.status, { location: r.location + url.search });
    return res.end();
  }
  const file = join(ROOT, r.file);
  res.writeHead(r.status, {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    ...headersFor(pathname),
  });
  res.end(readFileSync(file));
}).listen(PORT, () => console.log(`pages emulation on http://localhost:${PORT} (root ${ROOT})`));
