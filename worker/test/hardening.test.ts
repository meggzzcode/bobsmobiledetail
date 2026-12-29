// @vitest-environment node
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handle } from "../src/index";
import { purgeExpired } from "../src/inquiries";
import { stagingFetch } from "../src/staging-entry";
import { hmacHex } from "../src/staging-auth";
import { REQUIRED_SCHEMA } from "../src/schema";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

// All data below is fictional.
const ORIGIN = "https://bobs.example";
type Raw = {
  exec(s: string): void;
  prepare(s: string): { all(...a: unknown[]): unknown[]; get(...a: unknown[]): unknown };
};
/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any;
let env: Env;
const raw = () => (env.DB as unknown as { raw: Raw }).raw;

const okTurnstile = (async (u: string | URL | Request) =>
  String(u).includes("turnstile")
    ? new Response(JSON.stringify({ success: true }))
    : new Response("", { status: 201 })) as typeof fetch;
let fetcher: typeof fetch = okTurnstile;

beforeEach(() => {
  fetcher = okTurnstile;
  env = {
    DB: makeDb(),
    ALLOWED_ORIGIN: ORIGIN,
    ENVIRONMENT: "local",
    DEV_OWNER_EMAIL: "owner@example.com",
    SUBMISSIONS_ENABLED: "true",
    TURNSTILE_SECRET: "t",
    RATE_SALT: "salt",
  };
});

const api = (path: string, init: RequestInit = {}, e: Env = env) => {
  const method = init.method ?? "GET";
  const headers: Record<string, string> = {};
  if (method !== "GET")
    Object.assign(headers, {
      origin: ORIGIN,
      "x-requested-with": "manager",
      "content-type": "application/json",
    });
  return handle(
    new Request(`${ORIGIN}${path}`, {
      ...init,
      method,
      headers: { ...headers, ...(init.headers as object) },
    }),
    e,
    { fetcher },
  );
};
const getJson = async (path: string): Promise<Json> => (await api(path)).json();
const put = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  api(path, { method: "PUT", body: JSON.stringify(body), headers });

const quote = (over: Record<string, unknown> = {}) => ({
  kind: "quote",
  submissionId: crypto.randomUUID(),
  firstName: "Sam",
  phone: "(770) 555-0100",
  email: "sam@example.com",
  vehicle: "suv",
  concern: "pet-hair",
  location: "Dallas, GA",
  ...over,
});
const submitReq = (inquiry: unknown, token = "tok", ip = "9.9.9.9") =>
  new Request(`${ORIGIN}/api/inquiries`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN, "cf-connecting-ip": ip },
    body: JSON.stringify({ turnstileToken: token, inquiry }),
  });
const submit = (inquiry: unknown, token?: string, ip?: string) =>
  handle(submitReq(inquiry, token, ip), env, { fetcher });
const count = (table: string) =>
  (raw().prepare(`select count(*) n from ${table}`).get() as { n: number }).n;

/* ------------------------------------------------------------------ (A) toolkit endpoint */

