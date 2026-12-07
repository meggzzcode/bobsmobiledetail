#!/usr/bin/env node
/**
 * PRE-DEPLOYMENT SCHEMA GATE (mandatory release blocker). FAILS CLOSED.
 *
 * The Worker built from this commit needs REQUIRED_SCHEMA (worker/src/schema.ts). This script reads the REAL
 * database's `schema_meta.version` through the Cloudflare D1 REST API (one read-only SELECT, plain `fetch`) and
 * exits non-zero unless it is >= REQUIRED_SCHEMA. Run as the first build step AND again immediately before
 * `wrangler deploy` (npm run deploy:gated), a failure stops the release, so the previously deployed Worker stays
 * live instead of a new Worker being activated against a database it cannot use.
 *
 * It fails (never skips, never warns-and-continues) when ANY of these holds:
 *   - credentials are missing (CLOUDFLARE_API_TOKEN, account id),
 *   - the target cannot be identified (database id is not a real D1 id, e.g. a REPLACE_ placeholder),
 *   - the environment names a different account or database than the Wrangler file the Worker deploys with,
 *   - the database cannot be reached / the API refuses (401/403/5xx/network),
 *   - the schema version cannot be established,
 *   - the schema is older than the Worker needs.
 *
 * Environment:
 *   GATE_D1_TOKEN           token with D1 read access (never printed). In Workers Builds set THIS name: a build
 *                           variable called CLOUDFLARE_API_TOKEN would replace the credential `wrangler deploy` uses.
 *   CLOUDFLARE_API_TOKEN    fallback for local shells (used only when GATE_D1_TOKEN is unset)
 *   CLOUDFLARE_ACCOUNT_ID   account id; must equal `account_id` of the Wrangler file when that file has one
 *   D1_DATABASE_ID          optional; must equal the Wrangler file's database_id (a mismatch fails the gate)
 *   GATE_ALLOW_UNVERIFIED=true  the ONE explicit, loud opt-out, for LOCAL builds and the first-run rehearsal only.
 *                           It is REFUSED (exit 2) whenever CI / WORKERS_CI is set, so Workers Builds, GitHub
 *                           Actions and every other automated build can never use it. Same as --allow-unverified.
 *   GATE_STRICT=true        accepted and ignored: strict is the default. GATE_SOFT_FAIL is no longer supported
 *                           and makes the gate fail so a stale setting is noticed.
 *
 * Flags (CLI):
 *   --config staging|production   which Wrangler file defines the target (default staging). The production file
 *                           holds REPLACE_ placeholders until the client sets up their account, so the gate
 *                           fails ("target cannot be identified") until that has really been done.
 *   --strict                accepted for compatibility (the default).
 *   --allow-unverified      see GATE_ALLOW_UNVERIFIED.
 *   --require <n>   REHEARSAL: compare the database against <n> instead of REQUIRED_SCHEMA. Still strictly
 *                   read-only (the same single SELECT), so it can be run against the REAL database to prove, safely,
 *                   that the gate passes (n <= database version) or blocks (n > database version), without
 *                   deploying or changing anything. Also read from GATE_REQUIRED, but `npm run build:staging`
 *                   REFUSES to run while GATE_REQUIRED is set, so a leftover variable can never weaken a real build.
 *                   A rehearsal result is labelled "REHEARSAL" and never authorises a deployment.
 * Exit codes: 0 ok (or explicitly allowed-unverified locally), 1 database behind, 2 could not verify / refused.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const SCHEMA_SRC = "worker/src/schema.ts";
export const WRANGLER_TOML = "worker/wrangler.staging.toml";
export const WRANGLER_TOMLS = {
  staging: WRANGLER_TOML,
  production: "worker/wrangler.toml",
};
const D1_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const parseRequiredSchema = (src) => {
  const m = /export const REQUIRED_SCHEMA\s*=\s*(\d+)/.exec(src);
  return m ? Number(m[1]) : null;
};

/** name, database_name, database_id (and account_id) from the wrangler file; comments are ignored. */
export const parseToml = (toml) => {
  const uncommented = toml
    .split("\n")
    .map((l) => l.replace(/\s+#.*$/, "").replace(/^\s*#.*$/, ""))
    .join("\n");
  const get = (k) => new RegExp(`^\\s*${k}\\s*=\\s*"([^"]+)"`, "m").exec(uncommented)?.[1] ?? null;
  return {
    name: get("name"),
    databaseName: get("database_name"),
    databaseId: get("database_id"),
    accountId: get("account_id"),
  };
};

const short = (s) => (s ? `${String(s).slice(0, 8)}…` : "?");
const inCi = (env) => Boolean(env.WORKERS_CI || (env.CI && env.CI !== "false" && env.CI !== "0"));

/**
 * @param {{ env: Record<string,string|undefined>, fetcher?: typeof fetch,
 *           read?: (p: string) => string, log?: (m: string) => void,
 *           strict?: boolean, require?: string, allowUnverified?: boolean, config?: "staging"|"production" }} o
 * @returns {Promise<{ code: 0|1|2, message: string }>}
 */
export async function runGate({
  env,
  fetcher = fetch,
  read = (p) => readFileSync(p, "utf8"),
  log = () => {},
  require: requireFlag = undefined,
  allowUnverified: allowFlag = false,
  config = "staging",
}) {
  const real = parseRequiredSchema(read(SCHEMA_SRC));
  if (real === null)
    return { code: 2, message: `Could not read REQUIRED_SCHEMA from ${SCHEMA_SRC}.` };
  if (env.GATE_SOFT_FAIL !== undefined)
    return {
      code: 2,
      message:
        "GATE_SOFT_FAIL is no longer supported (it let an unverifiable database through). Remove it from the build variables.",
    };
  const tomlPath = WRANGLER_TOMLS[config];
  if (!tomlPath) return { code: 2, message: `Unknown --config "${String(config).slice(0, 20)}".` };
  const override = requireFlag ?? (env.GATE_REQUIRED ? env.GATE_REQUIRED : undefined);
  let required = real;
  let rehearsal = false;
  if (override !== undefined) {
    if (!/^\d{1,4}$/.test(String(override)))
      return {
        code: 2,
        message: `--require / GATE_REQUIRED must be a whole number, got "${String(override).slice(0, 20)}".`,
      };
    required = Number(override);
    rehearsal = true;
    log(
      `REHEARSAL: comparing the database with schema ${required} instead of REQUIRED_SCHEMA ${real}. Read-only. This result does NOT authorise a deployment.`,
    );
  }
  const tag = rehearsal ? "REHEARSAL " : "";
  const wantSkip = allowFlag || env.GATE_ALLOW_UNVERIFIED === "true";
  if (wantSkip && inCi(env))
    return {
      code: 2,
      message:
        "The schema-gate opt-out (GATE_ALLOW_UNVERIFIED / --allow-unverified) is refused in CI and Workers Builds. Remove it from the build variables; a release build must verify the database.",
    };
  const toml = parseToml(read(tomlPath));
  const token = env.GATE_D1_TOKEN || env.CLOUDFLARE_API_TOKEN;
  const account = toml.accountId || env.CLOUDFLARE_ACCOUNT_ID;
  const db = toml.databaseId;

  const cannot = (why, hint) => {
    const msg =
      `SCHEMA GATE NOT RUN: ${why}. The database version was NOT checked, so this release could activate a Worker ` +
      `that needs schema ${required} against an older database.`;
    if (wantSkip) {
      log("!".repeat(78));
      log(`WARNING: ${msg}`);
      log(
        "UNVERIFIED BUILD: allowed only because GATE_ALLOW_UNVERIFIED / --allow-unverified was set locally. NEVER deploy this build.",
      );
      log("!".repeat(78));
      return { code: 0, message: `skipped, UNVERIFIED (${why})` };
    }
    return {
      code: 2,
      message: `${msg} Failing closed.${hint ? ` ${hint}` : ""}`,
    };
  };

  // 1. the target must be identified, and be the one the Worker deploys with
  if (!db || !D1_ID.test(db))
    return cannot(
      `the target database cannot be identified (database_id in ${tomlPath} is ${db ? `"${String(db).slice(0, 24)}", not a D1 id` : "missing"})`,
    );
  if (env.D1_DATABASE_ID && env.D1_DATABASE_ID !== db)
    return {
      code: 2,
      message: `D1_DATABASE_ID in the environment does not match database_id in ${tomlPath}. The gate must check the database the Worker will use. Failing closed.`,
    };
  if (toml.accountId && env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_ACCOUNT_ID !== toml.accountId)
    return {
      code: 2,
      message: `CLOUDFLARE_ACCOUNT_ID does not match account_id in ${tomlPath}. The gate must check the account the Worker deploys to. Failing closed.`,
    };
  // 2. credentials
  const missing = [
    !token && "GATE_D1_TOKEN (or CLOUDFLARE_API_TOKEN)",
    !account && "CLOUDFLARE_ACCOUNT_ID",
  ].filter(Boolean);
  if (missing.length)
    return cannot(
      `missing ${missing.join(", ")}`,
      "Supply a D1-read token as GATE_D1_TOKEN (docs/HOSTED-ACCEPTANCE.md); local-only builds may use GATE_ALLOW_UNVERIFIED=true.",
    );
  log(
    `target: Worker "${toml.name ?? "?"}", database "${toml.databaseName ?? "?"}" (${short(db)}), account ${short(account)}, config ${tomlPath}`,
  );

  // 3. read the version; anything we cannot establish fails closed
  const unverifiable = (why) => ({
    code: 2,
    message: `Schema gate could not verify the database (${why}). Failing closed so the previous Worker stays live.`,
  });
  let version;
  try {
    const res = await fetcher(
      `${/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(env.GATE_API_BASE ?? "") ? env.GATE_API_BASE : "https://api.cloudflare.com"}/client/v4/accounts/${encodeURIComponent(account)}/d1/database/${encodeURIComponent(db)}/query`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ sql: "SELECT version FROM schema_meta WHERE id = 1" }),
      },
    );
    /** @type {any} */
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.success) {
      const errs = Array.isArray(body?.errors)
        ? body.errors.map((e) => String(e?.message ?? "")).join("; ")
        : "";
      // A database without schema_meta is older than migration 0005: that IS "behind", not "unknown".
      if (/no such table/i.test(errs)) version = 0;
      else return unverifiable(`HTTP ${res.status}${errs ? `: ${errs.slice(0, 160)}` : ""}`);
    } else {
      const r = body.result?.[0];
      if (!r || r.success === false) return unverifiable("query failed");
      const row = r.results?.[0];
      if (row === undefined)
        version = 0; // schema_meta exists but holds no row: older than any usable schema
      else {
        const n = row.version === null || row.version === "" ? NaN : Number(row.version);
        if (!Number.isInteger(n) || n < 0) return unverifiable("the version value is not a number");
        version = n;
      }
    }
  } catch (e) {
    return unverifiable(`network error: ${String(e?.name ?? "Error")}`);
  }
  if (version < required)
    return {
      code: 1,
      message:
        `${tag}SCHEMA GATE FAILED: the database is at schema ${version} but this Worker needs ${required}. ` +
        `Apply the pending migrations first (docs/MIGRATION-HANDOFF.md), then rebuild. The previous Worker stays live.`,
    };
  return {
    code: 0,
    message: `${tag}schema gate ok: database at ${version}, ${rehearsal ? `rehearsal requires ${required} (real Worker needs ${real})` : `Worker needs ${required}`}.`,
  };
}

/** CLI arguments. Anything unknown is an error (exit 2), never ignored. */
export function parseArgs(argv) {
  const out = {
    strict: false,
    require: undefined,
    allowUnverified: false,
    config: "staging",
    error: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--strict") out.strict = true;
    else if (a === "--allow-unverified") out.allowUnverified = true;
    else if (a === "--require") out.require = argv[++i] ?? "";
    else if (a.startsWith("--require=")) out.require = a.slice("--require=".length);
    else if (a === "--config") out.config = argv[++i] ?? "";
    else if (a.startsWith("--config=")) out.config = a.slice("--config=".length);
    else
      out.error = `Unknown argument "${String(a).slice(0, 30)}". Use --require <n>, --config staging|production, --allow-unverified.`;
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseArgs(process.argv.slice(2));
  if (args.error) {
    console.error(`[schema-gate] ${args.error}`);
    process.exit(2);
  }
  const { code, message } = await runGate({
    env: process.env,
    strict: args.strict,
    require: args.require,
    allowUnverified: args.allowUnverified,
    config: args.config,
    log: (m) => console.warn(`[schema-gate] ${m}`),
  });
  (code === 0 ? console.log : console.error)(`[schema-gate] ${message}`);
  process.exit(code);
}
