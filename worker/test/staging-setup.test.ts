// @vitest-environment node
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, parse, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { STAGING } from "../../scripts/staging-config.mjs";
import {
  anonymousChecks,
  redact,
  secretsDirBase,
  validateStagingConfig,
  wranglerArgs,
} from "../../scripts/lib/staging.mjs";
import { generateStagingCredentials } from "../../scripts/staging-credentials.mjs";
import { hmacHex } from "../src/staging-auth";
import { stagingFetch } from "../src/staging-entry";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

const toml = readFileSync(STAGING.config, "utf8");

describe("staging Wrangler configuration", () => {
  it("matches the intended staging target with no placeholders", () => {
    expect(validateStagingConfig(toml)).toEqual([]);
  });
  it("keeps email disabled, push on for test devices, and no VAPID value in the file", () => {
    expect(toml).toMatch(/SUBMISSIONS_ENABLED = "(true|false)"/);
    expect(toml).toMatch(/PUSH_ENABLED = "true"/);
    expect(toml).toMatch(/EMAIL_BACKUP_ENABLED = "false"/);
    expect(toml).not.toMatch(/^\s*VAPID_(PUBLIC_KEY|SUBJECT)\s*=/m);
  });
  it.each([
    ['PUSH_ENABLED = "true"', 'PUSH_ENABLED = "yes"', /PUSH_ENABLED/],
    ["preview_urls = false", "preview_urls = true", /preview_urls/],
    ["run_worker_first = true", "run_worker_first = false", /run_worker_first/],
    ['ENVIRONMENT = "staging"', 'ENVIRONMENT = "production"', /ENVIRONMENT/],
    ['AUTH_MODE = "session"', 'AUTH_MODE = "access"', /AUTH_MODE/],
    [
      'ALLOWED_ORIGIN = "https://bobs-detail-staging.green',
      'ALLOWED_ORIGIN = "https://bobs-detail-prod.green',
      /ALLOWED_ORIGIN/,
    ],
    ["adcfb319-654d-4a2e-b07e-be7f33733918", "00000000-0000-0000-0000-000000000000", /database_id/],
    ["32e97f9f092fa64171a5e7d73aed392a", "ffffffffffffffffffffffffffffffff", /account_id/],
    ['"RATE_SALT", ', "", /RATE_SALT/],
    ['"TURNSTILE_SECRET"', '"X"', /TURNSTILE_SECRET/],
    [
      'name = "bobs-detail-staging"',
      'name = "bobs-detail-staging"\nroutes = ["x.example/*"]',
      /routes/,
    ],
    ['ENVIRONMENT = "staging"', 'ENVIRONMENT = "staging"\nX = "REPLACE_ME"', /REPLACE_/],
  ])("rejects drift: %s", (from, to, msg) => {
    expect(validateStagingConfig(toml.replace(from, to)).join()).toMatch(msg);
  });
  it("accepts SUBMISSIONS_ENABLED true or false (authorized staging window) but rejects anything else", () => {
    const set = (v: string) =>
      toml.replace(/SUBMISSIONS_ENABLED = "[^"]*"/, `SUBMISSIONS_ENABLED = "${v}"`);
    expect(validateStagingConfig(set("true"))).toEqual([]);
    expect(validateStagingConfig(set("false"))).toEqual([]);
    expect(validateStagingConfig(set("maybe")).join()).toMatch(/SUBMISSIONS_ENABLED must be/);
  });
  it("leaves the production Worker config closed and separate", () => {
    const prod = readFileSync("worker/wrangler.toml", "utf8");
    expect(prod).toMatch(/SUBMISSIONS_ENABLED = "false"/);
    expect(prod).not.toMatch(/AUTH_MODE\s*=\s*"session"/);
    expect(prod).not.toContain(STAGING.dbId);
    expect(prod).not.toContain("bobs-detail-staging");
  });
});

