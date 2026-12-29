// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  parseRequiredSchema,
  parseToml,
  runGate,
  SCHEMA_SRC,
  WRANGLER_TOML,
} from "../../scripts/check-schema-gate.mjs";
import {
  redirectLines,
  COMMUNITY_REDIRECT,
  COMMUNITY_RULES,
  MOVED_RULES,
} from "../../scripts/lib/redirects.mjs";
import { REQUIRED_SCHEMA } from "../src/schema";
import { hmacHex } from "../src/staging-auth";
import { isCommunityShellPath, stagingFetch } from "../src/staging-entry";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

/* ------------------------------------------------------------------ schema gate */

describe("pre-deployment schema gate", () => {
  const SECRET = "cf-token-SECRET-VALUE-123456";
  const creds = { CLOUDFLARE_API_TOKEN: SECRET }; // account and database come from worker/wrangler.staging.toml
  const reply = (body: unknown, status = 200) =>
    (async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      })) as typeof fetch;
  const d1 = (version: number | null) =>
    reply({
      success: true,
      errors: [],
      result: [{ success: true, results: version === null ? [] : [{ version }] }],
    });

  it("reads the real required version and database id from the repository files", () => {
    expect(parseRequiredSchema(readFileSync(SCHEMA_SRC, "utf8"))).toBe(REQUIRED_SCHEMA);
    expect(parseToml(readFileSync(WRANGLER_TOML, "utf8")).databaseId).toBe(
      "adcfb319-654d-4a2e-b07e-be7f33733918",
    );
    expect(
      parseToml('# database_id = "commented"\n[[d1_databases]]\ndatabase_id = "real" # x')
        .databaseId,
    ).toBe("real");
  });

  it("passes when the database is at or above the required version", async () => {
    for (const v of [REQUIRED_SCHEMA, REQUIRED_SCHEMA + 1])
      expect((await runGate({ env: creds, fetcher: d1(v) })).code).toBe(0);
  });

  it("FAILS (non-zero) when the database is behind, and never prints the token", async () => {
    const logs: string[] = [];
    const r = await runGate({
      env: creds,
      fetcher: d1(REQUIRED_SCHEMA - 1),
      log: (m) => logs.push(m),
    });
    expect(r.code).toBe(1);
    expect(r.message).toMatch(
      new RegExp(`schema ${REQUIRED_SCHEMA - 1} but this Worker needs ${REQUIRED_SCHEMA}`),
    );
    expect(JSON.stringify([r, logs])).not.toContain(SECRET);
    expect((await runGate({ env: creds, fetcher: d1(null) })).code).toBe(1); // empty schema_meta = 0
    const noTable = reply(
      { success: false, errors: [{ message: "no such table: schema_meta" }] },
      400,
    );
    expect((await runGate({ env: creds, fetcher: noTable })).code).toBe(1); // older than 0005
  });

  it("queries the real account/database through the D1 REST API with a Bearer token and a read-only SELECT", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const spy = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(
        JSON.stringify({ success: true, result: [{ success: true, results: [{ version: 99 }] }] }),
      );
    }) as unknown as typeof fetch;
    await runGate({ env: creds, fetcher: spy });
    expect(seen!.url).toBe(
      "https://api.cloudflare.com/client/v4/accounts/32e97f9f092fa64171a5e7d73aed392a/d1/database/adcfb319-654d-4a2e-b07e-be7f33733918/query",
    );
    expect((seen!.init.headers as Record<string, string>)["authorization"]).toBe(
      `Bearer ${SECRET}`,
    );
    expect(JSON.parse(String(seen!.init.body)).sql).toMatch(/^SELECT version FROM schema_meta/);
    expect(seen!.url).not.toContain(SECRET);
  });

  it("missing credentials FAIL the gate (fail closed by default; no GATE_STRICT needed)", async () => {
    const r = await runGate({ env: {} });
    expect(r.code).toBe(2);
    expect(r.message).toMatch(/NOT RUN: missing GATE_D1_TOKEN/);
    expect((await runGate({ env: { GATE_STRICT: "true" } })).code).toBe(2);
  });

  it("credentials present but the check cannot run: fails closed (there is no soft-fail any more)", async () => {
    const denied = reply({ success: false, errors: [{ message: "Authentication error" }] }, 403);
    const r = await runGate({ env: creds, fetcher: denied });
    expect(r.code).toBe(2);
    expect(r.message).toMatch(/HTTP 403/);
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    expect((await runGate({ env: creds, fetcher: down })).code).toBe(2);
    const logs: string[] = [];
    const soft = await runGate({
      env: { ...creds, GATE_SOFT_FAIL: "true" },
      fetcher: denied,
      log: (m) => logs.push(m),
    });
    expect(soft.code).toBe(2);
    expect(JSON.stringify([soft, logs])).not.toContain(SECRET);
  });
});

/* ------------------------------------------------------------------ SPA shell for /community/* */

