// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { handle } from "../src/index";
import { _resetAuthCache } from "../src/auth";
import { notifyOwnerDevices, vapidAuthHeader } from "../src/push";
import { purgeExpired } from "../src/inquiries";
import { checkPreferredDate, todayInGeorgia } from "../../src/shared/inquiry";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

const ORIGIN = "https://bobs.example";
const TEAM = "team.cloudflareaccess.com";
const AUD = "aud-tag-123";

const b64u = (b: ArrayBuffer | Uint8Array) =>
  Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString("base64url");

async function accessKit() {
  const kp = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const pub = (await crypto.subtle.exportKey("jwk", kp.publicKey)) as { n: string; e: string };
  const jwks = { keys: [{ kid: "k1", kty: "RSA", alg: "RS256", n: pub.n, e: pub.e }] };
  const sign = async (claims: Record<string, unknown>, kid = "k1") => {
    const h = b64u(new TextEncoder().encode(JSON.stringify({ alg: "RS256", kid })));
    const p = b64u(new TextEncoder().encode(JSON.stringify(claims)));
    const sig = await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      kp.privateKey,
      new TextEncoder().encode(`${h}.${p}`),
    );
    return `${h}.${p}.${b64u(sig)}`;
  };
  const fetcher = (async (u: string | URL | Request) => {
    const url = String(u);
    if (url.includes("/cdn-cgi/access/certs")) return new Response(JSON.stringify(jwks));
    if (url.includes("turnstile")) return new Response(JSON.stringify({ success: true }));
    return new Response("", { status: 201 });
  }) as typeof fetch;
  return { sign, fetcher };
}

const now = () => Math.floor(Date.now() / 1000);
const good = (over: Record<string, unknown> = {}) => ({
  iss: `https://${TEAM}`,
  aud: [AUD],
  exp: now() + 600,
  email: "bob@example.com",
  ...over,
});

function quote(over: Record<string, unknown> = {}) {
  return {
    kind: "quote",
    submissionId: crypto.randomUUID(),
    firstName: "Sam",
    phone: "(770) 555-0100",
    email: "sam@example.com",
    vehicle: "suv",
    concern: "pet-hair",
    location: "Dallas, GA",
    ...over,
  };
}
const submitReq = (inquiry: unknown, token = "tok", headers: Record<string, string> = {}) =>
  new Request(`${ORIGIN}/api/inquiries`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: ORIGIN,
      "cf-connecting-ip": "1.2.3.4",
      ...headers,
    },
    body: JSON.stringify({ turnstileToken: token, inquiry }),
  });

let env: Env;
let kit: Awaited<ReturnType<typeof accessKit>>;
beforeEach(async () => {
  _resetAuthCache();
  kit = await accessKit();
  env = {
    DB: makeDb(),
    ALLOWED_ORIGIN: ORIGIN,
    SUBMISSIONS_ENABLED: "true",
    TURNSTILE_SECRET: "secret",
    ACCESS_TEAM_DOMAIN: TEAM,
    ACCESS_AUD: AUD,
    OWNER_EMAILS: "bob@example.com",
    RATE_SALT: "salt",
  };
});
const send = (r: Request) => handle(r, env, { fetcher: kit.fetcher });
const ownerReq = async (path: string, init: RequestInit = {}, claims = good()) => {
  const method = init.method ?? "GET";
  const headers: Record<string, string> = { "cf-access-jwt-assertion": await kit.sign(claims) };
  if (method !== "GET")
    Object.assign(headers, {
      origin: ORIGIN,
      "x-requested-with": "manager",
      "content-type": "application/json",
    });
  return new Request(`${ORIGIN}${path}`, {
    ...init,
    method,
    headers: { ...headers, ...(init.headers as object) },
  });
};

