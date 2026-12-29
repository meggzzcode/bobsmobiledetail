// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Pre-deployment safeguards (docs/AUDIT-BACKEND.md, docs/HOSTED-ACCEPTANCE.md): the schema gate and its
 * `--require` rehearsal, every npm/CI deployment path, and the migration chain on existing data.
 * All data is fictional; nothing here touches a network other than a loopback stand-in.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseArgs, runGate } from "../../scripts/check-schema-gate.mjs";
import { WRANGLER } from "../../scripts/staging-config.mjs";
import { REQUIRED_SCHEMA } from "../src/schema";
import { makeDb } from "./d1-shim";

const SRC = "export const REQUIRED_SCHEMA = 8;";
const DBID = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d";
const TOML = `name = "w-staging"\naccount_id = "acct"\n[[d1_databases]]\ndatabase_name = "db-staging"\ndatabase_id = "${DBID}"`;
const read = (p: string) => (p.endsWith("schema.ts") ? SRC : TOML);

function gate(
  dbVersion: number | "error",
  o: { env?: Record<string, string>; strict?: boolean; require?: string } = {},
) {
  const calls: { url: string; body: any; method: string }[] = [];
  const fetcher = (async (url: string, init: any) => {
    calls.push({ url: String(url), body: JSON.parse(init.body), method: init.method });
    if (dbVersion === "error") return new Response("{}", { status: 403 });
    return new Response(
      JSON.stringify({
        success: true,
        errors: [],
        result: [{ success: true, results: [{ version: dbVersion }] }],
      }),
    );
  }) as unknown as typeof fetch;
  const logs: string[] = [];
  return {
    calls,
    logs,
    run: () =>
      runGate({
        env: { CLOUDFLARE_API_TOKEN: "tok-secret", ...(o.env ?? {}) },
        fetcher,
        read,
        log: (m) => logs.push(m),
        ...(o.strict ? { strict: true } : {}),
        ...(o.require !== undefined ? { require: o.require } : {}),
      }),
  };
}