describe("GET /api/owner/toolkit", () => {
  const pack = JSON.parse(
    readFileSync("src/features/toolkit/clients/bobs-mobile-detail/pack.json", "utf8"),
  );

  it("returns the pack to the owner, never cached", async () => {
    const r = await api("/api/owner/toolkit");
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual(pack);
  });
  it("is refused for an anonymous caller", async () => {
    const anon: Env = { ...env, ENVIRONMENT: "production", DEV_OWNER_EMAIL: undefined as never };
    const r = await api("/api/owner/toolkit", {}, anon);
    expect(r.status).toBe(401);
    expect(await r.text()).not.toContain("packId");
  });

  describe("on staging (session sign-in)", () => {
    const OWNER_KEY = "owner-key-" + "x".repeat(40);
    const REVIEWER_KEY = "reviewer-key-" + "y".repeat(40);
    const SECRET = "s".repeat(40);
    const S_ORIGIN = "https://staging.example.workers.dev";
    let senv: Env;
    beforeEach(async () => {
      senv = {
        DB: makeDb(),
        ENVIRONMENT: "staging",
        AUTH_MODE: "session",
        ALLOWED_ORIGIN: S_ORIGIN,
        SUBMISSIONS_ENABLED: "true",
        TURNSTILE_SECRET: "t",
        RATE_SALT: "salt",
        SESSION_SECRET: SECRET,
        OWNER_KEY_HASH: await hmacHex(SECRET, OWNER_KEY),
        REVIEWER_KEY_HASH: await hmacHex(SECRET, REVIEWER_KEY),
        ASSETS: { fetch: async () => new Response("<html></html>") },
      };
    });
    const cookieFor = async (key: string) => {
      const r = await stagingFetch(
        new Request(`${S_ORIGIN}/staging/login`, {
          method: "POST",
          headers: {
            origin: S_ORIGIN,
            "content-type": "application/x-www-form-urlencoded",
            "cf-connecting-ip": "2.2.2.2",
          },
          body: new URLSearchParams({ password: key, next: "/" }),
        }),
        senv,
        { fetcher },
      );
      return (r.headers.get("set-cookie") ?? "").split(";")[0]!;
    };
    const toolkit = (cookie?: string) =>
      stagingFetch(
        new Request(`${S_ORIGIN}/api/owner/toolkit`, {
          headers: { ...(cookie ? { cookie } : {}), "cf-connecting-ip": "2.2.2.2" },
        }),
        senv,
        { fetcher },
      );
    it("401 for anonymous, 401/403 for a reviewer, the pack for the owner", async () => {
      expect([401, 403]).toContain((await toolkit()).status);
      const rev = await toolkit(await cookieFor(REVIEWER_KEY));
      expect([401, 403]).toContain(rev.status);
      expect(await rev.text()).not.toContain("packId");
      const own = await toolkit(await cookieFor(OWNER_KEY));
      expect(own.status).toBe(200);
      expect(own.headers.get("cache-control")).toContain("no-store");
      expect(await own.json()).toEqual(pack);
    });
  });
});

/* ------------------------------------------------------------------ (B) settings + retention */

