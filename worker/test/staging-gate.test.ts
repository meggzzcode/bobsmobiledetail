// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { handle } from "../src/index";
import { _resetAuthCache } from "../src/auth";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";
import { gate, type GateEnv } from "../../functions/_middleware";
import { forward } from "../../functions/api/[[path]]";

const SITE = "https://bobs-staging.pages.dev";
const TEAM = "team.cloudflareaccess.com";
const AUD = "stg-aud";
const b64u = (b: ArrayBuffer | Uint8Array) =>
  Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString("base64url");

async function kit() {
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
  const sign = async (email: string, over: Record<string, unknown> = {}) => {
    const h = b64u(new TextEncoder().encode(JSON.stringify({ alg: "RS256", kid: "k1" })));
    const p = b64u(
      new TextEncoder().encode(
        JSON.stringify({
          iss: `https://${TEAM}`,
          aud: [AUD],
          exp: Math.floor(Date.now() / 1000) + 600,
          email,
          ...over,
        }),
      ),
    );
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

let k: Awaited<ReturnType<typeof kit>>;
let workerEnv: Env;
let gateEnv: GateEnv;
let seen: Request[];
let apiBinding: { fetch(r: Request): Promise<Response> };

beforeEach(async () => {
  _resetAuthCache();
  k = await kit();
  seen = [];
  workerEnv = {
    DB: makeDb(),
    ALLOWED_ORIGIN: SITE,
    SUBMISSIONS_ENABLED: "true",
    REQUIRE_ACCESS_FOR_PUBLIC: "true",
    TURNSTILE_SECRET: "s",
    ACCESS_TEAM_DOMAIN: TEAM,
    ACCESS_AUD: AUD,
    OWNER_EMAILS: "tester@example.com",
    RATE_SALT: "salt",
  };
  gateEnv = {
    STAGING_GATE: "true",
    ACCESS_TEAM_DOMAIN: TEAM,
    ACCESS_AUD: AUD,
    OWNER_EMAILS: "tester@example.com",
  };
  apiBinding = {
    fetch: (r) => {
      seen.push(r);
      return handle(r, workerEnv, { fetcher: k.fetcher });
    },
  };
});

const okNext = async () => new Response("page", { status: 200 });
const tokenReq = async (path: string, email = "tester@example.com", init: RequestInit = {}) =>
  new Request(`${SITE}${path}`, {
    ...init,
    headers: { "cf-access-jwt-assertion": await k.sign(email), ...(init.headers as object) },
  });
/** The whole staging path: gate first (all requests), then /api/* goes over the service binding. */
async function viaPages(req: Request) {
  return gate(
    req,
    gateEnv,
    () =>
      new URL(req.url).pathname.startsWith("/api/") ? forward(req, { API: apiBinding }) : okNext(),
    k.fetcher,
  );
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
const post = async (body: unknown, token?: string, origin = SITE) =>
  new Request(`${SITE}/api/inquiries`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin,
      "cf-connecting-ip": "9.9.9.9",
      ...(token ? { "cf-access-jwt-assertion": token } : {}),
    },
    body: JSON.stringify({ turnstileToken: "tok", inquiry: body }),
  });

describe("staging gate (Pages middleware)", () => {
  it("is a pass-through when STAGING_GATE is not 'true' (never affects production)", async () => {
    const r = await gate(new Request(`${SITE}/`), { STAGING_GATE: "false" }, okNext);
    expect(await r.text()).toBe("page");
  });
  it("fails closed with 503 when switched on but not configured", async () => {
    const r = await gate(new Request(`${SITE}/`), { STAGING_GATE: "true" }, okNext);
    expect(r.status).toBe(503);
  });
  it("refuses pages, assets, manager and api without a valid identity", async () => {
    for (const p of [
      "/",
      "/assets/x.js",
      "/manager/",
      "/manager/inquiries/",
      "/api/owner/inquiries",
    ]) {
      const r = await viaPages(new Request(`${SITE}${p}`));
      expect(r.status, p).toBe(403);
      expect(await r.text()).not.toContain("page");
    }
  });
  it("refuses forged, expired, wrong-audience and non-allowlisted identities", async () => {
    const good = await k.sign("tester@example.com");
    const [h, p, s] = good.split(".");
    const mid = Math.floor(s!.length / 2);
    const forged = `${h}.${p}.${s!.slice(0, mid)}${s![mid] === "A" ? "B" : "A"}${s!.slice(mid + 1)}`;
    const tokens = [
      forged,
      await k.sign("tester@example.com", { exp: Math.floor(Date.now() / 1000) - 10 }),
      await k.sign("tester@example.com", { aud: ["other"] }),
      await k.sign("stranger@example.com"),
      "garbage",
    ];
    for (const t of tokens) {
      const r = await viaPages(
        new Request(`${SITE}/manager/`, { headers: { "cf-access-jwt-assertion": t } }),
      );
      expect(r.status).toBe(403);
    }
  });
  it("an empty tester list admits nobody", async () => {
    gateEnv.OWNER_EMAILS = "";
    expect((await viaPages(await tokenReq("/"))).status).toBe(503);
    workerEnv.OWNER_EMAILS = "";
    expect((await apiBinding.fetch(await tokenReq("/api/owner/inquiries"))).status).toBe(401);
  });
  it("lets an allow-listed tester through, and only the PWA manifest/icons bypass", async () => {
    expect((await viaPages(await tokenReq("/manager/"))).status).toBe(200);
    expect((await viaPages(new Request(`${SITE}/manager/manifest.webmanifest`))).status).toBe(200);
    expect((await viaPages(new Request(`${SITE}/manager/icons/icon-192.png`))).status).toBe(200);
    for (const p of [
      "/manager/sw.js",
      "/manager/offline.html",
      "/manager/manifest.webmanifest/x",
      "/",
    ]) {
      expect((await viaPages(new Request(`${SITE}${p}`))).status, p).toBe(403);
    }
    const post1 = await viaPages(
      new Request(`${SITE}/manager/manifest.webmanifest`, { method: "POST" }),
    );
    expect(post1.status).toBe(403);
  });
});

describe("through the forwarding layer to the real Worker", () => {
  it("forwards the request unmodified (origin, identity and client address intact)", async () => {
    const t = await k.sign("tester@example.com");
    const res = await viaPages(await post(quote(), t));
    expect(res.status).toBe(201);
    const fwd = seen[0]!;
    expect(fwd.headers.get("origin")).toBe(SITE);
    expect(fwd.headers.get("cf-access-jwt-assertion")).toBe(t);
    expect(fwd.headers.get("cf-connecting-ip")).toBe("9.9.9.9");
  });
  it("without the API binding every /api call is a 404 (no accidental door)", async () => {
    const r = await forward(await post(quote()), {});
    expect(r.status).toBe(404);
  });
  it("public submission needs the tester identity even if the gate were bypassed", async () => {
    const direct = await apiBinding.fetch(await post(quote()));
    expect(direct.status).toBe(401);
    const stranger = await apiBinding.fetch(
      await post(quote(), await k.sign("stranger@example.com")),
    );
    expect(stranger.status).toBe(401);
    expect(
      (await workerEnv.DB.prepare("select count(*) n from inquiries").first<{ n: number }>())!.n,
    ).toBe(0);
  });
  it("a request from another hostname/alias is refused by the Worker (origin check)", async () => {
    const t = await k.sign("tester@example.com");
    const res = await apiBinding.fetch(
      await post(quote(), t, "https://abc123.bobs-staging.pages.dev"),
    );
    expect(res.status).toBe(403);
  });
  it("owner reads and writes work for testers and only with same-origin + manager header", async () => {
    const t = await k.sign("tester@example.com");
    const sub = await viaPages(await post(quote(), t));
    expect(sub.status).toBe(201);
    const list = await viaPages(await tokenReq("/api/owner/inquiries"));
    expect(list.status).toBe(200);
    const body = (await list.json()) as { inquiries: { id: string; status: string }[] };
    expect(body.inquiries.length).toBe(1);
    const id = body.inquiries[0]!.id;
    const patch = (origin: string | null, hdr: boolean) =>
      viaPages(
        new Request(`${SITE}/api/owner/inquiries/${id}`, {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "cf-access-jwt-assertion": t,
            ...(origin ? { origin } : {}),
            ...(hdr ? { "x-requested-with": "manager" } : {}),
          },
          body: JSON.stringify({ status: "contacted", note: "private note" }),
        }),
      );
    expect((await patch("https://evil.example", true)).status).toBe(403);
    expect((await patch(null, true)).status).toBe(403);
    expect((await patch(SITE, false)).status).toBe(403);
    expect((await patch(SITE, true)).status).toBe(200);
  });
  it("the staging submission gate stays closed unless explicitly enabled", async () => {
    workerEnv.SUBMISSIONS_ENABLED = "false";
    const res = await viaPages(await post(quote(), await k.sign("tester@example.com")));
    expect(res.status).toBe(503);
  });
});
