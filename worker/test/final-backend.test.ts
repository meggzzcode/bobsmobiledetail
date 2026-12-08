// @vitest-environment node
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { buildCsp } from "../../scripts/lib/csp.mjs";
import { handle } from "../src/index";
import { hmacHex } from "../src/staging-auth";
import { stagingFetch } from "../src/staging-entry";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

/**
 * Final backend/security self-audit regressions (docs/FINAL-BACKEND.md): routing classes (app route vs API vs
 * static asset), effective CSP in the staging architecture, owner-path spelling, malformed escapes.
 */
const ORIGIN = "https://stage.example.workers.dev";
const SECRET = "s".repeat(40);
const OWNER = "owner-key-" + "o".repeat(40);
const REVIEWER = "reviewer-key-" + "r".repeat(40);
let env: Env;
let owner = "";
let reviewer = "";

const WEAK_CSP = "default-src *; script-src * 'unsafe-eval'";
beforeAll(async () => {
  env = {
    DB: makeDb(),
    ENVIRONMENT: "staging",
    AUTH_MODE: "session",
    ALLOWED_ORIGIN: ORIGIN,
    SESSION_SECRET: SECRET,
    OWNER_KEY_HASH: await hmacHex(SECRET, OWNER),
    REVIEWER_KEY_HASH: await hmacHex(SECRET, REVIEWER),
    SUBMISSIONS_ENABLED: "false",
    PUSH_ENABLED: "false",
    ASSETS: {
      fetch: async (r: Request) => {
        const p = new URL(r.url).pathname;
        const html = (body: string, status = 200) =>
          new Response(body, {
            status,
            // an upstream layer that sets a WEAKER policy must be overridden by the Worker
            headers: {
              "content-type": "text/html; charset=utf-8",
              "content-security-policy": WEAK_CSP,
            },
          });
        if (p === "/community/") return html("<title>shell</title>");
        if (p === "/manager/" || p === "/manager/index.html") return html("<title>manager</title>");
        if (p === "/" || p === "/index.html") return html("<title>home</title>");
        if (p === "/favicon.svg")
          return new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } });
        return html("<title>not found</title>", 404);
      },
    },
  } as unknown as Env;
  owner = await login(OWNER);
  reviewer = await login(REVIEWER);
});

async function login(key: string): Promise<string> {
  const r = await stagingFetch(
    new Request(`${ORIGIN}/staging/login`, {
      method: "POST",
      headers: {
        origin: ORIGIN,
        "content-type": "application/x-www-form-urlencoded",
        "cf-connecting-ip": "8.8.8.8",
      },
      body: new URLSearchParams({ password: key, next: "/" }),
    }),
    env,
  );
  return (r.headers.get("set-cookie") ?? "").split(";")[0]!;
}
const get = (path: string, cookie = "", accept = "text/html") =>
  stagingFetch(
    new Request(`${ORIGIN}${path}`, {
      headers: { accept, ...(cookie ? { cookie } : {}), "cf-connecting-ip": "1.1.1.1" },
    }),
    env,
  );