describe("owner settings (retention)", () => {
  const old = "2000-01-01T00:00:00.000Z";
  async function addFinished(status: "completed" | "closed") {
    const r = await submit(quote());
    const id = ((await r.json()) as Json).reference as string;
    raw().exec(`update inquiries set status='${status}', updated_at='${old}' where id='${id}'`);
    return id;
  }

  it("is owner-only and reads the environment default first", async () => {
    const anon: Env = { ...env, DEV_OWNER_EMAIL: undefined as never };
    expect((await api("/api/owner/settings", {}, anon)).status).toBe(401);
    expect(
      (await put("/api/owner/settings", { retentionMode: "days", retentionDays: 90 }, {})).status,
    ).toBe(200); // owner OK (sanity)
    raw().exec("delete from settings");
    expect(await getJson("/api/owner/settings")).toEqual({
      ok: true,
      retention: { mode: "days", days: 365, source: "env" },
    });
    env.RETENTION_MODE = "indefinite";
    env.RETENTION_DAYS = "30";
    expect((await getJson("/api/owner/settings")).retention).toEqual({
      mode: "indefinite",
      days: 30,
      source: "env",
    });
  });

  it("applies the same Origin and X-Requested-With rules as other owner writes", async () => {
    const body = JSON.stringify({ retentionMode: "indefinite" });
    const mk = (headers: Record<string, string>) =>
      handle(new Request(`${ORIGIN}/api/owner/settings`, { method: "PUT", body, headers }), env, {
        fetcher,
      });
    const json = { "content-type": "application/json" };
    expect((await mk({ ...json, "x-requested-with": "manager" })).status).toBe(403); // no Origin
    expect((await mk({ ...json, origin: ORIGIN })).status).toBe(403); // no X-Requested-With
    expect(
      (await mk({ ...json, origin: "https://evil.example", "x-requested-with": "manager" })).status,
    ).toBe(403);
    expect(count("settings")).toBe(0);
    const anon: Env = { ...env, DEV_OWNER_EMAIL: undefined as never };
    const r = await api("/api/owner/settings", { method: "PUT", body }, anon);
    expect(r.status).toBe(401);
  });

  it.each([
    ["days below 30", { retentionMode: "days", retentionDays: 29 }],
    ["days above 3650", { retentionMode: "days", retentionDays: 3651 }],
    ["fractional days", { retentionMode: "days", retentionDays: 30.5 }],
    ["string days", { retentionMode: "days", retentionDays: "90" }],
    ["unknown mode", { retentionMode: "forever" }],
    ["missing mode", { retentionDays: 90 }],
    ["unknown key", { retentionMode: "days", retentionDays: 90, extra: 1 }],
    ["not an object", [1]],
  ])("rejects %s and stores nothing", async (_n, body) => {
    const r = await put("/api/owner/settings", body);
    expect(r.status).toBe(400);
    expect(count("settings")).toBe(0);
    expect(count("audit_log")).toBe(0);
  });

  it("saves, reports source owner and writes an audit row without personal data", async () => {
    await submit(quote({ email: "private.person@example.com" }));
    const r = await put("/api/owner/settings", { retentionMode: "days", retentionDays: 730 });
    expect(r.status).toBe(200);
    expect(((await r.json()) as Json).retention).toEqual({
      mode: "days",
      days: 730,
      source: "owner",
    });
    expect((await getJson("/api/owner/settings")).retention.source).toBe("owner");
    expect((await getJson("/api/owner/me")).retention).toEqual({ mode: "days", days: 730 });
    const rows = raw().prepare("select action, ref, detail from audit_log").all() as Json[];
    expect(rows).toEqual([{ action: "update_settings", ref: "", detail: "retention=days:730" }]);
    expect(JSON.stringify(rows)).not.toMatch(/private\.person|555-0100|sam/i);
    await put("/api/owner/settings", { retentionMode: "indefinite" });
    expect(
      (raw().prepare("select detail from audit_log order by id desc limit 1").get() as Json).detail,
    ).toBe("retention=indefinite");
  });

  it("days mode without a number keeps the days already in force", async () => {
    env.RETENTION_DAYS = "120";
    const r = await put("/api/owner/settings", { retentionMode: "days" });
    expect(((await r.json()) as Json).retention.days).toBe(120);
  });

  it("no setting row = environment behaviour (staging policy does not change by default)", async () => {
    env.RETENTION_DAYS = "30";
    const id = await addFinished("completed");
    await purgeExpired(env);
    expect(await env.DB.prepare("select id from inquiries where id=?").bind(id).first()).toBeNull();
    // and in indefinite env mode nothing is deleted
    const id2 = await addFinished("closed");
    env.RETENTION_MODE = "indefinite";
    await purgeExpired(env);
    expect(
      await env.DB.prepare("select id from inquiries where id=?").bind(id2).first(),
    ).not.toBeNull();
  });

  it("the owner's choice overrides the environment, both ways", async () => {
    const a = await addFinished("completed");
    env.RETENTION_MODE = "days";
    await put("/api/owner/settings", { retentionMode: "indefinite" });
    await purgeExpired(env);
    expect(
      await env.DB.prepare("select id from inquiries where id=?").bind(a).first(),
    ).not.toBeNull();
    env.RETENTION_MODE = "indefinite";
    await put("/api/owner/settings", { retentionMode: "days", retentionDays: 30 });
    await purgeExpired(env);
    expect(await env.DB.prepare("select id from inquiries where id=?").bind(a).first()).toBeNull();
  });

  it("indefinite never deletes inquiries but still purges expired sessions and rate-limit rows", async () => {
    const keep = await addFinished("closed");
    await put("/api/owner/settings", { retentionMode: "indefinite" });
    raw().exec(
      "insert into sessions (token_hash, role, key_tag, created_at, expires_at) values ('h','owner','t',1,2)",
    );
    raw().exec("insert into rate_events (bucket, at) values ('b', 1)");
    await purgeExpired(env);
    expect(count("sessions")).toBe(0);
    expect(
      (raw().prepare("select count(*) n from rate_events where at = 1").get() as { n: number }).n,
    ).toBe(0);
    expect(
      await env.DB.prepare("select id from inquiries where id=?").bind(keep).first(),
    ).not.toBeNull();
  });

  it("an unreadable stored value falls back to the environment", async () => {
    raw().exec("insert into settings (key, value) values ('retention_mode','bogus')");
    expect((await getJson("/api/owner/settings")).retention.source).toBe("env");
  });

  it("purge still works on a database without the settings table (schema 4)", async () => {
    env.DB = makeDb("0004");
    await expect(purgeExpired(env)).resolves.toBeUndefined();
  });
});

/* ------------------------------------------------------------------ (C) health */

