// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { stagingFetch } from "../src/staging-entry";
import { hmacHex } from "../src/staging-auth";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

const ORIGIN = "https://bobs-detail-staging.acct.workers.dev";
const OWNER_KEY = "owner-key-" + "x".repeat(40);
const REVIEWER_KEY = "reviewer-key-" + "y".repeat(40);
const SECRET = "s".repeat(40);
let env: Env;
let assetCalls: string[];

const fetcher = (async (u: string | URL | Request) =>
  String(u).includes("turnstile")
    ? new Response(JSON.stringify({ success: true }))
    : new Response("", { status: 201 })) as typeof fetch;

beforeEach(async () => {
  assetCalls = [];
  env = {
    DB: makeDb(),
    ENVIRONMENT: "staging",
    AUTH_MODE: "session",
    ALLOWED_ORIGIN: ORIGIN,
    SUBMISSIONS_ENABLED: "true",
    TURNSTILE_SECRET: "t",
    RATE_SALT: "salt",
    SESSION_SECRET: SECRET,
    OWNER_KEY_HASH: await hmacHex(SECRET, OWNER_KEY),
    REVIEWER_KEY_HASH: await hmacHex(SECRET, REVIEWER_KEY),
    ASSETS: {
      fetch: async (r: Request) => {
        assetCalls.push(new URL(r.url).pathname);
        return new Response(
          new URL(r.url).pathname.includes("nope") ? "missing" : "<html>private page</html>",
          {
            status: new URL(r.url).pathname.includes("nope") ? 404 : 200,
            headers: { etag: "abc", "cache-control": "public, max-age=3600" },
          },
        );
      },
    },
  };
});

const call = (path: string, init: RequestInit & { cookie?: string; ip?: string } = {}) => {
  const { cookie, ip, ...rest } = init;
  return stagingFetch(
    new Request(`${ORIGIN}${path}`, {
      ...rest,
      headers: {
        "cf-connecting-ip": ip ?? "1.1.1.1",
        ...(cookie ? { cookie } : {}),
        ...(rest.headers as object),
      },
    }),
    env,
    { fetcher },
  );
};
const login = (key: string, ip = "1.1.1.1", next = "/") =>
  call("/staging/login", {
    method: "POST",
    ip,
    headers: { origin: ORIGIN, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ password: key, next }),
  });
async function session(key: string) {
  const r = await login(key);
  expect(r.status).toBe(303);
  return (r.headers.get("set-cookie") ?? "").split(";")[0]!;
}
const quote = () => ({
  kind: "quote",
  submissionId: crypto.randomUUID(),
  firstName: "Test",
  phone: "(770) 555-0100",
  email: "fictional@example.com",
  vehicle: "suv",
  concern: "pet-hair",
  location: "Dallas, GA",
});
const submit = (cookie?: string, body: unknown = quote()) =>
  call("/api/inquiries", {
    method: "POST",
    ...(cookie ? { cookie } : {}),
    headers: { origin: ORIGIN, "content-type": "application/json" },
    body: JSON.stringify({ turnstileToken: "tok", inquiry: body }),
  });