describe("effective CSP in the staging architecture (the Worker applies it itself)", () => {
  const SITE = buildCsp({ apiBase: "" });
  it("every HTML response leaves with the site policy, replacing whatever the assets layer set, including the 404 page", async () => {
    for (const [p, status] of [
      ["/", 200],
      ["/community/", 200],
      ["/community/ABC/", 200],
      ["/manager/", 200],
      ["/nothing-here/", 404],
      ["/community/typo.png", 404],
    ] as const) {
      const r = await get(p, owner);
      expect(r.status, p).toBe(status);
      expect(r.headers.get("content-security-policy"), p).toBe(SITE);
      expect(r.headers.get("content-security-policy"), p).not.toContain("*");
      expect(r.headers.get("x-frame-options"), p).toBe("DENY");
      expect(r.headers.get("cache-control"), p).toBe("private, no-store");
    }
  });
  it("the policy keeps Turnstile working and nothing else open", () => {
    expect(SITE).toContain("script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com");
    expect(SITE).toContain("frame-src https://challenges.cloudflare.com");
    expect(SITE).toContain("connect-src 'self' https://challenges.cloudflare.com");
    expect(SITE).toContain("frame-ancestors 'none'");
    expect(SITE).toContain("object-src 'none'");
    expect(SITE).not.toMatch(/unsafe-eval|\s\*[\s;]|\*$/);
  });
  it("non-HTML responses are not mislabelled; the sign-in page has its own strict policy", async () => {
    const svg = await get("/favicon.svg", owner, "*/*");
    expect(svg.headers.get("content-security-policy")).toBeNull();
    expect(svg.headers.get("x-content-type-options")).toBe("nosniff");
    const login = await get("/staging/login");
    expect(login.headers.get("content-security-policy")).toMatch(/^default-src 'none'/);
    expect(login.headers.get("content-security-policy")).not.toContain("challenges.cloudflare.com");
  });
  it("the generated _headers carries the same policy plus a header-level no-referrer for resident links", () => {
    const src = readFileSync("scripts/finalize-static.mjs", "utf8");
    expect(src).toContain("Content-Security-Policy: ${buildCsp(");
    expect(src).toMatch(
      /"\/community\/\*",\n\s+" {2}X-Robots-Tag: noindex, nofollow",\n\s+" {2}Referrer-Policy: no-referrer"/,
    );
  });
});

describe("routing classes: application route vs API vs static asset", () => {
  it("an unknown API path is JSON, never the HTML shell or the 404 page, for every role", async () => {
    for (const cookie of [owner, reviewer])
      for (const p of ["/api/nope", "/api/public/nope", "/api/owner/nope", "/api/"]) {
        const r = await get(p, cookie, "text/html");
        if (r.status === 401) continue; // reviewer on owner routes: refused before anything else
        expect(r.status, p).toBe(404);
        expect(r.headers.get("content-type"), p).toMatch(/application\/json/);
        expect(await r.text(), p).not.toMatch(/<html|<title/i);
      }
  });
  it("anonymous callers get 401 text (never a redirect, never HTML) on /api even when asking for HTML", async () => {
    for (const p of ["/api/nope", "/api/owner/inquiries", "/api/public/status"]) {
      const r = await get(p, "", "text/html");
      expect(r.status, p).toBe(401);
      expect(r.headers.get("location")).toBeNull();
    }
  });
  it("the application fallback never bypasses authorization: shells need a session, the owner shell needs the owner", async () => {
    for (const p of ["/community/", "/community/abc/", "/community/status/", "/manager/"])
      expect((await get(p)).status, p).toBe(302);
    expect((await get("/manager/", reviewer)).status).toBe(403);
    expect((await get("/manager/help/", reviewer)).status).toBe(403);
    expect((await get("/manager/", owner)).status).toBe(200);
  });
  it("owner-only paths cannot be reached by spelling them differently", async () => {
    for (const p of [
      "/Manager/",
      "/MANAGER/",
      "/%6Danager/",
      "/%6danager/index.html",
      "/manager%2F",
      "/%2e%2e/manager/",
    ])
      expect((await get(p, reviewer)).status, p).toBe(403);
    // an undecodable path is owner-only too (never silently served)
    expect((await get("/%E0%A4%A", reviewer)).status).toBe(403);
    expect((await get("/%6Danager/", owner)).status).toBe(404); // owner passes the gate; the asset layer has no such file
  });
});

describe("malformed percent-escapes are a clean not-found, not a 500", () => {
  const prod = () =>
    ({
      DB: makeDb(),
      ENVIRONMENT: "local",
      DEV_OWNER_EMAIL: "bob@example.com",
      ALLOWED_ORIGIN: "https://bobs.example",
    }) as unknown as Env;
  it("owner and public API routes", async () => {
    const e = prod();
    for (const p of [
      "/api/owner/inquiries/%E0%A4%A",
      "/api/owner/inquiries/%zz/history",
      "/api/owner/inquiries/%/partner",
      "/api/public/community/%E0%A4%A",
    ]) {
      const r = await handle(new Request(`https://bobs.example${p}`), e, {});
      expect(r.status, p).toBe(404);
      expect(r.headers.get("content-type"), p).toMatch(/json/);
      expect(r.headers.get("cache-control")).toBe("no-store");
    }
  });
});