describe("community shell serving", () => {
  it("classifies shell paths: extension-less paths under /community/ only", () => {
    for (const p of [
      "/community",
      "/community/",
      "/community/status/",
      "/community/ABC/visit/XYZ",
      "/community/ABC/visit/XYZ/",
    ])
      expect(isCommunityShellPath(p), p).toBe(true);
    for (const p of [
      "/",
      "/communityx",
      "/community/app.js",
      "/community/img/a.png",
      "/manager/",
      "/other/unknown",
      "/api/public/community/x",
    ])
      expect(isCommunityShellPath(p), p).toBe(false);
  });

  const stage = "https://stage.example.workers.dev";
  const secret = "s".repeat(40);
  async function kit(shell = true) {
    const asked: string[] = [];
    const staging: Env = {
      DB: makeDb(),
      ENVIRONMENT: "staging",
      AUTH_MODE: "session",
      ALLOWED_ORIGIN: stage,
      SESSION_SECRET: secret,
      OWNER_KEY_HASH: await hmacHex(secret, "o".repeat(40)),
      REVIEWER_KEY_HASH: await hmacHex(secret, "r".repeat(40)),
      ASSETS: {
        fetch: async (req: Request) => {
          const p = new URL(req.url).pathname;
          asked.push(p);
          return shell && p === "/community/"
            ? new Response("<html>SHELL</html>", {
                status: 200,
                headers: { "content-type": "text/html", etag: "x" },
              })
            : new Response("missing", { status: 404 });
        },
      },
    };
    const login = async (key: string) => {
      const r = await stagingFetch(
        new Request(`${stage}/staging/login`, {
          method: "POST",
          headers: {
            origin: stage,
            "content-type": "application/x-www-form-urlencoded",
            "cf-connecting-ip": "9.9.9.9",
          },
          body: new URLSearchParams({ password: key, next: "/" }),
        }),
        staging,
      );
      return (r.headers.get("set-cookie") ?? "").split(";")[0]!;
    };
    const get = (path: string, cookie?: string, method = "GET") =>
      stagingFetch(
        new Request(`${stage}${path}`, {
          method,
          headers: { accept: "text/html", ...(cookie ? { cookie } : {}) },
        }),
        staging,
      );
    return { get, login, asked };
  }

  it("serves the one prerendered shell for dynamic community URLs, behind the staging session gate", async () => {
    const { get, login, asked } = await kit();
    const owner = await login("o".repeat(40));
    const reviewer = await login("r".repeat(40));
    for (const cookie of [owner, reviewer])
      for (const p of [
        "/community/ABCDEFGHJKMN/visit/ABCDEFGHJK",
        "/community/status/",
        "/community/status",
      ]) {
        const r = await get(p, cookie);
        expect(r.status, p).toBe(200);
        expect(await r.text()).toContain("SHELL");
        expect(r.headers.get("cache-control")).toMatch(/no-store/);
        expect(r.headers.get("x-robots-tag")).toMatch(/noindex/);
      }
    expect(asked).toContain("/community/");
    // anonymous: bounced to the sign-in page, the shell is never fetched for them
    const before = asked.length;
    const anon = await get("/community/status/");
    expect(anon.status).toBe(302);
    expect(anon.headers.get("location")).toMatch(/^\/staging\/login/);
    expect((await get("/community/status/", undefined, "HEAD")).status).toBe(401);
    expect(asked.length).toBe(before);
  });

  it("unknown assets and other paths keep their 404; non-GET stays 405; a build without the shell is unchanged", async () => {
    const { get, login } = await kit();
    const owner = await login("o".repeat(40));
    expect((await get("/community/app.js", owner)).status).toBe(404);
    expect((await get("/community/img/missing.png", owner)).status).toBe(404);
    expect((await get("/some/unknown/page", owner)).status).toBe(404);
    expect((await get("/community/status/", owner, "POST")).status).toBe(405);
    const none = await kit(false);
    const o2 = await none.login("o".repeat(40));
    expect((await none.get("/community/status/", o2)).status).toBe(404);
  });
});

/* ------------------------------------------------------------------ _redirects for Cloudflare Pages */

describe("production _redirects", () => {
  it("emits the community rewrite only when the shell page was prerendered", () => {
    expect(COMMUNITY_REDIRECT).toBe("/community/:cid/ /community/index.html 200");
    // Shapes, not a splat: a missing /community/*.png must never match (docs/COMMUNITY-LINKS.md).
    expect(COMMUNITY_RULES.some((r) => /\*/.test(r))).toBe(false);
    expect(COMMUNITY_RULES.every((r) => /^\/community\/\S*(\/|status) \//.test(r))).toBe(true);
    expect(redirectLines(["/", "/community/", "/manager/"])).toEqual([
      ...MOVED_RULES,
      ...COMMUNITY_RULES,
    ]);
    expect(redirectLines(["/", "/services/"])).toEqual(MOVED_RULES);
  });

  it("finalize-static writes it, keeps the shell noindex and out of the sitemap", () => {
    const src = readFileSync("scripts/finalize-static.mjs", "utf8");
    expect(src).toContain('join(OUT, "_redirects")');
    expect(src).toContain("redirectLines(pages)");
    expect(src).toContain("!isCommunityPage(p)");
  });
});
