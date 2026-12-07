#!/usr/bin/env node
/**
 * PRE-DEPLOYMENT SCHEMA GATE. First step of the Workers Builds build command, e.g.
 *   bun install --frozen-lockfile && node scripts/check-schema-gate.mjs && bun run build:staging
 *
 * The Worker built from this commit needs REQUIRED_SCHEMA (worker/src/schema.ts). If the REAL database is
 * behind, this script exits non-zero, the build fails, and the previously deployed Worker stays live (a new
 * Worker is never deployed against a database it cannot use). It reads `schema_meta.version` through the
 * Cloudflare D1 REST API (read-only SELECT) using only `fetch`.
 *
 * Environment:
 *   CLOUDFLARE_API_TOKEN    token with D1 read access (never printed)
 *   CLOUDFLARE_ACCOUNT_ID   account id (falls back to `account_id` in worker/wrangler.staging.toml)
 *   D1_DATABASE_ID          optional override; default: database_id in worker/wrangler.staging.toml
 *   GATE_STRICT=true        missing credentials FAIL the build (default: loud warning, exit 0)
 *   GATE_SOFT_FAIL=true     credentials present but the check itself could not run (network/permission):
 *                           warn and exit 0 instead of failing (default: fail closed)
 * Exit codes: 0 ok / skipped, 1 database behind, 2 could not verify (fail closed or strict).
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const SCHEMA_SRC = "worker/src/schema.ts";
export const WRANGLER_TOML = "worker/wrangler.staging.toml";

export const parseRequiredSchema = (src) => {
  const m = /export const REQUIRED_SCHEMA\s*=\s*(\d+)/.exec(src);
  return m ? Number(m[1]) : null;
};

/** database_id (and account_id) from the wrangler file; comments are ignored. */
export const parseToml = (toml) => {
  const uncommented = toml
    .split("\n")
    .map((l) => l.replace(/\s+#.*$/, "").replace(/^\s*#.*$/, ""))
    .join("\n");
  const get = (k) => new RegExp(`^\\s*${k}\\s*=\\s*"([^"]+)"`, "m").exec(uncommented)?.[1] ?? null;
  return { databaseId: get("database_id"), accountId: get("account_id") };
};

/**
 * @param {{ env: Record<string,string|undefined>, fetcher?: typeof fetch,
 *           read?: (p: string) => string, log?: (m: string) => void }} o
 * @returns {Promise<{ code: 0|1|2, message: string }>}
 */
export async function runGate({
  env,
  fetcher = fetch,
  read = (p) => readFileSync(p, "utf8"),
  log = () => {},
}) {
  const strict = env.GATE_STRICT === "true";
  const required = parseRequiredSchema(read(SCHEMA_SRC));
  if (required === null)
    return { code: 2, message: `Could not read REQUIRED_SCHEMA from ${SCHEMA_SRC}.` };
  const toml = parseToml(read(WRANGLER_TOML));
  const token = env.CLOUDFLARE_API_TOKEN;
  const account = env.CLOUDFLARE_ACCOUNT_ID || toml.accountId;
  const db = env.D1_DATABASE_ID || toml.databaseId;
  const missing = [
    !token && "CLOUDFLARE_API_TOKEN",
    !account && "CLOUDFLARE_ACCOUNT_ID",
    !db && "D1 database id",
  ].filter(Boolean);
  if (missing.length) {
    const msg =
      `SCHEMA GATE NOT RUN: missing ${missing.join(", ")}. The database version was NOT checked, so this build ` +
      `could deploy a Worker that needs schema ${required} against an older database.`;
    if (strict) return { code: 2, message: `${msg} GATE_STRICT=true, failing the build.` };
    log("!".repeat(78));
    log(`WARNING: ${msg}`);
    log("Set GATE_STRICT=true to fail the build instead. See docs/MIGRATION-HANDOFF.md.");
    log("!".repeat(78));
    return { code: 0, message: "skipped (no credentials)" };
  }
  const unverifiable = (why) => {
    if (env.GATE_SOFT_FAIL === "true") {
      log(
        `WARNING: schema gate could not verify the database (${why}); GATE_SOFT_FAIL=true, continuing.`,
      );
      return { code: 0, message: `unverified (${why})` };
    }
    return {
      code: 2,
      message: `Schema gate could not verify the database (${why}). Failing the build so the previous Worker stays live.`,
    };
  };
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
      if (r && r.success === false) return unverifiable("query failed");
      version = Number(r?.results?.[0]?.version ?? 0) || 0;
    }
  } catch (e) {
    return unverifiable(`network error: ${String(e?.name ?? "Error")}`);
  }
  if (version < required)
    return {
      code: 1,
      message:
        `SCHEMA GATE FAILED: the database is at schema ${version} but this Worker needs ${required}. ` +
        `Apply the pending migrations first (docs/MIGRATION-HANDOFF.md), then rebuild. The previous Worker stays live.`,
    };
  return { code: 0, message: `schema gate ok: database at ${version}, Worker needs ${required}.` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { code, message } = await runGate({
    env: process.env,
    log: (m) => console.warn(`[schema-gate] ${m}`),
  });
  (code === 0 ? console.log : console.error)(`[schema-gate] ${message}`);
  process.exit(code);
}