describe("setup script safety", () => {
  it("only ever targets the staging config", () => {
    expect(wranglerArgs(STAGING.config, "deploy")).toEqual(["deploy", "-c", STAGING.config]);
    expect(() => wranglerArgs("worker/wrangler.toml", "deploy")).toThrow(/Refusing/);
    expect(() => wranglerArgs(STAGING.config, "deploy", "-e", "production")).toThrow(/Refusing/);
    expect(() => wranglerArgs(STAGING.config, "deploy", "worker/wrangler.toml")).toThrow(
      /Refusing/,
    );
  });
  it("rejects unknown options and the --prepare mode makes no remote call", () => {
    const run = (a: string[]) => {
      try {
        execFileSync(process.execPath, ["scripts/setup-staging.mjs", ...a], { stdio: "pipe" });
        return 0;
      } catch (e) {
        return (e as { status: number }).status;
      }
    };
    expect(run(["--production"])).toBe(1);
    expect(run(["--help"])).toBe(0);
    const src = readFileSync("scripts/setup-staging.mjs", "utf8");
    const afterPrepare = src.slice(src.indexOf("if (PREPARE) {"));
    expect(src.indexOf('"login"')).toBeGreaterThan(src.indexOf("if (PREPARE) {")); // login/remote only after the prepare exit
    expect(afterPrepare).toContain("process.exit(0)");
    expect(src).not.toMatch(/wrangler\.toml["'`]/); // never names the production config
  });
  it("keeps the temporary secrets directory outside the repository and never on a command line", () => {
    expect(() => secretsDirBase(resolve("."))).not.toThrow();
    // A "repository" rooted at the filesystem root contains the temp dir, whatever depth this checkout is at
    // (the old `resolve(".", "..", "..", "..")` only worked for a checkout exactly three levels deep).
    expect(() => secretsDirBase(parse(tmpdir()).root)).toThrow();
    expect(() => secretsDirBase(dirname(tmpdir()))).toThrow(); // a repo that is a parent of the temp dir
    const src = readFileSync("scripts/setup-staging.mjs", "utf8");
    expect(src).toContain("--secrets-file");
    expect(src).toMatch(/finally \{[\s\S]*rmSync\(secretsDir/);
    expect(src).not.toMatch(/--secrets?\s+\$\{/);
  });
  it("git ignores secret files and build output carries no secret material", () => {
    for (const f of [
      "secrets.json",
      "a.secrets.json",
      ".dev.vars",
      ".dev.vars.staging",
      ".staging-secrets",
      "access-keys-1.txt",
    ])
      expect(() => execFileSync("git", ["check-ignore", "-q", f])).not.toThrow();
    const out = ".output/public";
    if (!existsSync(out)) return;
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((n) =>
        statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)],
      );
    for (const f of walk(out)) {
      expect(f).not.toMatch(/secrets?\.json|\.env|\.dev\.vars|keys/i);
      if (/\.(html|js|css|json|txt|webmanifest)$/.test(f)) {
        const t = readFileSync(f, "utf8");
        for (const s of [
          "SESSION_SECRET",
          "OWNER_KEY_HASH",
          "REVIEWER_KEY_HASH",
          "TURNSTILE_SECRET",
          "RATE_SALT",
        ])
          expect(t, f).not.toContain(s);
      }
    }
  });
  it("redacts secret values from any output", () => {
    expect(redact("uploaded abcdef123456XYZ ok", ["abcdef123456XYZ"])).toBe(
      "uploaded [redacted] ok",
    );
  });
  it("generates independent random credentials locally; stored values are hashes of the keys", async () => {
    const a = await generateStagingCredentials();
    const b = await generateStagingCredentials();
    expect(a.ownerKey).not.toBe(a.reviewerKey);
    expect(a.ownerKey).not.toBe(b.ownerKey);
    expect(a.ownerKey.length).toBeGreaterThanOrEqual(43);
    expect(a.secrets.OWNER_KEY_HASH).toBe(await hmacHex(a.secrets.SESSION_SECRET, a.ownerKey));
    expect(JSON.stringify(a.secrets)).not.toContain(a.ownerKey);
    expect(JSON.stringify(a.secrets)).not.toContain(a.reviewerKey);
  });
});

describe("post-deployment anonymous check", () => {
  async function worker(over: Partial<Env> = {}) {
    const env: Env = {
      DB: makeDb(),
      ENVIRONMENT: "staging",
      AUTH_MODE: "session",
      ALLOWED_ORIGIN: STAGING.origin,
      SUBMISSIONS_ENABLED: "false",
      RATE_SALT: "s",
      SESSION_SECRET: "s".repeat(40),
      OWNER_KEY_HASH: await hmacHex("s".repeat(40), "o"),
      REVIEWER_KEY_HASH: await hmacHex("s".repeat(40), "r"),
      ASSETS: { fetch: async () => new Response("<html>Starting at $75 Request a quote</html>") },
      ...over,
    };
    return (p: string, init: RequestInit = {}) =>
      stagingFetch(new Request(STAGING.origin + p, { redirect: "manual", ...init }), env);
  }
  it("passes against the real staging Worker", async () => {
    expect(await anonymousChecks(await worker())).toEqual([]);
  });
  it("detects an exposed site and a missing-secret misconfiguration", async () => {
    const leaky = async (p: string) =>
      new Response(p === "/staging/login" ? "Access key" : "<html>public</html>", { status: 200 });
    expect((await anonymousChecks(leaky)).length).toBeGreaterThan(5);
    const unconfigured = await anonymousChecks(await worker({ SESSION_SECRET: "" }));
    expect(unconfigured.length).toBeGreaterThan(0); // fail-closed 503s are flagged, never mistaken for a healthy deploy
  });
});