describe("public submission", () => {
  it("is disabled by default (launch gate)", async () => {
    env.SUBMISSIONS_ENABLED = "false";
    expect((await send(submitReq(quote()))).status).toBe(503);
    expect(env.DB.prepare("select count(*) n from inquiries")).toBeTruthy();
  });
  it("stores a valid quote and returns a safe reference", async () => {
    const res = await send(submitReq(quote()));
    expect(res.status).toBe(201);
    const body = (await res.json()) as { ok: boolean; reference: string };
    expect(body.reference).toMatch(/^Q-[A-Z0-9]{8}$/);
  });
  it("is idempotent for retries (same submissionId => one record)", async () => {
    const q = quote();
    const a = (await (await send(submitReq(q))).json()) as { reference: string };
    const res2 = await send(submitReq(q));
    const b = (await res2.json()) as { reference: string };
    expect(res2.status).toBe(200);
    expect(b.reference).toBe(a.reference);
    const n = await env.DB.prepare("select count(*) n from inquiries").first<{ n: number }>();
    expect(n?.n).toBe(1);
  });
  it("a reused submissionId with different content is refused, not treated as a retry", async () => {
    const q = quote();
    expect((await send(submitReq(q))).status).toBe(201);
    const res = await send(submitReq({ ...q, location: "Somewhere else, GA" }));
    expect(res.status).toBe(409);
    expect(JSON.stringify(await res.json())).not.toMatch(/Q-[A-Z0-9]{8}/); // no reference leaked
    const n = await env.DB.prepare("select count(*) n, max(location) l from inquiries").first<{
      n: number;
      l: string;
    }>();
    expect(n?.n).toBe(1);
    expect(n?.l).toBe("Dallas, GA");
  });
  it("stores partnership inquiries", async () => {
    const res = await send(
      submitReq({
        kind: "partnership",
        submissionId: crypto.randomUUID(),
        name: "Pat",
        phone: "770-555-0101",
        email: "p@example.com",
        org: "Oaks",
        location: "Hiram",
      }),
    );
    expect(res.status).toBe(201);
  });
  it.each([
    ["unknown field", quote({ admin: true })],
    ["bad email", quote({ email: "nope" })],
    ["bad phone", quote({ phone: "12" })],
    ["bad vehicle", quote({ vehicle: "boat" })],
    ["mailto header injection", quote({ email: "a@b.co?bcc=x@evil.com" })],
    ["oversize notes", quote({ notes: "x".repeat(1501) })],
    ["past date", quote({ date: "2001-01-01" })],
    ["impossible date", quote({ date: "2030-02-31" })],
    ["control chars", quote({ firstName: "a\nb" })],
    ["missing id", { ...quote(), submissionId: "x" }],
  ])("rejects %s server-side", async (_n, bad) => {
    const res = await send(submitReq(bad));
    expect(res.status).toBe(400);
    expect(JSON.stringify(await res.json())).not.toContain("sam@example.com");
    const n = await env.DB.prepare("select count(*) n from inquiries").first<{ n: number }>();
    expect(n?.n).toBe(0);
  });
  it("rejects wrong origin, bad content type, oversized body and failed spam check", async () => {
    expect((await send(submitReq(quote(), "tok", { origin: "https://evil.example" }))).status).toBe(
      403,
    );
    expect((await send(submitReq(quote(), "tok", { "content-type": "text/plain" }))).status).toBe(
      415,
    );
    const big = submitReq({ ...quote(), notes: "x".repeat(20_000) });
    expect((await send(big)).status).toBe(413);
    const failing = (async () =>
      new Response(JSON.stringify({ success: false }))) as unknown as typeof fetch;
    expect((await handle(submitReq(quote()), env, { fetcher: failing })).status).toBe(403);
    expect((await send(submitReq(quote(), ""))).status).toBe(403);
  });
  it("rate-limits repeated submissions from one address", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await send(submitReq(quote()))).status);
    expect(codes.filter((c) => c === 429).length).toBe(2);
  });
  it("does not report success when storage fails", async () => {
    env.DB = {
      prepare: () => {
        throw new Error("d1 down");
      },
      batch: async () => [],
    } as never;
    env.RATE_SALT = "";
    const res = await send(submitReq(quote()));
    expect(res.status).toBe(503);
    expect(((await res.json()) as { ok: boolean }).ok).toBe(false);
  });
  it("keeps the stored inquiry when notifications fail", async () => {
    env.PUSH_ENABLED = "true";
    env.VAPID_PUBLIC_KEY = "x";
    env.VAPID_PRIVATE_JWK = "not json";
    await env.DB.prepare(
      "insert into push_subscriptions (endpoint,p256dh,auth,owner_email,created_at) values ('https://push.example/1','a','b','bob@example.com','now')",
    ).run();
    const res = await send(submitReq(quote()));
    expect(res.status).toBe(201);
    const n = await env.DB.prepare("select count(*) n from inquiries").first<{ n: number }>();
    expect(n?.n).toBe(1);
  });
  it("never writes personal data to logs", async () => {
    const seen: string[] = [];
    const orig = { log: console.log, error: console.error, warn: console.warn };
    const spy = (...a: unknown[]) => {
      seen.push(a.join(" "));
    };
    console.log = console.error = console.warn = spy;
    await send(submitReq(quote()));
    await send(submitReq(quote({ email: "bad" })));
    console.log = orig.log;
    console.error = orig.error;
    console.warn = orig.warn;
    expect(seen.join("")).not.toMatch(/sam@example|555-0100/);
  });
});