describe("GET /api/owner/health", () => {
  const SECRETS = {
    TURNSTILE_SECRET: "TS-SECRET-VALUE-0123456789",
    VAPID_PRIVATE_JWK: '{"kty":"EC","d":"PRIVATE-JWK-D-VALUE"}',
    SESSION_SECRET: "SESSION-SECRET-VALUE-0123456789-0123456789",
    OWNER_KEY_HASH: "ownerhashvalue0123456789",
    REVIEWER_KEY_HASH: "reviewerhashvalue0123456789",
    RATE_SALT: "RATE-SALT-VALUE",
    VAPID_PUBLIC_KEY: "PUBLIC-KEY-VALUE",
    OWNER_EMAILS: "someone@example.com",
    ACCESS_AUD: "AUD-TAG-VALUE",
  };

  it("reports state without ever exposing a secret value or length", async () => {
    Object.assign(env, SECRETS, { VAPID_SUBJECT: "mailto:o@example.com", PUSH_ENABLED: "true" });
    const r = await api("/api/owner/health");
    expect(r.status).toBe(200);
    const text = await r.text();
    for (const v of Object.values(SECRETS)) expect(text).not.toContain(v);
    expect(text).not.toContain("someone@example.com");
    const j = JSON.parse(text) as Json;
    expect(j.ok).toBe(true);
    expect(j.checks).toMatchObject({
      database: "ok",
      schema: { version: REQUIRED_SCHEMA, required: REQUIRED_SCHEMA, ok: true },
      turnstileSecret: "configured",
      turnstileVerify: "not-tested",
      submissionsEnabled: true,
      pushConfigured: { vapidPublic: true, vapidPrivate: true, subject: true },
      authMode: "local-dev",
      retention: { mode: "days", days: 365, source: "env" },
    });
    expect(JSON.stringify(j.notes)).toMatch(/does not prove/i);
    // only booleans / fixed words / counts: no string value in `checks` is long enough to be a secret
    const strings: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === "string") strings.push(v);
      else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    walk(j.checks);
    expect(strings.every((s) => s.length <= 20)).toBe(true);
  });

  it("shows missing configuration", async () => {
    delete env.TURNSTILE_SECRET;
    env.SUBMISSIONS_ENABLED = "false";
    const j = await getJson("/api/owner/health");
    expect(j.checks.turnstileSecret).toBe("missing");
    expect(j.checks.submissionsEnabled).toBe(false);
    expect(j.checks.pushConfigured).toEqual({
      vapidPublic: false,
      vapidPrivate: false,
      subject: false,
    });
  });

  it("is owner-only", async () => {
    const anon: Env = { ...env, DEV_OWNER_EMAIL: undefined as never };
    const r = await api("/api/owner/health", {}, anon);
    expect(r.status).toBe(401);
    expect(await r.text()).not.toContain("checks");
  });

  it("tracks the last Turnstile outcome by class only", async () => {
    expect((await getJson("/api/owner/health")).checks.turnstileVerify).toBe("not-tested");
    await submit(quote(), "good-token");
    let h = (await getJson("/api/owner/health")).checks;
    expect(h.turnstileVerify).toBe("last-ok");
    expect(h.turnstileLast.class).toBe("ok");

    fetcher = (async () =>
      new Response(
        JSON.stringify({ success: false, "error-codes": ["invalid-input-secret"] }),
      )) as typeof fetch;
    await submit(quote(), "TOKEN-SHOULD-NOT-BE-STORED");
    const text = await (await api("/api/owner/health")).text();
    h = (JSON.parse(text) as Json).checks;
    expect(h.turnstileVerify).toBe("last-failed");
    expect(h.turnstileLast.class).toBe("secret_rejected");
    expect(text).not.toContain("TOKEN-SHOULD-NOT-BE-STORED");
    expect(JSON.stringify(raw().prepare("select * from settings").all())).not.toContain(
      "TOKEN-SHOULD-NOT-BE-STORED",
    );

    fetcher = (async () => {
      throw new Error("offline");
    }) as typeof fetch;
    await submit(quote(), "x");
    expect((await getJson("/api/owner/health")).checks.turnstileLast.class).toBe("unreachable");
  });

  it("reports a database error without failing the request", async () => {
    env.DB = {
      prepare: () => {
        throw new Error("d1 down");
      },
      batch: async () => [],
    } as never;
    const j = await getJson("/api/owner/health");
    expect(j.checks.database).toBe("error");
    expect(j.checks.schema.ok).toBe(false);
  });
});

/* ------------------------------------------------------------------ (D) public error classes */

