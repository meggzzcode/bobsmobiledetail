// @vitest-environment node
import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { hmacHex } from "../src/staging-auth";
import {
  LOGIN_SCRIPT,
  LOGIN_SCRIPT_HASH,
  loginHtml,
  safeNext,
  stagingFetch,
} from "../src/staging-entry";
import { handle } from "../src/index";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

/**
 * Private status link through the staging sign-in bounce (directive section 29).
 * The `#token` fragment is never sent to a server, so the Worker cannot, and must not, restore it. The sign-in
 * page does it client-side (LOGIN_SCRIPT). These tests pin everything the SERVER controls: the redirect carries
 * no token, `next` cannot be abused, the page and every response are private, and the script is exactly the one
 * the CSP allows. The browser half (a real redirect keeping the fragment) is e2e/community-links.cjs.
 */
const ORIGIN = "https://stage.example.workers.dev";
const SECRET = "s".repeat(40);
const REVIEWER = "reviewer-key-" + "r".repeat(40);
const TOKEN = "SecretToken_12345678";
let env: Env;

beforeAll(async () => {
  env = {
    DB: makeDb(),
    ENVIRONMENT: "staging",
    AUTH_MODE: "session",
    ALLOWED_ORIGIN: ORIGIN,
    SESSION_SECRET: SECRET,
    OWNER_KEY_HASH: await hmacHex(SECRET, "owner-key-" + "o".repeat(40)),
    REVIEWER_KEY_HASH: await hmacHex(SECRET, REVIEWER),
    SUBMISSIONS_ENABLED: "false",
    ASSETS: {
      fetch: async (r: Request) =>
        new URL(r.url).pathname === "/community/"
          ? new Response("<!doctype html><title>shell</title>", {
              headers: { "content-type": "text/html" },
            })
          : new Response("nf", { status: 404 }),
    },
  } as unknown as Env;
});

const req = (path: string, init: RequestInit = {}) =>
  stagingFetch(
    new Request(`${ORIGIN}${path}`, {
      ...init,
      headers: {
        accept: "text/html",
        "cf-connecting-ip": "5.5.5.5",
        ...(init.headers as object),
      },
    }),
    env,
  );
const post = (next: string, key = REVIEWER) =>
  req("/staging/login", {
    method: "POST",
    headers: { origin: ORIGIN, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ password: key, next }),
  });