describe("owner API authorization", () => {
  const paths: [string, string][] = [
    ["GET", "/api/owner/inquiries"],
    ["GET", "/api/owner/inquiries/Q-AAAAAAAA"],
    ["PATCH", "/api/owner/inquiries/Q-AAAAAAAA"],
    ["DELETE", "/api/owner/inquiries/Q-AAAAAAAA"],
    ["GET", "/api/owner/summary"],
    ["POST", "/api/owner/push/subscription"],
    ["DELETE", "/api/owner/push/subscription"],
    ["GET", "/api/owner/push/config"],
  ];
  it.each(paths)("%s %s rejects missing token", async (method, p) => {
    expect(
      (await send(new Request(`${ORIGIN}${p}`, { method, headers: { origin: ORIGIN } }))).status,
    ).toBe(401);
  });
  it("rejects forged, expired, wrong-audience, wrong-issuer and non-allowlisted tokens", async () => {
    const valid = await kit.sign(good());
    const [h, p, sig] = valid.split(".") as [string, string, string];
    const mid = Math.floor(sig.length / 2);
    // Flip a character in the middle of the signature (the last char holds padding bits only).
    const forged = `${h}.${p}.${sig.slice(0, mid)}${sig[mid] === "A" ? "B" : "A"}${sig.slice(mid + 1)}`;
    // Re-use a valid signature with a tampered payload.
    const tamperedPayload = Buffer.from(
      JSON.stringify(good({ email: "bob@example.com", aud: [AUD], exp: now() + 99999 })),
    ).toString("base64url");
    const bad = [
      new Request(`${ORIGIN}/api/owner/inquiries`, {
        headers: { "cf-access-jwt-assertion": forged },
      }),
      new Request(`${ORIGIN}/api/owner/inquiries`, {
        headers: { "cf-access-jwt-assertion": `${h}.${tamperedPayload}.${sig}` },
      }),
      await ownerReq("/api/owner/inquiries", {}, good({ exp: now() - 5 })),
      await ownerReq("/api/owner/inquiries", {}, good({ aud: ["other"] })),
      await ownerReq("/api/owner/inquiries", {}, good({ iss: "https://evil.example" })),
      await ownerReq("/api/owner/inquiries", {}, good({ email: "mallory@example.com" })),
    ];
    for (const r of bad) expect((await send(r)).status).toBe(401);
  });
  it("fails closed when Access is not configured", async () => {
    delete env.ACCESS_AUD;
    expect((await send(await ownerReq("/api/owner/inquiries"))).status).toBe(401);
  });
  it("ignores the dev bypass outside ENVIRONMENT=local", async () => {
    env.DEV_OWNER_EMAIL = "bob@example.com";
    env.ENVIRONMENT = "production";
    expect((await send(new Request(`${ORIGIN}/api/owner/inquiries`))).status).toBe(401);
  });
  it("blocks cross-site writes even with a valid token", async () => {
    const r = await ownerReq("/api/owner/inquiries/Q-AAAAAAAA", { method: "DELETE" });
    r.headers.set("origin", "https://evil.example");
    expect((await send(r)).status).toBe(403);
  });
});