describe("public submission error classes", () => {
  const codeOf = async (r: Response) => ((await r.json()) as Json).error?.code;
  const logs = () => vi.spyOn(console, "warn").mockImplementation(() => {});

  it("submissions_disabled (503)", async () => {
    env.SUBMISSIONS_ENABLED = "false";
    const r = await submit(quote());
    expect(r.status).toBe(503);
    expect(await codeOf(r)).toBe("submissions_disabled");
  });

  it("invalid_input (400), with field names but never the submitted values", async () => {
    const r = await submit(quote({ email: "not-an-email" }));
    expect(r.status).toBe(400);
    const j = (await r.json()) as Json;
    expect(j.ok).toBe(false);
    expect(j.error.code).toBe("invalid_input");
    expect(j.error.fields).toContain("email");
    expect(JSON.stringify(j)).not.toContain("not-an-email");
    const bad = await handle(
      new Request(`${ORIGIN}/api/inquiries`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          "cf-connecting-ip": "8.8.8.8",
        },
        body: "{not json",
      }),
      env,
      { fetcher },
    );
    expect(bad.status).toBe(400);
    expect(await codeOf(bad)).toBe("invalid_input");
  });

  it("verification_failed (403) does not reveal why, and nothing is stored", async () => {
    fetcher = (async () =>
      new Response(
        JSON.stringify({ success: false, "error-codes": ["invalid-input-secret"] }),
      )) as typeof fetch;
    const r = await submit(quote());
    expect(r.status).toBe(403);
    const text = await r.text();
    expect(text).toContain("verification_failed");
    expect(text).not.toMatch(/secret|invalid-input/i);
    expect(count("inquiries")).toBe(0);
  });

  it("rate_limited (429) carries Retry-After and runs BEFORE validation and Turnstile", async () => {
    for (let i = 0; i < 5; i++) expect((await submit(quote())).status).toBe(201);
    const calls: string[] = [];
    fetcher = (async (u: string | URL | Request) => {
      calls.push(String(u));
      return new Response(JSON.stringify({ success: true }));
    }) as typeof fetch;
    // An invalid body from a throttled address is 429, not 400: validation never ran.
    const r = await submit({ kind: "nonsense" });
    expect(r.status).toBe(429);
    expect(await codeOf(r)).toBe("rate_limited");
    expect(Number(r.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(calls).toEqual([]); // Turnstile was not called either
  });

  it("temporarily_unavailable (503) for database errors, and success is never claimed", async () => {
    const warn = logs();
    env.DB = {
      prepare: () => {
        throw new Error("d1 down: sam@example.com");
      },
      batch: async () => [],
    } as never;
    const r = await submit(quote());
    expect(r.status).toBe(503);
    const text = await r.text();
    expect(text).toContain("temporarily_unavailable");
    expect(text).not.toMatch(/sam@example|d1 down/);
    const logged = warn.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain("temporarily_unavailable");
    expect(logged).not.toMatch(/sam@example|555-0100|d1 down/);
    warn.mockRestore();
  });

  it("temporarily_unavailable (503) when only the store step fails", async () => {
    const real = env.DB;
    env.DB = {
      ...real,
      prepare: (sql: string) => {
        if (sql.includes("INSERT OR IGNORE INTO inquiries")) throw new Error("boom");
        return real.prepare(sql);
      },
      batch: real.batch.bind(real),
    } as never;
    const warn = logs();
    const r = await submit(quote());
    warn.mockRestore();
    expect(r.status).toBe(503);
    expect(await codeOf(r)).toBe("temporarily_unavailable");
  });

  it("conflict (409) for a reused submission id with different content; a true retry is 200", async () => {
    const id = crypto.randomUUID();
    expect((await submit(quote({ submissionId: id }))).status).toBe(201);
    expect((await submit(quote({ submissionId: id }), undefined, "7.7.7.7")).status).toBe(200);
    const r = await submit(quote({ submissionId: id, firstName: "Other" }), undefined, "7.7.7.8");
    expect(r.status).toBe(409);
    expect(await codeOf(r)).toBe("conflict");
    expect(count("inquiries")).toBe(1);
  });

  it("every failure body is {ok:false,error:{code,message}} with a friendly message", async () => {
    const r = await submit(quote({ email: "x" }));
    const j = (await r.json()) as Json;
    expect(Object.keys(j).sort()).toEqual(["error", "ok"]);
    expect(typeof j.error.message).toBe("string");
    expect(j.error.message).not.toMatch(/exception|stack|sql|zod/i);
  });
});

/* ------------------------------------------------------------------ (E) schema-version guard */