describe("schema gate: REHEARSAL (--require <n>) is read-only and cannot weaken a real build", () => {
  it("blocks when the database is behind the rehearsal number, passes when at or above it", async () => {
    expect((await gate(8).run()).code).toBe(0); // real run, database at 8
    const high = gate(8, { require: "99" });
    const r = await high.run();
    expect(r.code).toBe(1); // "the gate would block a Worker that needs schema 99"
    expect(r.message).toContain("REHEARSAL");
    expect(high.logs.join(" ")).toMatch(/does NOT authorise a deployment/);
    const low = await gate(8, { require: "1" }).run();
    expect(low.code).toBe(0);
    expect(low.message).toContain("REHEARSAL");
    expect(low.message).toContain("real Worker needs 8");
  });

  it("reads exactly one SELECT, never writes, never prints the token", async () => {
    const g = gate(5, { require: "6" });
    const r = await g.run();
    expect(r.code).toBe(1);
    expect(g.calls).toHaveLength(1);
    expect(g.calls[0]!.body.sql).toBe("SELECT version FROM schema_meta WHERE id = 1");
    expect(g.calls[0]!.method).toBe("POST");
    expect(Object.keys(g.calls[0]!.body)).toEqual(["sql"]);
    expect(JSON.stringify([r, g.logs])).not.toContain("tok-secret");
  });

  it("rejects a malformed override (exit 2) instead of ignoring it", async () => {
    for (const bad of ["", "abc", "-1", "1.5", "99999", "7; DROP TABLE x"])
      expect((await gate(8, { require: bad }).run()).code, bad).toBe(2);
  });

  it("GATE_REQUIRED works as the same override, and a real run (no override) still needs REQUIRED_SCHEMA", async () => {
    expect((await gate(6, { env: { GATE_REQUIRED: "6" } }).run()).code).toBe(0);
    const real = await gate(6).run();
    expect(real.code).toBe(1);
    expect(real.message).not.toContain("REHEARSAL");
  });

  it("FAILS CLOSED by default: missing credentials never skip the gate (strict is the default, no flag needed)", async () => {
    const noCreds = (env: Record<string, string>, extra: Record<string, unknown> = {}) =>
      runGate({
        env,
        fetcher: (async () => new Response("{}")) as any,
        read,
        log: () => {},
        ...extra,
      });
    expect((await noCreds({})).code).toBe(2);
    expect((await noCreds({}, { strict: true })).code).toBe(2);
    expect((await noCreds({ GATE_STRICT: "true" })).code).toBe(2);
    const r = await noCreds({});
    expect(r.message).toMatch(/NOT RUN: missing GATE_D1_TOKEN/);
    expect(r.message).toMatch(/Failing closed/);
  });

  it("the ONLY opt-out is explicit and loud, local-only, and refused in CI and Workers Builds", async () => {
    const logs: string[] = [];
    const local = await runGate({
      env: {},
      read,
      log: (m) => logs.push(m),
      allowUnverified: true,
    });
    expect(local.code).toBe(0);
    expect(local.message).toMatch(/UNVERIFIED/);
    expect(logs.join("\n")).toMatch(/NEVER deploy this build/);
    expect((await runGate({ env: { GATE_ALLOW_UNVERIFIED: "true" }, read })).code).toBe(0);
    for (const ci of [{ WORKERS_CI: "1" }, { CI: "true" }, { CI: "1" }]) {
      const r = await runGate({ env: { GATE_ALLOW_UNVERIFIED: "true", ...ci }, read });
      expect(r.code, JSON.stringify(ci)).toBe(2);
      expect(r.message).toMatch(/refused in CI and Workers Builds/);
      expect((await runGate({ env: ci, read, allowUnverified: true })).code).toBe(2);
    }
    // the opt-out never hides a database that IS reachable and behind
    const behind = gate(3, { env: { GATE_ALLOW_UNVERIFIED: "true" } });
    expect((await behind.run()).code).toBe(1);
  });

  it("the token may come from GATE_D1_TOKEN (Workers Builds) or CLOUDFLARE_API_TOKEN (local shell); the first wins", async () => {
    const seen: string[] = [];
    const spy = (async (_u: string, init: any) => {
      seen.push(init.headers.authorization);
      return new Response(
        JSON.stringify({ success: true, result: [{ success: true, results: [{ version: 8 }] }] }),
      );
    }) as unknown as typeof fetch;
    for (const env of [
      { GATE_D1_TOKEN: "a" },
      { CLOUDFLARE_API_TOKEN: "b" },
      { GATE_D1_TOKEN: "a", CLOUDFLARE_API_TOKEN: "b" },
    ])
      expect((await runGate({ env, read, fetcher: spy })).code).toBe(0);
    expect(seen).toEqual(["Bearer a", "Bearer b", "Bearer a"]);
  });

  it("GATE_SOFT_FAIL (the old bypass) is gone: its presence fails the gate so a stale variable is noticed", async () => {
    const r = await gate(8, { env: { GATE_SOFT_FAIL: "true" } }).run();
    expect(r.code).toBe(2);
    expect(r.message).toMatch(/no longer supported/);
    expect((await gate("error", { env: { GATE_SOFT_FAIL: "true" } }).run()).code).toBe(2);
  });

  it("fails closed when the TARGET cannot be identified or is not the one the Worker deploys to", async () => {
    const run = (toml: string, env: Record<string, string> = {}) =>
      runGate({
        env: { CLOUDFLARE_API_TOKEN: "t", ...env },
        read: (p) => (p.endsWith("schema.ts") ? SRC : toml),
        fetcher: (async () => {
          throw new Error("must not be called");
        }) as any,
      });
    // placeholder / missing / malformed database id
    for (const toml of [
      'account_id = "acct"\ndatabase_id = "REPLACE_WITH_D1_ID"',
      'account_id = "acct"',
      'account_id = "acct"\ndatabase_id = "db-1"',
    ])
      expect((await run(toml)).code, toml).toBe(2);
    // an environment that names another database or account than the Wrangler file
    expect((await run(TOML, { D1_DATABASE_ID: "11111111-1111-4111-8111-111111111111" })).code).toBe(
      2,
    );
    expect((await run(TOML, { CLOUDFLARE_ACCOUNT_ID: "someone-else" })).code).toBe(2);
    // no account anywhere
    expect((await run(`database_id = "${DBID}"`)).message).toMatch(/missing CLOUDFLARE_ACCOUNT_ID/);
  });

  it("establishes the version strictly: a malformed or missing value never passes", async () => {
    const reply = (results: unknown[]) =>
      (async () =>
        new Response(
          JSON.stringify({ success: true, result: [{ success: true, results }] }),
        )) as unknown as typeof fetch;
    const run = (results: unknown[]) =>
      runGate({ env: { CLOUDFLARE_API_TOKEN: "t" }, read, fetcher: reply(results) });
    expect((await run([{ version: "banana" }])).code).toBe(2);
    expect((await run([{ version: 8.5 }])).code).toBe(2);
    expect((await run([{ version: null }])).code).toBe(2);
    expect((await run([])).code).toBe(1); // no row: behind
    expect((await run([{ version: "8" }])).code).toBe(0);
    const noResult = (async () =>
      new Response(JSON.stringify({ success: true, result: [] }))) as unknown as typeof fetch;
    expect(
      (await runGate({ env: { CLOUDFLARE_API_TOKEN: "t" }, read, fetcher: noResult })).code,
    ).toBe(2);
  });

  it("names the target it checked (Worker, database, abbreviated ids) and never prints the token", async () => {
    const g = gate(8);
    await g.run();
    const out = g.logs.join("\n");
    expect(out).toMatch(/Worker "w-staging", database "db-staging" \(0b1c2d3e…\), account acct/);
    expect(out).not.toContain("tok-secret");
  });

  it("an unreachable or unauthorised database fails closed (the previous Worker stays live)", async () => {
    expect((await gate("error").run()).code).toBe(2);
  });

  it("parses the CLI arguments strictly", () => {
    expect(parseArgs([])).toEqual({
      strict: false,
      require: undefined,
      allowUnverified: false,
      config: "staging",
      error: null,
    });
    expect(parseArgs(["--strict", "--require", "6"])).toMatchObject({ strict: true, require: "6" });
    expect(parseArgs(["--allow-unverified", "--config=production"])).toMatchObject({
      allowUnverified: true,
      config: "production",
    });
    expect(parseArgs(["--require=9"]).require).toBe("9");
    expect(parseArgs(["--force"]).error).toMatch(/Unknown argument/);
  });

  async function cli(args: string[], env: Record<string, string>, version: number) {
    const server = createServer((_q, res) => {
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          success: true,
          errors: [],
          result: [{ success: true, results: [{ version }] }],
        }),
      );
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as AddressInfo).port;
    try {
      return await new Promise<{ code: number | null; out: string }>((resolve) => {
        const p = spawn(process.execPath, ["scripts/check-schema-gate.mjs", ...args], {
          env: {
            PATH: process.env["PATH"] ?? "",
            CLOUDFLARE_API_TOKEN: "test-token",
            GATE_API_BASE: `http://127.0.0.1:${port}`,
            ...env,
          },
        });
        let out = "";
        p.stdout.on("data", (d) => (out += d));
        p.stderr.on("data", (d) => (out += d));
        p.on("close", (code) => resolve({ code, out }));
      });
    } finally {
      server.close();
    }
  }

  it("CLI: `--require` rehearses against the (stand-in) database; unknown flags exit 2", async () => {
    expect((await cli(["--require", String(REQUIRED_SCHEMA + 5)], {}, REQUIRED_SCHEMA)).code).toBe(
      1,
    );
    expect((await cli(["--require", "1"], {}, REQUIRED_SCHEMA)).code).toBe(0);
    const bad = await cli(["--bogus"], {}, REQUIRED_SCHEMA);
    expect(bad.code).toBe(2);
    expect(bad.out).not.toContain("test-token");
  });

  it("a real build (build:staging) refuses to run while GATE_REQUIRED is set", async () => {
    const code = await new Promise<number | null>((resolve) => {
      const p = spawn(process.execPath, ["scripts/build-staging.mjs"], {
        env: { PATH: process.env["PATH"] ?? "", GATE_REQUIRED: "1" },
      });
      p.on("close", resolve);
    });
    expect(code).toBe(2);
  });
});

