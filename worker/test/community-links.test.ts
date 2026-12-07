// @vitest-environment node
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { communityPath, quotePath, statusPath, visitPath } from "../../src/shared/community-paths";
import { hmacHex } from "../src/staging-auth";
import { stagingFetch } from "../src/staging-entry";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

/**
 * Resident community links against the STAGING Worker entry (after the staging session gate), with a fake
 * ASSETS binding that behaves like Workers Static Assets over the real build output when one exists
 * (.output/public) and over a tiny synthetic site otherwise.
 */
const ORIGIN = "https://stage.example.workers.dev";
const SECRET = "s".repeat(40);
const OWNER = "owner-key-" + "o".repeat(40);
const REVIEWER = "reviewer-key-" + "r".repeat(40);
const ROOT = ".output/public";
const REAL = existsSync(join(ROOT, "community/index.html"));

const SHELL =
  '<!doctype html><meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer"><title>shell</title>SHELL-MARKER';
const SYNTH: Record<string, string> = {
  "/community/index.html": SHELL,
  "/request-quote/index.html": "<title>quote</title>QUOTE-PAGE",
  "/manager/index.html": "<title>manager</title>MANAGER-PAGE",
  "/assets/app.js": "console.log(1)",
  "/404.html": "<title>nf</title>NOT-FOUND-PAGE",
};
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript" };

/** Workers Static Assets stand-in: exact file, directory index (`/x/` -> x/index.html), else 404.html (404). */
function assets(): Env["ASSETS"] {
  const read = (p: string): string | null => {
    if (!REAL) return SYNTH[p] ?? null;
    const f = join(ROOT, p);
    return existsSync(f) && statSync(f).isFile() ? readFileSync(f, "utf8") : null;
  };
  return {
    fetch: async (req: Request) => {
      const path = new URL(req.url).pathname;
      const tries = path.endsWith("/") ? [path + "index.html"] : [path, path + "/index.html"];
      for (const t of tries) {
        const body = read(t);
        if (body !== null)
          return new Response(body, {
            headers: { "content-type": TYPES[extname(t)] ?? "text/plain", etag: "x" },
          });
      }
      return new Response(read("/404.html") ?? "NOT-FOUND-PAGE", { status: 404 });
    },
  } as Env["ASSETS"];
}

let env: Env;
let reviewer = "";
let owner = "";
const seen: string[] = [];

async function login(key: string): Promise<string> {
  const r = await stagingFetch(
    new Request(`${ORIGIN}/staging/login`, {
      method: "POST",
      headers: {
        origin: ORIGIN,
        "content-type": "application/x-www-form-urlencoded",
        "cf-connecting-ip": "9.9.9.9",
      },
      body: new URLSearchParams({ password: key, next: "/" }),
    }),
    env,
  );
  expect(r.status).toBe(303);
  return (r.headers.getSetCookie?.()[0] ?? r.headers.get("set-cookie") ?? "").split(";")[0]!;
}
const get = (path: string, cookie = "", accept = "text/html") =>
  stagingFetch(
    new Request(`${ORIGIN}${path}`, {
      headers: { accept, ...(cookie ? { cookie } : {}), "cf-connecting-ip": "1.1.1.1" },
    }),
    env,
  );

beforeAll(async () => {
  const a = assets()!;
  env = {
    DB: makeDb(),
    ENVIRONMENT: "staging",
    AUTH_MODE: "session",
    ALLOWED_ORIGIN: ORIGIN,
    SESSION_SECRET: SECRET,
    OWNER_KEY_HASH: await hmacHex(SECRET, OWNER),
    REVIEWER_KEY_HASH: await hmacHex(SECRET, REVIEWER),
    ASSETS: {
      fetch: (r: Request) => {
        seen.push(new URL(r.url).pathname + new URL(r.url).search);
        return a.fetch(r);
      },
    },
  } as unknown as Env;
  reviewer = await login(REVIEWER);
  owner = await login(OWNER);
});

const COMMUNITY = "cabcdefghjk";
const VISIT = "vmnpqrstuvw";
const LINKS = [
  communityPath(COMMUNITY),
  communityPath(COMMUNITY).slice(0, -1),
  visitPath(COMMUNITY, VISIT),
  visitPath(COMMUNITY, VISIT).slice(0, -1),
  "/community/status/",
  "/community/status",
];