describe("schema-version guard", () => {
  it("the Worker requires the version the newest migration writes", () => {
    const sql = readFileSync("worker/migrations/0012_receipts_followups.sql", "utf8");
    expect(sql).toMatch(
      new RegExp(`UPDATE schema_meta SET version = ${REQUIRED_SCHEMA} WHERE id = 1`),
    );
    expect(
      (raw().prepare("select version from schema_meta where id=1").get() as Json).version,
    ).toBe(REQUIRED_SCHEMA);
  });

  it("answers 503 schema_outdated and writes nothing when the database is behind (no schema_meta)", async () => {
    env.DB = makeDb("0004");
    const r = await submit(quote());
    expect(r.status).toBe(503);
    const j = (await r.json()) as Json;
    expect(j.error.code).toBe("temporarily_unavailable");
    expect(j.error.reason).toBe("schema_outdated");
    expect(r.headers.get("retry-after")).toBeTruthy();
    expect(count("inquiries")).toBe(0);
    expect(count("rate_events")).toBe(1); // abuse counter still ran first; nothing else was written
    const o = await api("/api/owner/inquiries");
    expect(o.status).toBe(503);
    expect(((await o.json()) as Json).error.reason).toBe("schema_outdated");
    expect((await api("/api/owner/settings")).status).toBe(503);
  });

  it("answers 503 when schema_meta exists but is lower than required", async () => {
    raw().exec("update schema_meta set version = 4");
    const r = await submit(quote());
    expect(r.status).toBe(503);
    expect(((await r.json()) as Json).error.reason).toBe("schema_outdated");
    expect(count("inquiries")).toBe(0);
  });

  it("health still answers when the schema is outdated, and says so", async () => {
    env.DB = makeDb("0004");
    const r = await api("/api/owner/health");
    expect(r.status).toBe(200);
    const j = (await r.json()) as Json;
    expect(j.checks.schema).toEqual({ version: 0, required: REQUIRED_SCHEMA, ok: false });
    expect(j.checks.database).toBe("ok");
  });

  it("recovers as soon as the migration is applied", async () => {
    const db = makeDb("0004");
    env.DB = db;
    expect((await submit(quote())).status).toBe(503);
    db.raw.exec(readFileSync("worker/migrations/0005_settings_schema.sql", "utf8"));
    expect((await submit(quote(), undefined, "5.5.5.5")).status).toBe(503); // 0005 alone is now behind
    db.raw.exec(readFileSync("worker/migrations/0006_scheduling.sql", "utf8"));
    expect((await submit(quote(), undefined, "6.6.6.6")).status).toBe(503); // 0006 alone is now behind
    db.raw.exec(readFileSync("worker/migrations/0007_quote_pricing.sql", "utf8"));
    expect((await submit(quote(), undefined, "7.7.7.7")).status).toBe(503); // 0007 alone is now behind
    db.raw.exec(readFileSync("worker/migrations/0008_opportunities.sql", "utf8"));
    expect((await submit(quote(), undefined, "8.8.8.8")).status).toBe(503); // 0008 alone is now behind
    db.raw.exec(readFileSync("worker/migrations/0009_memberships.sql", "utf8"));
    expect((await submit(quote(), undefined, "9.9.9.9")).status).toBe(503); // 0009 alone is now behind
    db.raw.exec(readFileSync("worker/migrations/0010_request_photos.sql", "utf8"));
    expect((await submit(quote(), undefined, "10.1.1.1")).status).toBe(503); // 0010 alone is now behind
    db.raw.exec(readFileSync("worker/migrations/0011_intake.sql", "utf8"));
    db.raw.exec(readFileSync("worker/migrations/0012_receipts_followups.sql", "utf8"));
    expect((await submit(quote(), undefined, "11.1.1.1")).status).toBe(201);
  });
});

/* ------------------------------------------------------------------ (F) notifications never lose an inquiry */