describe("owner inquiry management", () => {
  async function seed(n = 1) {
    const refs: string[] = [];
    for (let i = 0; i < n; i++)
      refs.push(
        (
          (await (await send(submitReq(quote({ firstName: `N${i}` })))).json()) as {
            reference: string;
          }
        ).reference,
      );
    return refs;
  }
  it("lists, counts, filters, updates status and notes, and deletes", async () => {
    const [a, b] = await seed(2);
    const list = (await (await send(await ownerReq("/api/owner/inquiries"))).json()) as {
      inquiries: { id: string }[];
    };
    expect(list.inquiries).toHaveLength(2);
    let s = (await (await send(await ownerReq("/api/owner/summary"))).json()) as Record<
      string,
      number
    >;
    expect(s).toMatchObject({ new: 2, followUp: 0, total: 2 });

    const patch = await send(
      await ownerReq(`/api/owner/inquiries/${a}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "contacted", note: "Left voicemail" }),
      }),
    );
    expect(patch.status).toBe(200);
    s = (await (await send(await ownerReq("/api/owner/summary"))).json()) as Record<string, number>;
    expect(s).toMatchObject({ new: 1, followUp: 1 });
    const fu = (await (
      await send(await ownerReq("/api/owner/inquiries?filter=follow-up"))
    ).json()) as { inquiries: { id: string; note: string; status: string }[] };
    expect(fu.inquiries).toEqual([
      expect.objectContaining({ id: a, note: "Left voicemail", status: "contacted" }),
    ]);

    const bad = await send(
      await ownerReq(`/api/owner/inquiries/${a}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "hacked" }),
      }),
    );
    expect(bad.status).toBe(400);
    expect(
      (await send(await ownerReq(`/api/owner/inquiries/${b}`, { method: "DELETE" }))).status,
    ).toBe(200);
    expect((await send(await ownerReq(`/api/owner/inquiries/${b}`))).status).toBe(404);
    expect((await send(await ownerReq("/api/owner/inquiries/not-a-ref"))).status).toBe(404);
  });
  it("is safe against SQL injection in ids and filters", async () => {
    await seed(1);
    // An unsupported filter is refused (400), never "everything" and never interpreted as SQL.
    const r = await send(await ownerReq("/api/owner/inquiries?filter=new'%20OR%201=1--"));
    expect(r.status).toBe(400);
    expect(((await r.json()) as { inquiries?: unknown }).inquiries).toBeUndefined();
    const r2 = await send(
      await ownerReq("/api/owner/inquiries?filter=new&limit=5&q=%27%20OR%201=1--"),
    );
    expect(r2.status).toBe(200);
    expect(((await r2.json()) as { inquiries: unknown[] }).inquiries).toHaveLength(0);
    expect((await send(await ownerReq("/api/owner/inquiries/Q-1'%20OR%20'1'='1"))).status).toBe(
      404,
    );
  });
  it("registers and removes push subscriptions for authorized owners only", async () => {
    const sub = { endpoint: "https://push.example/abc", keys: { p256dh: "k", auth: "a" } };
    expect(
      (
        await send(
          await ownerReq("/api/owner/push/subscription", {
            method: "POST",
            body: JSON.stringify(sub),
          }),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await send(
          await ownerReq("/api/owner/push/subscription", {
            method: "POST",
            body: JSON.stringify({ ...sub, endpoint: "http://insecure" }),
          }),
        )
      ).status,
    ).toBe(400);
    const c = await env.DB.prepare("select count(*) n from push_subscriptions").first<{
      n: number;
    }>();
    expect(c?.n).toBe(1);
    await send(
      await ownerReq("/api/owner/push/subscription", {
        method: "DELETE",
        body: JSON.stringify({ endpoint: sub.endpoint }),
      }),
    );
    const d = await env.DB.prepare("select count(*) n from push_subscriptions").first<{
      n: number;
    }>();
    expect(d?.n).toBe(0);
  });
  it("purges only old finished inquiries", async () => {
    const [a, b] = await seed(2);
    (env.DB as unknown as { raw: { exec(s: string): void } }).raw.exec(
      `update inquiries set status='closed', updated_at='2000-01-01T00:00:00Z' where id='${a}'`,
    );
    await purgeExpired(env);
    const rows = await env.DB.prepare("select id from inquiries").all<{ id: string }>();
    expect(rows.results?.map((r) => r.id)).toEqual([b]);
  });
});