describe("status link through the staging sign-in bounce", () => {
  it("the unauthenticated redirect keeps the path and query but never carries a token", async () => {
    const r = await req("/community/status/");
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toBe("/staging/login?next=%2Fcommunity%2Fstatus%2F");
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    // A browser sends no fragment, so even a request that LOOKS like it carries one is not echoed anywhere.
    const q = await req("/request-quote/?ref=ABCDEFGHJK&service=svc-abc123");
    expect(q.headers.get("location")).toBe(
      `/staging/login?next=${encodeURIComponent("/request-quote/?ref=ABCDEFGHJK&service=svc-abc123")}`,
    );
  });

  it("the sign-in page is private, carries no token, and allows exactly one pinned inline script", async () => {
    const r = await req("/staging/login?next=%2Fcommunity%2Fstatus%2F");
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(r.headers.get("referrer-policy")).toBe("same-origin");
    const csp = r.headers.get("content-security-policy") ?? "";
    expect(csp).toContain(`script-src '${LOGIN_SCRIPT_HASH}'`);
    expect(/script-src[^;]*unsafe/.test(csp)).toBe(false);
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("form-action 'self'");
    const html = await r.text();
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    expect(scripts).toHaveLength(1);
    expect(scripts[0]![1]).toBe(LOGIN_SCRIPT);
    expect(html).not.toMatch(/<script[^>]+src=/);
    expect(html).not.toMatch(/https?:\/\//); // no external link, nothing that could send a Referer elsewhere
    expect(html).toContain('<input type="hidden" name="next" value="/community/status/">');
  });

  it("the CSP hash is the real hash of the script that ships (change one, change both)", () => {
    const h = "sha256-" + createHash("sha256").update(LOGIN_SCRIPT).digest("base64");
    expect(LOGIN_SCRIPT_HASH).toBe(h);
    // The script only ever copies a well-formed fragment onto the form action; no network, storage or eval.
    expect(LOGIN_SCRIPT).toContain("/^#[A-Za-z0-9_-]{1,200}$/");
    expect(LOGIN_SCRIPT).not.toMatch(
      /fetch|XMLHttp|localStorage|sessionStorage|eval|document\.cookie/,
    );
    expect(loginHtml("", "/")).toContain(LOGIN_SCRIPT);
  });

  it("a failed sign-in keeps the page (and so the script) and says nothing about the link", async () => {
    const r = await post("/community/status/", "wrong-key-" + "w".repeat(40));
    expect(r.status).toBe(401);
    expect(r.headers.get("content-security-policy")).toContain(LOGIN_SCRIPT_HASH);
    const html = await r.text();
    expect(html).toContain('name="next" value="/community/status/"');
    expect(html).not.toContain(TOKEN);
  });

  it("successful sign-in returns to the intended status page with a bare Location (fragment is inherited by the browser)", async () => {
    const r = await post("/community/status/");
    expect(r.status).toBe(303);
    expect(r.headers.get("location")).toBe("/community/status/");
    expect(r.headers.get("location")).not.toContain("#");
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    const cookie = (r.headers.get("set-cookie") ?? "").split(";")[0]!;
    // ...and the status shell opens (and refreshes) for that session, private and noindex.
    for (let i = 0; i < 2; i++) {
      const page = await req("/community/status/", { headers: { cookie } });
      expect(page.status).toBe(200);
      expect(page.headers.get("cache-control")).toBe("private, no-store");
      expect(page.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    }
  });

  it("`next` is same-origin relative paths only: no open redirect", async () => {
    for (const bad of [
      "//evil.example/x",
      "https://evil.example/",
      "http://evil.example",
      "/\\evil.example",
      "\\\\evil.example",
      "javascript:alert(1)",
      "/staging/login",
      "/staging/logout",
      "/@evil.example",
      "/ok\r\nSet-Cookie: a=b",
      "/ok#frag",
      "/" + "a".repeat(600),
      "",
      "evil.example",
    ]) {
      expect(safeNext(bad), JSON.stringify(bad)).toBe("/");
      const r = await post(bad);
      expect(r.status).toBe(303);
      expect(r.headers.get("location"), JSON.stringify(bad)).toBe("/");
      const page = await req(`/staging/login?next=${encodeURIComponent(bad)}`);
      expect(await page.text()).toContain('name="next" value="/"');
    }
    for (const good of [
      "/community/status/",
      "/request-quote/?ref=ABCDEFGHJK",
      "/community/ab/visit/cd/",
    ])
      expect(safeNext(good)).toBe(good);
  });

  it("a reviewer is never bounced into /manager, and the status API is not reachable by reference or without a session", async () => {
    expect((await post("/manager/")).headers.get("location")).toBe("/");
    // No session: API is 401, never a redirect; token in the URL (query) is never accepted either way.
    const anon = await stagingFetch(
      new Request(`${ORIGIN}/api/public/status`, {
        method: "POST",
        headers: { origin: ORIGIN, "content-type": "application/json" },
        body: JSON.stringify({ token: TOKEN }),
      }),
      env,
    );
    expect(anon.status).toBe(401);
    const cookie = ((await post("/")).headers.get("set-cookie") ?? "").split(";")[0]!;
    const q = await stagingFetch(
      new Request(`${ORIGIN}/api/public/status?token=${TOKEN}&ref=ABC123`, {
        headers: { cookie },
      }),
      env,
    );
    expect(q.status).toBe(404); // GET is not an interface of this route; a reference number alone opens nothing
    expect(q.headers.get("content-type")).not.toMatch(/html/);
  });

  it("production (no staging auth): the sign-in surface does not exist and the API answers JSON only", async () => {
    const prod = {
      DB: makeDb(),
      ENVIRONMENT: "production",
      ALLOWED_ORIGIN: "https://bobs.example",
      SUBMISSIONS_ENABLED: "false",
    } as unknown as Env;
    const login = await handle(new Request("https://bobs.example/staging/login"), prod, {});
    expect(login.status).toBe(404);
    expect(login.headers.get("content-type")).toMatch(/json/);
    expect(await login.text()).not.toMatch(/Access key|<form/);
    const miss = await handle(
      new Request("https://bobs.example/api/public/status", {
        method: "POST",
        headers: { origin: "https://bobs.example", "content-type": "application/json" },
        body: JSON.stringify({ token: "nope-nope-nope-nope-nope-nope" }),
      }),
      prod,
      {},
    );
    expect(miss.status).toBeGreaterThanOrEqual(400);
    expect(miss.headers.get("content-type")).toMatch(/json/);
    expect(miss.headers.get("cache-control")).toBe("no-store");
  });
});