describe("notification failure never loses an accepted inquiry", () => {
  const pushOn = async () => {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
      "sign",
      "verify",
    ]);
    env.PUSH_ENABLED = "true";
    env.VAPID_PUBLIC_KEY = "pub";
    env.VAPID_PRIVATE_JWK = JSON.stringify(await crypto.subtle.exportKey("jwk", kp.privateKey));
    env.VAPID_SUBJECT = "mailto:owner@example.com";
    await env.DB.prepare(
      "insert into push_subscriptions (endpoint,p256dh,auth,owner_email,created_at) values ('https://push.example/1','a','b','o@example.com','now')",
    ).run();
  };

  it("push service errors, network failure and a broken notification log all leave the inquiry stored", async () => {
    await pushOn();
    for (const [i, f] of [
      async () => new Response("", { status: 500 }),
      async () => {
        throw new Error("network");
      },
    ].entries()) {
      fetcher = (async (u: string | URL | Request) =>
        String(u).includes("turnstile")
          ? new Response(JSON.stringify({ success: true }))
          : f()) as typeof fetch;
      const r = await submit(quote(), "tok", `10.0.0.${i}`);
      expect(r.status).toBe(201);
    }
    expect(count("inquiries")).toBe(2);
    raw().exec("drop table notification_log");
    const r = await submit(quote(), "tok", "10.0.0.9");
    expect(r.status).toBe(201);
    expect(count("inquiries")).toBe(3);
  });

  it("email backup failure does not matter either", async () => {
    env.EMAIL_BACKUP_ENABLED = "true";
    env.EMAIL_FROM = "a@example.com";
    env.EMAIL_TO = "b@example.com";
    env.EMAIL = {
      send: async () => {
        throw new Error("mail down");
      },
    };
    expect((await submit(quote())).status).toBe(201);
    expect(count("inquiries")).toBe(1);
  });

  it("notifications carry no customer data", async () => {
    await pushOn();
    const bodies: string[] = [];
    fetcher = (async (u: string | URL | Request, init?: RequestInit) => {
      if (String(u).includes("turnstile")) return new Response(JSON.stringify({ success: true }));
      bodies.push(JSON.stringify([init?.body ?? "", init?.headers ?? {}]));
      return new Response("", { status: 201 });
    }) as typeof fetch;
    await submit(quote({ firstName: "Zelda", email: "zelda@example.com" }));
    expect(bodies.length).toBe(1);
    expect(bodies[0]).not.toMatch(/Zelda|zelda@|555-0100/);
  });
});

/* ------------------------------------------------------------------ (J) staging key rotation */

describe("staging key rotation revokes sessions", () => {
  const OWNER_KEY = "owner-key-" + "x".repeat(40);
  const REVIEWER_KEY = "reviewer-key-" + "y".repeat(40);
  const SECRET = "s".repeat(40);
  const S_ORIGIN = "https://staging.example.workers.dev";
  let senv: Env;
  beforeEach(async () => {
    senv = {
      DB: makeDb(),
      ENVIRONMENT: "staging",
      AUTH_MODE: "session",
      ALLOWED_ORIGIN: S_ORIGIN,
      SUBMISSIONS_ENABLED: "true",
      TURNSTILE_SECRET: "t",
      RATE_SALT: "salt",
      SESSION_SECRET: SECRET,
      OWNER_KEY_HASH: await hmacHex(SECRET, OWNER_KEY),
      REVIEWER_KEY_HASH: await hmacHex(SECRET, REVIEWER_KEY),
      ASSETS: { fetch: async () => new Response("<html></html>") },
    };
  });
  const call = (path: string, init: RequestInit & { cookie?: string } = {}) => {
    const { cookie, ...rest } = init;
    return stagingFetch(
      new Request(`${S_ORIGIN}${path}`, {
        ...rest,
        headers: {
          "cf-connecting-ip": "3.3.3.3",
          ...(cookie ? { cookie } : {}),
          ...(rest.headers as object),
        },
      }),
      senv,
      { fetcher },
    );
  };
  const login = (key: string) =>
    call("/staging/login", {
      method: "POST",
      headers: { origin: S_ORIGIN, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ password: key, next: "/" }),
    });
  const cookie = async (key: string) =>
    ((await login(key)).headers.get("set-cookie") ?? "").split(";")[0]!;

  it("a full rotation (new session secret + new key hashes, as setup-staging does) ends every old session and key", async () => {
    const o = await cookie(OWNER_KEY);
    const r = await cookie(REVIEWER_KEY);
    expect((await call("/api/owner/me", { cookie: o })).status).toBe(200);
    expect((await call("/services/", { cookie: r })).status).toBe(200);

    const NEW_SECRET = "n".repeat(40);
    const NEW_OWNER = "new-owner-" + "a".repeat(40);
    const NEW_REVIEWER = "new-reviewer-" + "b".repeat(40);
    senv.SESSION_SECRET = NEW_SECRET;
    senv.OWNER_KEY_HASH = await hmacHex(NEW_SECRET, NEW_OWNER);
    senv.REVIEWER_KEY_HASH = await hmacHex(NEW_SECRET, NEW_REVIEWER);

    expect((await call("/api/owner/me", { cookie: o })).status).toBe(401);
    expect((await call("/services/", { cookie: r })).status).toBe(401);
    expect((await login(OWNER_KEY)).status).toBe(401); // the old keys no longer sign in
    expect((await login(REVIEWER_KEY)).status).toBe(401);
    const fresh = await cookie(NEW_OWNER);
    expect((await call("/api/owner/me", { cookie: fresh })).status).toBe(200);
  });

  it("a staging session cookie is worthless against a production-mode (Cloudflare Access) Worker", async () => {
    const o = await cookie(OWNER_KEY);
    const prod: Env = {
      DB: senv.DB,
      ENVIRONMENT: "production",
      ALLOWED_ORIGIN: S_ORIGIN,
      ACCESS_TEAM_DOMAIN: "team.cloudflareaccess.com",
      ACCESS_AUD: "aud",
      OWNER_EMAILS: "bob@example.com",
    };
    const r = await handle(
      new Request(`${S_ORIGIN}/api/owner/me`, { headers: { cookie: o } }),
      prod,
      { fetcher },
    );
    expect(r.status).toBe(401);
  });

  it("staging credentials are independent of production auth settings", () => {
    const prodToml = readFileSync("worker/wrangler.toml", "utf8");
    const stagingToml = readFileSync("worker/wrangler.staging.toml", "utf8");
    expect(prodToml).not.toMatch(/AUTH_MODE\s*=\s*"session"/);
    expect(stagingToml).toMatch(/AUTH_MODE\s*=\s*"session"/);
    // production never lists the staging sign-in secrets as required
    expect(prodToml).not.toMatch(/SESSION_SECRET|OWNER_KEY_HASH|REVIEWER_KEY_HASH/);
  });
});