describe("every deployment path runs the schema gate, or is documented as one that cannot deploy a Worker", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8")).scripts as Record<string, string>;
  const workflows = readdirSync(".github/workflows").map((f) =>
    readFileSync(`.github/workflows/${f}`, "utf8"),
  );

  it("`npm run deploy:staging` gates strictly first, builds (gate again) and only then deploys with the pinned wrangler", () => {
    expect(pkg["predeploy:staging"]).toBe("node scripts/check-schema-gate.mjs --strict");
    const d = pkg["deploy:staging"]!;
    expect(d.indexOf("scripts/build-staging.mjs")).toBeGreaterThanOrEqual(0);
    expect(d.indexOf("scripts/build-staging.mjs")).toBeLessThan(d.indexOf("wrangler"));
    expect(d).toContain(`npx ${WRANGLER} deploy -c worker/wrangler.staging.toml`);
    expect(d).not.toMatch(/--secrets-file|--no-gate|GATE_SOFT_FAIL|ALLOW_UNVERIFIED/);
    // Workers Builds' DEPLOY command: the gate again immediately before activation (build-command drift cannot skip it)
    expect(pkg["deploy:gated"]).toBe(
      `node scripts/check-schema-gate.mjs && npx ${WRANGLER} deploy -c worker/wrangler.staging.toml`,
    );
    expect(pkg["deploy:production"]).toBe(
      `node scripts/check-schema-gate.mjs --config production && npx ${WRANGLER} deploy -c worker/wrangler.toml`,
    );
    for (const k of Object.keys(pkg))
      expect(pkg[k], k).not.toMatch(/GATE_ALLOW_UNVERIFIED|--allow-unverified/);
  });

  it("the Workers Builds build command (build:staging) starts with the gate; no workflow deploys a Worker", () => {
    expect(pkg["build:staging"]).toBe("node scripts/build-staging.mjs");
    expect(readFileSync("scripts/build-staging.mjs", "utf8")).toMatch(/check-schema-gate\.mjs/);
    for (const w of workflows) expect(w).not.toMatch(/wrangler|workers\/scripts|d1 /i);
  });

  it("the static-site scripts never deploy anything (Pages is deployed by Cloudflare's Git integration)", () => {
    for (const k of ["build", "build:static", "build:dev", "preview"])
      expect(pkg[k], k).not.toMatch(/wrangler|deploy/);
  });

  it("the only other script that runs `wrangler deploy` is the operator setup, which applies migrations BEFORE it", () => {
    const setup = readFileSync("scripts/setup-staging.mjs", "utf8");
    const apply = setup.indexOf('"d1", "migrations", "apply"');
    const deploy = setup.indexOf('const deployArgs = ["deploy"');
    expect(apply).toBeGreaterThan(-1);
    expect(deploy).toBeGreaterThan(apply);
  });
});

