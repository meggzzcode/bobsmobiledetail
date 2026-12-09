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
import { stagingFetch } from "../worker/src/staging-entry";
import { hmacHex } from "../worker/src/staging-auth";
import { makeDb } from "../worker/test/d1-shim";

const PORT = Number(process.env.PORT ?? 4180);
const ROOT = process.env.E2E_ROOT ?? ".output/public"; // E2E_ROOT lets several builds be served from one checkout
const ORIGIN = `http://localhost:${PORT}`;
const db = makeDb();
// Test-only clock: GET /__e2e/advance?minutes=N moves the Worker's clock (a script restores it afterwards with a negative value) so a script can pass a
// decision deadline without waiting. Exists only in this local harness, never in the Worker.
let clockOffsetMs = 0;
const workerNow = () => new Date(Date.now() + clockOffsetMs);
const mockFetch = (async (u: string) =>
  String(u).includes("turnstile")
    ? new Response(JSON.stringify({ success: true }))
    : new Response("", { status: 201 })) as unknown as typeof fetch;

const STAGING = process.env.E2E_STAGING === "1";
const SECRET = "e".repeat(40);
const KEYS = {
  owner: "e2e-owner-key-" + "o".repeat(30),
  reviewer: "e2e-reviewer-key-" + "r".repeat(30),
};
const env: Record<string, unknown> = {
  DB: db,
  ENVIRONMENT: STAGING ? "staging" : "local",
  ...(STAGING
    ? {
        AUTH_MODE: "session",
        SESSION_SECRET: SECRET,
        OWNER_KEY_HASH: await hmacHex(SECRET, KEYS.owner),
        REVIEWER_KEY_HASH: await hmacHex(SECRET, KEYS.reviewer),
        ASSETS: { fetch: (r: Request) => assetResponse(new URL(r.url)) },
      }
    : { DEV_OWNER_EMAIL: "bob@example.com" }),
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

/** Static Assets stand-in: html_handling auto-trailing-slash + 404-page. */
function assetResponse(url: URL): Response {
  const p = normalize(decodeURIComponent(url.pathname));
  let file = join(ROOT, p);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file) || !statSync(file).isFile())
    return new Response(readFileSync(join(ROOT, "404.html")), {
      status: 404,
      headers: { "content-type": "text/html" },
    });
  return new Response(readFileSync(file), {
    headers: { "content-type": TYPES[extname(file)] ?? "application/octet-stream" },
  });
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", ORIGIN);
  if (url.pathname === "/__e2e/advance") {
    clockOffsetMs += Number(url.searchParams.get("minutes") ?? 0) * 60_000;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ now: workerNow().toISOString() }));
    return;
  }
  if (STAGING) {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
    const r = await stagingFetch(
      new Request(url, {
        method: req.method,
        headers,
        redirect: "manual",
        ...(chunks.length && req.method !== "GET" ? { body: Buffer.concat(chunks) } : {}),
      }),
      env as never,
      { fetcher: mockFetch, now: workerNow },
    );
    const h: Record<string, string | string[]> = {};
    r.headers.forEach((v, k) => (h[k] = v));
    const sc = r.headers.getSetCookie?.();
    if (sc?.length) h["set-cookie"] = sc;
    res.writeHead(r.status, h);
    res.end(Buffer.from(await r.arrayBuffer()));
    return;
  }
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
      { fetcher: mockFetch, now: workerNow },
    );
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
    return;
  }
  // Pages `_redirects` rule: every extension-less /community/* path is answered by the one shell (200).
  const rewritten = /^\/community\/[^.]+$/.test(url.pathname) ? "/community/" : url.pathname;
  const p = normalize(decodeURIComponent(rewritten));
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
}).listen(PORT, () => console.log(`local server on ${ORIGIN}${STAGING ? " (staging auth)" : ""}`));
if (STAGING) console.log(`E2E_KEYS owner=${KEYS.owner} reviewer=${KEYS.reviewer}`);