describe(`staging Worker: resident community links (${REAL ? "real build output" : "synthetic site"})`, () => {
  it("the staging session gate runs BEFORE the shell: no session, no page", async () => {
    for (const p of LINKS) {
      const html = await get(p);
      expect(html.status, p).toBe(302);
      expect(html.headers.get("location")).toBe(`/staging/login?next=${encodeURIComponent(p)}`);
      expect((await get(p, "", "application/json")).status, p).toBe(401);
    }
    expect(seen.some((s) => s.startsWith("/community/"))).toBe(false); // no asset was even read
  });

  it("every link opens the one shell (200) for a signed-in tester, directly and on refresh", async () => {
    for (const cookie of [reviewer, owner])
      for (const p of [...LINKS, ...LINKS]) {
        const r = await get(p, cookie);
        expect(r.status, p).toBe(200);
        const body = await r.text();
        expect(body, p).toContain("noindex");
        expect(body, p).toMatch(/<meta[^>]+name="referrer"[^>]+no-referrer/);
        expect(r.headers.get("x-robots-tag"), p).toBe("noindex, nofollow");
        expect(r.headers.get("cache-control"), p).toBe("private, no-store");
        expect(r.headers.get("content-type")).toMatch(/text\/html/);
      }
  });

  it("serves the SAME shell document for every link (client routing, not per-link pages)", async () => {
    const bodies = new Set<string>();
    for (const p of LINKS) bodies.add(await (await get(p, reviewer)).text());
    expect(bodies.size).toBe(1);
  });

  it("a token in the fragment never reaches the Worker, and no token is read from the path or query", async () => {
    // Browsers strip the fragment from the request line, so the server only ever sees this:
    const r = await get(
      new URL(statusPath("SecretToken_12345678"), ORIGIN).pathname + "",
      reviewer,
    );
    expect(r.status).toBe(200);
    expect(seen.every((s) => !s.includes("SecretToken"))).toBe(true);
    expect(statusPath("T")).toContain("#T");
    expect(statusPath("T").split("#")[0]).toBe("/community/status/");
  });

  it("/api/* is never rewritten to the shell", async () => {
    for (const p of ["/api/public/community/" + COMMUNITY, "/api/owner/inquiries", "/api/x"]) {
      const r = await get(p, reviewer, "application/json");
      expect(await r.text(), p).not.toMatch(/<!doctype|<html|SHELL-MARKER/i);
      expect(r.headers.get("content-type") ?? "").not.toMatch(/text\/html/);
    }
    expect(seen.some((s) => s.startsWith("/api/"))).toBe(false); // the API never touches static assets
  });

  it("/manager/* keeps its owner gate (reviewers refused, anonymous sent to sign in)", async () => {
    expect((await get("/manager/", reviewer)).status).toBe(403);
    expect((await get("/manager/partner/?id=p-1", reviewer)).status).toBe(403);
    expect((await get("/manager/")).status).toBe(302);
    expect((await get("/manager/", owner)).status).toBe(200);
  });

  it("paths with a file extension are NOT the shell: a missing file is a normal 404", async () => {
    for (const p of [
      "/community/missing.js",
      "/community/img/a.png",
      "/community/" + COMMUNITY + "/x.css",
    ]) {
      const r = await get(p, reviewer);
      expect(r.status, p).toBe(404);
      expect(await r.text(), p).not.toContain("SHELL-MARKER");
    }
    expect((await get("/does-not-exist/", reviewer)).status).toBe(404);
  });

  it("/request-quote/?ref=CODE is the normal quote page (not the shell), query kept", async () => {
    const r = await get(quotePath("ABCDEFGHJK"), reviewer);
    expect(r.status).toBe(200);
    expect(await r.text()).not.toContain("SHELL-MARKER");
    expect(seen.at(-1)).toMatch(/^\/request-quote\/?(\?|$)/);
  });

  it.runIf(REAL)("the real shell page is noindex + no-referrer", async () => {
    const body = await (await get("/community/" + COMMUNITY + "/", reviewer)).text();
    expect(body).toMatch(/<meta[^>]+name="robots"[^>]+noindex/);
    expect(body).toMatch(/<meta[^>]+name="referrer"[^>]+no-referrer/);
  });
});

describe("staging Worker: Content-Security-Policy is guaranteed on HTML responses", () => {
  it("adds the CSP itself to every HTML page, whatever the assets layer did", async () => {
    for (const p of ["/community/", "/request-quote/", "/manager/"]) {
      const r = await get(p, owner);
      expect(r.status, p).toBe(200);
      const csp = r.headers.get("content-security-policy") ?? "";
      expect(csp, p).toContain("default-src 'self'");
      expect(csp, p).toContain("https://challenges.cloudflare.com");
      expect(csp, p).toContain("frame-ancestors 'none'");
    }
  });

  it("does not put an HTML policy on non-HTML assets", async () => {
    const r = await get("/assets/app.js", owner);
    if (r.status === 200) expect(r.headers.get("content-security-policy")).toBeNull();
  });
});