/* ================================================================================ migration chain */

describe("migrations 0001-0010: order, gaps, rollbacks, the version number and existing data", () => {
  const files = readdirSync("worker/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const num = (f: string) => Number(f.slice(0, 4));

  it("are numbered 0001..N without gaps or duplicates, each with a rollback, and REQUIRED_SCHEMA = N", () => {
    expect(files.map(num)).toEqual(files.map((_, i) => i + 1));
    expect(new Set(files.map((f) => f.slice(0, 4))).size).toBe(files.length);
    expect(REQUIRED_SCHEMA).toBe(files.length);
    const down = readdirSync("worker/migrations/rollback").sort();
    expect(down).toEqual(files.map((f) => `${f.slice(0, 4)}_down.sql`));
    expect(readFileSync("worker/src/schema.ts", "utf8")).toMatch(
      new RegExp(`REQUIRED_SCHEMA = ${files.length};`),
    );
  });

  it("every migration from 0005 on records its own number in schema_meta", () => {
    expect(readFileSync("worker/migrations/0005_settings_schema.sql", "utf8")).toMatch(
      /INSERT INTO schema_meta \(id, version\) VALUES \(1, 5\)/,
    );
    for (const f of files.filter((x) => num(x) >= 6))
      expect(readFileSync(`worker/migrations/${f}`, "utf8"), f).toContain(
        `UPDATE schema_meta SET version = ${num(f)} WHERE id = 1;`,
      );
    for (const f of files.filter((x) => num(x) >= 6))
      expect(
        readFileSync(`worker/migrations/rollback/${f.slice(0, 4)}_down.sql`, "utf8"),
        f,
      ).toContain(`UPDATE schema_meta SET version = ${num(f) - 1} WHERE id = 1;`);
  });

  const SEED = (n: string) =>
    `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, owner_note, created_at, updated_at)
     VALUES ('Q-SEED000${n}','sub-${n}','quote','contacted','Jordan Rivers ${n}','(770) 555-014${n}','Jordan${n}@Example.com','Dallas, GA','{"concern":"pet-hair"}','keep this note','2026-01-0${n}T00:00:00Z','2026-01-0${n}T00:00:00Z');
     INSERT INTO notification_log (inquiry_id, channel, outcome, detail, at) VALUES ('Q-SEED000${n}','push','sent','201','2026-01-0${n}T00:00:00Z');
     INSERT INTO push_subscriptions (endpoint, p256dh, auth, owner_email, created_at) VALUES ('https://push.example/${n}','p','a','o@example.com','2026-01-0${n}T00:00:00Z');`;

  for (let from = 1; from < REQUIRED_SCHEMA; from++) {
    it(`a database at schema ${from} with data keeps every row through ${from + 1}..${REQUIRED_SCHEMA}`, () => {
      const db = makeDb(String(from).padStart(4, "0"));
      db.raw.exec(SEED(String(from)));
      for (const f of files.filter((x) => num(x) > from))
        db.raw.exec(readFileSync(`worker/migrations/${f}`, "utf8"));
      const n = String(from);
      const r = db.raw.prepare("SELECT * FROM inquiries WHERE id = ?").get(`Q-SEED000${n}`) as any;
      expect(r).toMatchObject({
        name: `Jordan Rivers ${n}`,
        phone: `(770) 555-014${n}`,
        email: `Jordan${n}@Example.com`,
        owner_note: "keep this note",
        status: "contacted",
        details: '{"concern":"pet-hair"}',
      });
      // 0003 backfills rows that existed before it; a row written later is normalized by the application
      expect(r.phone_norm).toBe(from < 3 ? `770555014${n}` : "");
      expect(r.email_norm).toBe(from < 3 ? `jordan${n}@example.com` : "");
      expect(r.origin).toBe("website");
      expect(r.pricing_snapshot).toBeNull(); // no invented snapshot for an old request
      expect((db.raw.prepare("SELECT COUNT(*) n FROM notification_log").get() as any).n).toBe(1);
      expect((db.raw.prepare("SELECT COUNT(*) n FROM push_subscriptions").get() as any).n).toBe(1);
      if (from >= 1)
        expect(
          (db.raw.prepare("SELECT version FROM schema_meta WHERE id = 1").get() as any).version,
        ).toBe(REQUIRED_SCHEMA);
    });
  }

  it("a migration is applied once (the runner records it): re-running one fails loudly and changes nothing", () => {
    const db = makeDb();
    db.raw.exec(SEED("3"));
    for (const f of ["0003_customer_history.sql", "0007_quote_pricing.sql"])
      expect(() => db.raw.exec(readFileSync(`worker/migrations/${f}`, "utf8")), f).toThrow(
        /duplicate column|already exists/i,
      );
    expect((db.raw.prepare("SELECT COUNT(*) n FROM inquiries").get() as any).n).toBe(1);
    expect((db.raw.prepare("SELECT version FROM schema_meta").get() as any).version).toBe(
      REQUIRED_SCHEMA,
    );
  });

  it("rolling back 0008, 0007 then 0006 then re-applying all three restores version 8 with the inquiry intact", () => {
    const db = makeDb();
    db.raw.exec(SEED("4"));
    for (const n of ["0008", "0007", "0006"])
      db.raw.exec(readFileSync(`worker/migrations/rollback/${n}_down.sql`, "utf8"));
    expect((db.raw.prepare("SELECT version FROM schema_meta").get() as any).version).toBe(5);
    for (const f of ["0006_scheduling.sql", "0007_quote_pricing.sql", "0008_opportunities.sql"])
      db.raw.exec(readFileSync(`worker/migrations/${f}`, "utf8"));
    expect((db.raw.prepare("SELECT version FROM schema_meta").get() as any).version).toBe(8);
    expect((db.raw.prepare("SELECT name FROM inquiries").get() as any).name).toBe(
      "Jordan Rivers 4",
    );
  });
});