/* ------------------------------------------------------------------ (H) closed / completed filters */

describe("completed vs closed filters", () => {
  async function seed() {
    const ids: Record<string, string> = {};
    for (const [i, st] of (["new", "completed", "closed", "contacted"] as const).entries()) {
      const r = await submit(quote(), "tok", `4.4.4.${i}`);
      const id = ((await r.json()) as Json).reference as string;
      raw().exec(`update inquiries set status='${st}' where id='${id}'`);
      ids[st] = id;
    }
    return ids;
  }
  const idsOf = (j: Json) => (j.inquiries as { id: string }[]).map((i) => i.id).sort();

  it("follow-up = contacted + quoted; arranged = agreed; an agreed record never needs a response", async () => {
    const ids: Record<string, string> = {};
    for (const [i, st] of (["contacted", "quoted", "agreed", "new"] as const).entries()) {
      const r = await submit(quote(), "tok", `5.5.5.${i}`);
      const id = ((await r.json()) as Json).reference as string;
      raw().exec(`update inquiries set status='${st}' where id='${id}'`);
      ids[st] = id;
    }
    const q = (f: string) => getJson(`/api/owner/inquiries?filter=${f}&limit=25`);
    expect(idsOf(await q("follow-up"))).toEqual([ids["contacted"]!, ids["quoted"]!].sort());
    expect(idsOf(await q("arranged"))).toEqual([ids["agreed"]!]);
    const all = await q("all");
    expect(all.counts).toMatchObject({ all: 4, new: 1, "follow-up": 2, arranged: 1 });
    expect(await getJson("/api/owner/summary")).toMatchObject({ followUp: 2, arranged: 1 });
  });

  it("separates completed, closed and finished, with counts for all", async () => {
    const ids = await seed();
    const q = (f: string) => getJson(`/api/owner/inquiries?filter=${f}&limit=25`);
    expect(idsOf(await q("completed"))).toEqual([ids["completed"]!]);
    expect(idsOf(await q("closed"))).toEqual([ids["closed"]!]);
    expect(idsOf(await q("finished"))).toEqual([ids["completed"]!, ids["closed"]!].sort());
    const j = await q("all");
    expect(j.counts).toEqual({
      all: 4,
      new: 1,
      open: 2,
      "follow-up": 1,
      arranged: 0,
      completed: 1,
      closed: 1,
      finished: 2,
      dated: 0,
      due: 0,
    });
    expect(j.total).toBe(4);
  });

  it("the non-paged list endpoint and summary agree", async () => {
    const ids = await seed();
    const l = await getJson("/api/owner/inquiries?filter=closed");
    expect(idsOf(l)).toEqual([ids["closed"]!]);
    const s = await getJson("/api/owner/summary");
    expect(s).toMatchObject({ completed: 1, finished: 2, closed: 2, total: 4 });
  });
});
