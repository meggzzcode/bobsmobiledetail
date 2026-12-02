/**
 * Local integration server: serves the static build AND the real Worker handler backed by an
 * in-memory SQLite database. Used only for local testing — nothing here touches Cloudflare.
 * Emulates Pages' 404.html behaviour. Owner identity is the dev bypass
 * (ENVIRONMENT=local); Turnstile verification is mocked.
 */
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { handle } from "../worker/src/index";
import { makeDb } from "../worker/test/d1-shim";

const PORT = Number(process.env.PORT ?? 4180);
const ROOT = ".output/public";
const ORIGIN = `http://localhost:${PORT}`;
const db = makeDb();
const mockFetch = (async (u: string) =>
  String(u).includes("turnstile")
    ? new Response(JSON.stringify({ success: true }))
    : new Response("", { status: 201 })) as unknown as typeof fetch;

const env = {
  DB: db,
  ENVIRONMENT: "local",
  DEV_OWNER_EMAIL: "bob@example.com",
  ALLOWED_ORIGIN: ORIGIN,
  SUBMISSIONS_ENABLED: process.env.SUBMISSIONS_ENABLED ?? "true",
  TURNSTILE_SECRET: "dummy",
  RATE_SALT: "local",
};
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain",
  ".xml": "application/xml",
};

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", ORIGIN);
  if (url.pathname.startsWith("/api/")) {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
    const r = await handle(
      new Request(url, {
        method: req.method,
        headers,
        ...(body && req.method !== "GET" ? { body } : {}),
      }),
      env as never,
      { fetcher: mockFetch },
    );
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
    return;
  }
  const p = normalize(decodeURIComponent(url.pathname));
  let file = join(ROOT, p);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file) || !statSync(file).isFile()) {
    {
      res.writeHead(404, { "content-type": "text/html" });
      res.end(readFileSync(join(ROOT, "404.html")));
      return;
    }
  }
  const h: Record<string, string> = {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
  };
  if (p.startsWith("/manager/")) h["cache-control"] = "no-store";
  res.writeHead(200, h);
  res.end(readFileSync(file));
}).listen(PORT, () => console.log(`local server on ${ORIGIN}`));
