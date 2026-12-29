/** Pure checks used by scripts/setup-staging.mjs and the tests. No remote calls except via the injected fetch. */
import { readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve, relative, isAbsolute } from "node:path";
import { STAGING } from "../staging-config.mjs";

const val = (t, key) => t.match(new RegExp(`^\\s*${key}\\s*=\\s*"([^"]*)"`, "m"))?.[1];
const bool = (t, key) => t.match(new RegExp(`^\\s*${key}\\s*=\\s*(true|false)\\b`, "m"))?.[1];

/** Returns a list of problems; empty means the staging Wrangler file matches the intended target. */
export function validateStagingConfig(toml) {
  const e = [];
  const want = (k, v) =>
    val(toml, k) === v || e.push(`${k} must be "${v}" (found ${JSON.stringify(val(toml, k))})`);
  want("name", STAGING.workerName);
  want("account_id", STAGING.accountId);
  want("ENVIRONMENT", "staging");
  want("AUTH_MODE", "session");
  want("ALLOWED_ORIGIN", STAGING.origin);
  want("database_name", STAGING.dbName);
  want("database_id", STAGING.dbId);
  want("main", "src/staging-entry.ts");
  want("not_found_handling", "404-page");
  want("EMAIL_BACKUP_ENABLED", "false");
  // Push may be on for staging test devices (owner authorized); production is configured separately.
  if (!["true", "false"].includes(val(toml, "PUSH_ENABLED")))
    e.push('PUSH_ENABLED must be "true" or "false"');
  // Fictional-data submissions may be switched on for staging testing only (owner authorized); never email.
  if (!["true", "false"].includes(val(toml, "SUBMISSIONS_ENABLED")))
    e.push('SUBMISSIONS_ENABLED must be "true" or "false"');
  if (!/binding\s*=\s*"DB"/.test(toml)) e.push('D1 binding must be "DB"');
  if (!/binding\s*=\s*"ASSETS"/.test(toml)) e.push('assets binding must be "ASSETS"');
  if (bool(toml, "run_worker_first") !== "true") e.push("run_worker_first must be true");
  if (bool(toml, "preview_urls") !== "false") e.push("preview_urls must be false");
  if (bool(toml, "workers_dev") !== "true")
    e.push("workers_dev must be true (the workers.dev hostname is the staging address)");
  if (/REPLACE_/.test(toml)) e.push("unresolved REPLACE_ placeholder");
  if (/^\s*(routes?|zone_name)\s*=/m.test(toml))
    e.push("staging must not declare custom routes/zones");
  const req = toml.match(/\[secrets\][^[]*?required\s*=\s*\[([^\]]*)\]/s)?.[1] ?? "";
  for (const s of STAGING.secrets)
    if (!new RegExp(`"${s}"`).test(req)) e.push(`[secrets].required must list ${s}`);
  const host = new URL(STAGING.origin).host;
  if (host !== `${STAGING.workerName}.green-tree-62df.workers.dev`)
    e.push("origin host does not match the worker name");
  return e;
}

/** Every wrangler call goes through this: only the staging config, only the pinned CLI, never a production file. */
export function wranglerArgs(configPath, ...rest) {
  if (configPath !== STAGING.config)
    throw new Error(`Refusing to use ${configPath}: only ${STAGING.config} is allowed.`);
  if (rest.some((a) => /(^|[\\/])wrangler\.toml$/.test(a) || a === "--env" || a === "-e"))
    throw new Error("Refusing: production config or environment selection is not allowed here.");
  return [...rest, "-c", configPath];
}

/** Temp secrets live OUTSIDE the repository, in a private directory. */
export function secretsDirBase(repoRoot) {
  const base = tmpdir();
  const rel = relative(resolve(repoRoot), resolve(base));
  if (!rel.startsWith("..") && !isAbsolute(rel))
    throw new Error("Temporary secrets directory would be inside the repository.");
  return base;
}
export const keysDir = () => join(homedir(), ".bobs-staging");

export function redact(text, secrets) {
  let out = String(text);
  for (const s of secrets) if (s && s.length >= 8) out = out.split(s).join("[redacted]");
  return out;
}

/** Anonymous visitors must get nothing but the sign-in page. `get(path, init)` returns a fetch Response (no redirects followed). */
export async function anonymousChecks(get) {
  const bad = [];
  const html = { headers: { accept: "text/html" } };
  const expect = async (label, path, init, ok) => {
    let r;
    try {
      r = await get(path, init);
    } catch (e) {
      return void bad.push(`${label}: request failed (${e.message})`);
    }
    if (!ok.includes(r.status))
      bad.push(`${label}: got ${r.status}, expected one of ${ok.join("/")}`);
    return r;
  };
  for (const [l, p] of [
    ["home", "/"],
    ["manager", "/manager/"],
    ["manager inquiry", "/manager/inquiry/"],
  ])
    await expect(l, p, html, [302]);
  for (const p of [
    "/assets/",
    "/uploads/work/black-suv.webp",
    "/demo-assets/hero-foam-suv.webp",
    "/404.html",
    "/services/",
    "/api/owner/inquiries",
    "/api/owner/push/config",
  ])
    await expect(p, p, {}, [401]);
  await expect(
    "public submit",
    "/api/inquiries",
    {
      method: "POST",
      headers: { origin: STAGING.origin, "content-type": "application/json" },
      body: "{}",
    },
    [401, 403, 503],
  );
  const login = await expect("sign-in page", "/staging/login", {}, [200]);
  if (login && login.status === 200) {
    const t = await login.text();
    if (
      !/Access key/.test(t) ||
      /Starting at|Request a quote|Book your detail|Bob's Mobile Detail Service —/.test(t)
    )
      bad.push("sign-in page content is unexpected");
    if (!/no-store/.test(login.headers.get("cache-control") ?? ""))
      bad.push("sign-in page is cacheable");
  }
  return bad;
}