const ownerCall = (path: string, cookie: string, method = "GET", body?: unknown, hdr = true) =>
  call(path, {
    method,
    cookie,
    headers: {
      ...(method !== "GET"
        ? {
            origin: ORIGIN,
            ...(hdr ? { "x-requested-with": "manager" } : {}),
            "content-type": "application/json",
          }
        : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

describe("protected static routes", () => {
  it("serves nothing without a session; pages redirect to login, everything else is 401", async () => {
    for (const p of [
      "/",
      "/services/",
      "/our-work/",
      "/request-quote/",
      "/manager/",
      "/manager/inquiries/",
      "/manager/help/",
      "/manager/help",
      "/assets/a.js",
      "/demo-assets/x.webp",
      "/uploads/work/a.webp",
      "/404.html",
      "/manager/sw.js",
      "/manager/offline.html",
      "/_headers",
    ]) {
      const page = await call(p, { headers: { accept: "text/html" } });
      expect([302, 401], p).toContain(page.status);
      if (page.status === 302)
        expect(page.headers.get("location")).toMatch(/^\/staging\/login\?next=/);
      expect((await call(p)).status, p).toBe(401);
    }
    expect(assetCalls).toEqual([]);
  });
  it("only the PWA manifest and icons are reachable without signing in", async () => {
    expect((await call("/manager/manifest.webmanifest")).status).toBe(200);
    expect((await call("/manager/icons/icon-192.png")).status).toBe(200);
    expect((await call("/manager/manifest.webmanifest/x")).status).toBe(401);
    expect((await call("/manager/manifest.webmanifest", { method: "POST" })).status).toBe(401);
  });
  it("answers only on the expected hostname and fails closed when unconfigured", async () => {
    const other = await stagingFetch(
      new Request("https://v1-bobs-detail-staging.acct.workers.dev/"),
      env,
    );
    expect(other.status).toBe(404);
    expect(
      (await stagingFetch(new Request(`${ORIGIN}/`), { ...env, SESSION_SECRET: "" })).status,
    ).toBe(503);
    expect(
      (await stagingFetch(new Request(`${ORIGIN}/`), { ...env, AUTH_MODE: "access" })).status,
    ).toBe(503);
  });
  it("signed-in pages carry no-store + security headers and the custom 404 keeps its status", async () => {
    const c = await session(REVIEWER_KEY);
    const r = await call("/", { cookie: c });
    expect(await r.text()).toContain("private page");
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(r.headers.get("x-robots-tag")).toContain("noindex");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("referrer-policy")).toBe("same-origin"); // no-referrer makes browsers send Origin: null on form posts
    expect(r.headers.get("etag")).toBeNull();
    expect((await call("/nope/", { cookie: c })).status).toBe(404);
    expect(env.DB).toBeTruthy();
  });
});

describe("login", () => {
  it("rejects wrong keys generically and never reveals which role exists", async () => {
    for (const k of ["", "wrong", OWNER_KEY + "x", "a".repeat(300)]) {
      const r = await login(k);
      expect(r.status).toBe(401);
      expect(r.headers.get("set-cookie")).toBeNull();
    }
  });
  it("throttles repeated failures per client and keeps correct keys from another client working", async () => {
    for (let i = 0; i < 5; i++) expect((await login("bad", "2.2.2.2")).status).toBe(401);
    const blocked = await login(OWNER_KEY, "2.2.2.2"); // even the right key is refused while throttled
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBe("900");
    expect((await login(OWNER_KEY, "3.3.3.3")).status).toBe(303);
  });
  it("global brute-force ceiling across many addresses", async () => {
    for (let i = 0; i < 30; i++) await login("bad", `9.9.9.${i}`);
    expect((await login(OWNER_KEY, "8.8.8.8")).status).toBe(429);
  });
  it("sets a hardened cookie; the token is in no URL or body", async () => {
    const r = await login(REVIEWER_KEY, "1.1.1.1", "/services/");
    const ck = r.headers.get("set-cookie")!;
    expect(ck).toMatch(/^__Host-bobs_session=[\w-]{43};/);
    for (const a of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/", "Max-Age="])
      expect(ck).toContain(a);
    expect(ck).not.toContain("Domain");
    const token = ck.split(";")[0]!.split("=")[1]!;
    expect(r.headers.get("location")).toBe("/services/");
    expect(r.headers.get("location")).not.toContain(token);
    const row = await env.DB.prepare("select token_hash from sessions").first<{
      token_hash: string;
    }>();
    expect(row?.token_hash).not.toContain(token); // only a hash is stored
  });
  it("refuses cross-site login posts and open redirects", async () => {
    const x = await call("/staging/login", {
      method: "POST",
      headers: { origin: "https://evil.example" },
      body: new URLSearchParams({ password: OWNER_KEY }),
    });
    expect(x.status).toBe(403);
    for (const n of ["//evil.example", "https://evil.example", "/\\evil", "/staging/login"])
      expect((await login(OWNER_KEY, "1.1.1.1", n)).headers.get("location")).toBe("/");
  });
  it("the login page is minimal, noindex and CSP-locked", async () => {
    const r = await call("/staging/login");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(await r.text()).not.toContain(OWNER_KEY);
  });
});

describe("roles", () => {
  it("reviewer: sees the site and submits a fictional inquiry, but has no owner access", async () => {
    const c = await session(REVIEWER_KEY);
    expect((await call("/services/", { cookie: c })).status).toBe(200);
    expect((await submit(c)).status).toBe(201);
    expect((await call("/manager/", { cookie: c })).status).toBe(403);
    expect((await call("/manager/inquiry/", { cookie: c })).status).toBe(403);
    for (const p of [
      "/api/owner/inquiries",
      "/api/owner/summary",
      "/api/owner/push/config",
      "/api/owner/me",
    ])
      expect((await ownerCall(p, c)).status, p).toBe(401);
    expect((await ownerCall("/api/owner/push/subscription", c, "POST", {})).status).toBe(401);
  });
  it("owner: manager, inbox, status, notes and subscriptions", async () => {
    const o = await session(OWNER_KEY);
    expect((await call("/manager/", { cookie: o })).status).toBe(200);
    expect((await submit(o)).status).toBe(201);
    const list = (await (await ownerCall("/api/owner/inquiries", o)).json()) as {
      inquiries: { id: string }[];
    };
    expect(list.inquiries.length).toBe(1);
    const id = list.inquiries[0]!.id;
    expect((await ownerCall(`/api/owner/inquiries/${id}`, o)).status).toBe(200);
    expect(
      (
        await ownerCall(`/api/owner/inquiries/${id}`, o, "PATCH", {
          status: "contacted",
          note: "private note",
        })
      ).status,
    ).toBe(200);
    const again = (await (await ownerCall(`/api/owner/inquiries/${id}`, o)).json()) as {
      inquiry: { status: string; note: string };
    };
    expect(again.inquiry.status).toBe("contacted");
    expect(again.inquiry.note).toBe("private note");
    expect((await ownerCall("/api/owner/push/config", o)).status).toBe(200);
  });
  it("unauthenticated and reviewer reads/writes of records fail; nothing is stored for anonymous submits", async () => {
    const o = await session(OWNER_KEY);
    await submit(o);
    const id = (
      (await (await ownerCall("/api/owner/inquiries", o)).json()) as { inquiries: { id: string }[] }
    ).inquiries[0]!.id;
    const r = await session(REVIEWER_KEY);
    for (const [m, c] of [
      ["GET", ""],
      ["GET", r],
      ["PATCH", r],
      ["DELETE", r],
      ["DELETE", ""],
    ] as const) {
      const res = await ownerCall(
        `/api/owner/inquiries/${id}`,
        c,
        m,
        m === "PATCH" ? { note: "x" } : undefined,
      );
      expect(res.status, `${m} ${c ? "reviewer" : "anon"}`).toBe(401);
    }
    expect((await submit()).status).toBe(401);
    expect(
      (await env.DB.prepare("select count(*) n from inquiries").first<{ n: number }>())!.n,
    ).toBe(1);
  });
  it("duplicate retries create one inquiry", async () => {
    const o = await session(OWNER_KEY);
    const q = quote();
    expect((await submit(o, q)).status).toBe(201);
    expect((await submit(o, q)).status).toBe(200);
    expect(
      (await env.DB.prepare("select count(*) n from inquiries").first<{ n: number }>())!.n,
    ).toBe(1);
  });
});

describe("mandatory configuration and launch switches", () => {
  it("without the credential secrets nobody can sign in", async () => {
    for (const drop of [
      { OWNER_KEY_HASH: "", REVIEWER_KEY_HASH: "" },
      { SESSION_SECRET: "short" },
      { SESSION_SECRET: "" },
    ]) {
      const saved = { ...env };
      Object.assign(env, drop);
      expect((await login(OWNER_KEY)).status).not.toBe(303);
      expect((await login(REVIEWER_KEY)).status).not.toBe(303);
      Object.assign(env, saved);
    }
  });
  it("a missing ASSETS binding or wrong AUTH_MODE fails closed", async () => {
    const e2 = { ...env, ASSETS: undefined } as unknown as Env;
    expect((await stagingFetch(new Request(`${ORIGIN}/`), e2)).status).toBe(503);
  });
  it("submissions stay closed while SUBMISSIONS_ENABLED is not true, even for the owner", async () => {
    const o = await session(OWNER_KEY);
    env.SUBMISSIONS_ENABLED = "false";
    expect((await submit(o)).status).toBe(503);
    delete env.SUBMISSIONS_ENABLED;
    expect((await submit(o)).status).toBe(503);
  });
  it("push works behind the staging sign-in: owner reads the key and saves a subscription", async () => {
    env.PUSH_ENABLED = "true";
    env.VAPID_PUBLIC_KEY = "test-public-key";
    const o = await session(OWNER_KEY);
    const cfg = await (await ownerCall("/api/owner/push/config", o)).json();
    expect(cfg).toMatchObject({ enabled: true, publicKey: "test-public-key" });
    const saved = await ownerCall("/api/owner/push/subscription", o, "POST", {
      endpoint: "https://web.push.apple.com/fictional",
      keys: { p256dh: "p".repeat(87), auth: "a".repeat(22) },
    });
    expect(saved.status).toBeLessThan(300);
  });
  it("push stays off: owner push config reports nothing usable while PUSH_ENABLED is not true", async () => {
    const o = await session(OWNER_KEY);
    const cfg = (await (await ownerCall("/api/owner/push/config", o)).json()) as {
      publicKey?: string;
    };
    expect(cfg.publicKey ?? "").toBe("");
  });
});

describe("csrf", () => {
  it("owner writes need same-origin and the manager header", async () => {
    const o = await session(OWNER_KEY);
    await submit(o);
    const id = (
      (await (await ownerCall("/api/owner/inquiries", o)).json()) as { inquiries: { id: string }[] }
    ).inquiries[0]!.id;
    expect(
      (await ownerCall(`/api/owner/inquiries/${id}`, o, "PATCH", { note: "x" }, false)).status,
    ).toBe(403);
    const evil = await call(`/api/owner/inquiries/${id}`, {
      method: "PATCH",
      cookie: o,
      headers: {
        origin: "https://evil.example",
        "x-requested-with": "manager",
        "content-type": "application/json",
      },
      body: JSON.stringify({ note: "x" }),
    });
    expect(evil.status).toBe(403);
  });
  it("logout needs same origin", async () => {
    const o = await session(OWNER_KEY);
    expect(
      (
        await call("/staging/logout", {
          method: "POST",
          cookie: o,
          headers: { origin: "https://evil.example" },
        })
      ).status,
    ).toBe(403);
    expect((await call("/staging/logout", { cookie: o })).status).toBe(405);
  });
});

describe("sessions", () => {
  it("logout ends the session server-side and clears the cookie", async () => {
    const o = await session(OWNER_KEY);
    const out = await call("/staging/logout", {
      method: "POST",
      cookie: o,
      headers: { origin: ORIGIN, "x-requested-with": "manager" },
    });
    expect(out.status).toBe(204);
    expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
    expect((await call("/manager/", { cookie: o })).status).toBe(401); // old cookie is dead even if replayed
  });
  it("sessions expire", async () => {
    const o = await session(OWNER_KEY);
    await env.DB.prepare("update sessions set expires_at = 1").run();
    expect((await call("/manager/", { cookie: o })).status).toBe(401);
  });
  it("rotating a credential revokes its sessions, not the other role's", async () => {
    const o = await session(OWNER_KEY);
    const r = await session(REVIEWER_KEY);
    env.OWNER_KEY_HASH = await hmacHex(SECRET, "a-new-owner-key-" + "z".repeat(30));
    expect((await call("/manager/", { cookie: o })).status).toBe(401);
    expect((await call("/services/", { cookie: r })).status).toBe(200);
  });
  it("garbage or forged cookies are rejected", async () => {
    for (const c of [
      "__Host-bobs_session=" + "A".repeat(43),
      "__Host-bobs_session=short",
      "other=1",
    ])
      expect((await call("/", { cookie: c })).status).toBe(401);
  });
  it("no key material appears in any response body", async () => {
    const o = await session(OWNER_KEY);
    const bodies = [
      await (await call("/", { cookie: o })).text(),
      await (await login("bad")).text(),
      await (await ownerCall("/api/owner/me", o)).text(),
    ];
    for (const b of bodies)
      for (const s of [OWNER_KEY, REVIEWER_KEY, SECRET, env.OWNER_KEY_HASH!])
        expect(b).not.toContain(s);
  });
});