describe("web push", () => {
  async function vapid() {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
      "sign",
      "verify",
    ]);
    const priv = JSON.stringify(await crypto.subtle.exportKey("jwk", kp.privateKey));
    const pub = b64u(await crypto.subtle.exportKey("raw", kp.publicKey));
    return { priv, pub, kp };
  }
  it("signs a valid ES256 VAPID header with <24h expiry and the push-service audience", async () => {
    const v = await vapid();
    const h = await vapidAuthHeader(
      "https://fcm.googleapis.com/fcm/send/abc",
      { VAPID_PRIVATE_JWK: v.priv, VAPID_PUBLIC_KEY: v.pub, VAPID_SUBJECT: "mailto:a@b.co" },
      1000,
    );
    const m = /^vapid t=([^,]+), k=(.+)$/.exec(h)!;
    const [hd, bd, sig] = m[1]!.split(".");
    expect(JSON.parse(Buffer.from(hd!, "base64url").toString())).toEqual({
      typ: "JWT",
      alg: "ES256",
    });
    const claims = JSON.parse(Buffer.from(bd!, "base64url").toString());
    expect(claims.aud).toBe("https://fcm.googleapis.com");
    expect(claims.exp - 1000).toBeLessThan(86400);
    expect(m[2]).toBe(v.pub);
    const ok = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      v.kp.publicKey,
      Buffer.from(sig!, "base64url"),
      new TextEncoder().encode(`${hd}.${bd}`),
    );
    expect(ok).toBe(true);
  });
  it("sends payload-less pushes, drops expired (410) subscriptions and keeps others", async () => {
    const v = await vapid();
    Object.assign(env, {
      PUSH_ENABLED: "true",
      VAPID_PRIVATE_JWK: v.priv,
      VAPID_PUBLIC_KEY: v.pub,
    });
    for (const e of ["https://push.example/ok", "https://push.example/gone"])
      await env.DB.prepare(
        "insert into push_subscriptions (endpoint,p256dh,auth,owner_email,created_at) values (?, 'a','b','bob@example.com','now')",
      )
        .bind(e)
        .run();
    const calls: { url: string; body: unknown }[] = [];
    const f = (async (u: string, init: RequestInit) => {
      calls.push({ url: u, body: init.body });
      return new Response("", { status: u.endsWith("gone") ? 410 : 201 });
    }) as unknown as typeof fetch;
    const r = await notifyOwnerDevices(env, "Q-AAAAAAAA", f);
    expect(r).toEqual({ sent: 1, failed: 1 });
    expect(calls.every((c) => c.body === undefined)).toBe(true); // no customer data in the push
    const left = await env.DB.prepare("select endpoint from push_subscriptions").all<{
      endpoint: string;
    }>();
    expect(left.results).toEqual([{ endpoint: "https://push.example/ok" }]);
  });
  it("is skipped while disabled", async () => {
    expect(await notifyOwnerDevices(env, "Q-AAAAAAAA")).toEqual({ sent: 0, failed: 0 });
  });
});

describe("appointment date rule (Georgia time)", () => {
  it("accepts today in Georgia, rejects yesterday, far future", () => {
    const t = new Date("2026-12-02T03:00:00Z"); // still Dec 1 in Georgia
    expect(todayInGeorgia(t)).toBe("2026-12-01");
    expect(checkPreferredDate("2026-12-01", t)).toBeNull();
    expect(checkPreferredDate("2026-11-30", t)).not.toBeNull();
    expect(checkPreferredDate("2030-01-01", t)).not.toBeNull();
    expect(checkPreferredDate("", t)).toBeNull();
  });
});
