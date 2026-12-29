#!/usr/bin/env node
/**
 * Guided staging setup for Bob's Mobile Detail. Cross-platform (Node 22).
 *   npm run setup:staging              guided: local preparation, then (after you confirm) remote migration + deploy
 *   npm run setup:staging -- --prepare local preparation + deployment dry run ONLY. No login, no remote calls.
 * Targets ONLY the staging Worker/database in scripts/staging-config.mjs and stops if anything differs.
 * Secrets are entered or generated locally, uploaded together with the code (`wrangler deploy --secrets-file`),
 * and never printed, committed, or placed in command-line arguments.
 */
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createInterface } from "node:readline";
import { join, resolve } from "node:path";
import { STAGING, WRANGLER } from "./staging-config.mjs";
import { SCHEMA_SRC, parseRequiredSchema } from "./check-schema-gate.mjs";
import { generateStagingCredentials } from "./staging-credentials.mjs";
import { validateCmsConfig } from "./check-cms-config.mjs";
import {
  anonymousChecks,
  keysDir,
  redact,
  secretsDirBase,
  validateStagingConfig,
  wranglerArgs,
} from "./lib/staging.mjs";

const args = process.argv.slice(2);
const KNOWN = ["--prepare", "--dry-run", "--help"];
const bad = args.filter((a) => !KNOWN.includes(a));
if (bad.length || args.includes("--help")) {
  console.log(
    "Usage: npm run setup:staging [-- --prepare]\n  --prepare  local checks, tests, build and deployment dry run only (no login, nothing remote)",
  );
  process.exit(bad.length ? 1 : 0);
}
const PREPARE = args.includes("--prepare") || args.includes("--dry-run");
const ROOT = resolve(import.meta.dirname, "..");
process.chdir(ROOT);
const win = process.platform === "win32";
const NPX = win ? "npx.cmd" : "npx";
const say = (m = "") => console.log(m);
const step = (n, m) => say(`\n[${n}] ${m}`);
const stop = (m) => {
  console.error(`\n✖ STOPPED: ${m}\nNothing further was done.`);
  process.exit(1);
};

function run(cmd, a, o = {}) {
  const r = spawnSync(cmd, a, {
    encoding: "utf8",
    shell: win && cmd.endsWith(".cmd"),
    env: { ...process.env, ...(o.env ?? {}) },
    stdio: o.inherit ? "inherit" : "pipe",
    cwd: ROOT,
  });
  return { ok: r.status === 0, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}
const wr = (a, o = {}) =>
  run(NPX, ["--yes", WRANGLER, ...a], {
    ...o,
    env: { CLOUDFLARE_ACCOUNT_ID: STAGING.accountId, ...(o.env ?? {}) },
  });

function ask(q) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((r) => rl.question(q, (a) => (rl.close(), r(a.trim()))));
}
/** Hidden entry: characters are not echoed. */
function askHidden(q) {
  if (!process.stdin.isTTY) stop("A private entry needs an interactive terminal.");
  return new Promise((res) => {
    process.stdout.write(q);
    let v = "";
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding("utf8");
    const on = (ch) => {
      for (const c of ch) {
        if (c === "\u0003") {
          process.stdin.setRawMode(false);
          process.exit(130);
        }
        if (c === "\r" || c === "\n") {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.off("data", on);
          process.stdout.write("\n");
          return res(v.trim());
        }
        if (c === "\u007f" || c === "\b") v = v.slice(0, -1);
        else v += c;
      }
    };
    process.stdin.on("data", on);
  });
}

say("Bob's Mobile Detail — staging setup" + (PREPARE ? " (PREPARE ONLY: no remote changes)" : ""));

// ---------- A. local preparation (no remote calls) ----------
step("1/8", "Environment, repository and branch");
if (Number(process.versions.node.split(".")[0]) < 22)
  stop(`Node 22 or newer is required (this is ${process.versions.node}).`);
const git = (...a) => run("git", a).out.trim();
if (git("rev-parse", "--is-inside-work-tree") !== "true") stop("Run this inside the repository.");
const branch = git("rev-parse", "--abbrev-ref", "HEAD");
if (branch !== STAGING.branch)
  stop(
    `Branch is "${branch}", expected "${STAGING.branch}". Staging is never deployed from main or any other branch.`,
  );
if (!git("remote", "get-url", "origin").includes(STAGING.repo))
  stop(`The origin remote is not ${STAGING.repo}.`);
if (git("status", "--porcelain", "--untracked-files=no"))
  stop("You have uncommitted changes. Commit or stash them so the deployment matches the branch.");
const head = git("rev-parse", "--short", "HEAD");
say(`  Node ${process.versions.node} · branch ${branch} · commit ${head}`);
if (!existsSync("node_modules")) {
  say("  Installing dependencies…");
  const bun = run("bun", ["--version"]).ok;
  const r = bun
    ? run("bun", ["install", "--frozen-lockfile"], { inherit: true })
    : run(win ? "npm.cmd" : "npm", ["install", "--no-package-lock"], { inherit: true });
  if (!r.ok) stop("Dependency installation failed.");
}

step("2/8", "Configuration checks");
const toml = readFileSync(STAGING.config, "utf8");
const problems = validateStagingConfig(toml);
if (problems.length)
  stop(
    `${STAGING.config} does not match the intended staging target:\n  - ${problems.join("\n  - ")}`,
  );
say(
  `  ${STAGING.config} OK (staging, ${STAGING.origin}, production switches untouched; email disabled)`,
);
const cms = validateCmsConfig(readFileSync(".pages.yml", "utf8"), (p) =>
  JSON.parse(readFileSync(p, "utf8")),
);
if (cms.errors.length) stop(`.pages.yml problems:\n  - ${cms.errors.join("\n  - ")}`);
say("  .pages.yml parses and matches the content files");
const ver = wr(["--version"]);
if (!ver.ok || !ver.out.includes(WRANGLER.split("@")[1]))
  stop(`Could not run ${WRANGLER}.\n${ver.out}`);
say(`  ${WRANGLER} available`);

step("3/8", "Local tests");
if (!run(NPX, ["vitest", "run"], { inherit: true }).ok) stop("Local tests failed.");

step("4/8", "Staging build (public staging values are built in)");
// The release gate (scripts/check-schema-gate.mjs) needs a D1-read REST token, which this wrangler-login script
// does not use. This LOCAL build therefore opts out of the gate explicitly (it is refused in CI), and the script
// instead verifies the real schema version itself, with wrangler, AFTER the migrations and BEFORE the deploy.
if (
  !run(process.execPath, ["scripts/build-staging.mjs"], {
    inherit: true,
    env: { GATE_ALLOW_UNVERIFIED: "true" },
  }).ok
)
  stop("Staging build failed.");
const idx = readFileSync(".output/public/index.html", "utf8");
if (!/noindex/.test(idx) || !idx.includes(STAGING.build.VITE_SITE_URL))
  stop("The build output is not a staging build.");

step("5/8", "Deployment dry run (uploads nothing)");
const dry = wr([
  "deploy",
  "--dry-run",
  "--outdir",
  join(secretsDirBase(ROOT), "bobs-dry-run"),
  ...wranglerArgs(STAGING.config),
]);
if (!dry.ok) stop(`Dry run failed:\n${dry.out}`);
say("  Dry run passed: bindings DB + ASSETS, preview URLs off, required secrets declared");

if (PREPARE) {
  say(
    "\n✔ Preparation complete. Nothing remote was touched.\nWhen you are ready and authorized, run:  npm run setup:staging",
  );
  process.exit(0);
}

// ---------- B. remote operations (confirmation required) ----------
step("6/8", "Cloudflare account and database (read-only checks)");
if (!process.stdin.isTTY) stop("The remote phase needs an interactive terminal.");
let who = wr(["whoami"]);
if (!who.ok || !who.out.includes(STAGING.accountId)) {
  say(
    "  Not logged in to the staging account. A browser window will ask you to authorize Wrangler…",
  );
  if (!wr(["login"], { inherit: true }).ok) stop("Cloudflare login failed.");
  who = wr(["whoami"]);
}
if (!who.out.includes(STAGING.accountId))
  stop(
    `This login cannot see account ${STAGING.accountId}. Log in with the account that owns the staging resources (wrangler logout, then retry).`,
  );
say(`  Account ${STAGING.accountId} confirmed`);
const info = wr(["d1", "info", STAGING.dbName, "--json", ...wranglerArgs(STAGING.config)]);
let dbJson;
try {
  dbJson = JSON.parse(info.out.slice(info.out.indexOf("{")));
} catch {
  /* handled below */
}
if (!info.ok || !dbJson) stop(`Could not read database ${STAGING.dbName}:\n${info.out}`);
if ((dbJson.uuid ?? dbJson.database_id ?? dbJson.id) !== STAGING.dbId)
  stop(`Database id does not match ${STAGING.dbId}.`);
say(`  Database ${STAGING.dbName} (${STAGING.dbId}) confirmed`);
const pending = wr([
  "d1",
  "migrations",
  "list",
  STAGING.dbName,
  "--remote",
  ...wranglerArgs(STAGING.config),
]);
if (!pending.ok) stop(`Could not list migrations:\n${pending.out}`);
const todo = [...pending.out.matchAll(/(\d{4}_[\w-]+\.sql)/g)].map((m) => m[1]);
const sl = wr(["secret", "list", "--format", "json", ...wranglerArgs(STAGING.config)]);
let existing = [];
try {
  existing = JSON.parse(sl.out.slice(sl.out.indexOf("["))).map((s) => s.name);
} catch {
  /* none yet */
}
const missing = STAGING.secrets.filter((s) => !existing.includes(s));

step("7/8", "Secrets (entered or generated here; never printed or committed)");
let upload = {};
let keyFile = null;
const needAll =
  missing.length === STAGING.secrets.length ||
  missing.some((s) =>
    ["SESSION_SECRET", "OWNER_KEY_HASH", "REVIEWER_KEY_HASH", "RATE_SALT"].includes(s),
  );
const rotate =
  !needAll &&
  (
    await ask("  Access keys already exist. Rotate them (signs everyone out)? [y/N] ")
  ).toLowerCase() === "y";
if (needAll || rotate) {
  const g = await generateStagingCredentials();
  upload = { ...g.secrets };
  const dir = keysDir();
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  keyFile = join(dir, `staging-access-keys-${new Date().toISOString().slice(0, 10)}.txt`);
  writeFileSync(
    keyFile,
    `Bob's staging access keys (${STAGING.origin})\nOWNER:    ${g.ownerKey}\nREVIEWER: ${g.reviewerKey}\n`,
    { mode: 0o600 },
  );
  try {
    chmodSync(keyFile, 0o600);
  } catch {
    /* Windows */
  }
  say(
    `  New owner and reviewer access keys were saved to:\n    ${keyFile}\n  Copy BOTH into your password manager now (they are not stored anywhere else and cannot be recovered).`,
  );
}
if (
  missing.includes("TURNSTILE_SECRET") ||
  (await ask("  Replace the Turnstile secret too? [y/N] ")).toLowerCase() === "y"
) {
  say(
    '  Open Cloudflare dashboard → Turnstile → widget "bobs-detail-staging" → copy the SECRET key.',
  );
  const t = await askHidden("  Paste the Turnstile secret (hidden): ");
  if (t.length < 20) stop("That does not look like a Turnstile secret.");
  upload.TURNSTILE_SECRET = t;
}
const stillMissing = STAGING.secrets.filter((s) => !existing.includes(s) && !(s in upload));
if (stillMissing.length) stop(`Required secrets not provided: ${stillMissing.join(", ")}`);

say("\n──────── Deployment summary ────────");
say(
  `  Account      ${STAGING.accountId}\n  Worker       ${STAGING.workerName}  →  ${STAGING.origin}\n  Database     ${STAGING.dbName} (${STAGING.dbId})\n  Branch/commit ${branch} @ ${head}`,
);
say(
  `  Migrations   ${todo.length ? todo.join(", ") : "none pending"}\n  Secrets      uploading ${Object.keys(upload).join(", ") || "none (existing kept)"}`,
);
say(
  "  Switches     submissions per config · push per config · email OFF · preview URLs OFF · sign-in required for every page",
);
if (
  (await ask(
    '\nType "deploy staging" to apply migrations and deploy, anything else to cancel: ',
  )) !== "deploy staging"
) {
  if (keyFile)
    say(
      `Cancelled. The new keys remain in ${keyFile} until you delete it (they were NOT deployed).`,
    );
  process.exit(0);
}

step("8/8", "Migrations, protected deployment, anonymous-access checks");
if (
  todo.length &&
  !wr(["d1", "migrations", "apply", STAGING.dbName, "--remote", ...wranglerArgs(STAGING.config)], {
    inherit: true,
  }).ok
)
  stop("Migration failed.");
// Fail closed BEFORE activating the Worker: read the real schema version (read-only) and compare it with what this
// Worker needs. Same rule as the release gate; any failure to establish the version stops the deployment.
{
  const need = parseRequiredSchema(readFileSync(SCHEMA_SRC, "utf8"));
  const v = wr([
    "d1",
    "execute",
    STAGING.dbName,
    "--remote",
    "--json",
    "--command",
    "SELECT version FROM schema_meta WHERE id = 1",
    ...wranglerArgs(STAGING.config),
  ]);
  let have = NaN;
  try {
    have = Number(JSON.parse(v.out.slice(v.out.indexOf("[")))[0]?.results?.[0]?.version);
  } catch {
    /* handled below */
  }
  if (!v.ok || !Number.isInteger(have) || !Number.isInteger(need) || have < need)
    stop(
      `The database schema version could not be confirmed as ${need} or newer (found ${Number.isInteger(have) ? have : "unknown"}). Not deploying: the Worker would not be able to use the database.`,
    );
  say(`  Schema gate: database at ${have}, Worker needs ${need}.`);
}
let secretsDir = null;
try {
  const deployArgs = ["deploy", ...wranglerArgs(STAGING.config)];
  if (Object.keys(upload).length) {
    secretsDir = mkdtempSync(join(secretsDirBase(ROOT), "bobs-staging-"));
    chmodSync(secretsDir, 0o700);
    const f = join(secretsDir, "secrets.json");
    writeFileSync(f, JSON.stringify(upload), { mode: 0o600 });
    deployArgs.splice(1, 0, "--secrets-file", f);
  }
  const d = wr(deployArgs);
  say(redact(d.out, Object.values(upload)));
  if (!d.ok) stop("Deployment failed. The temporary secrets file was removed.");
} finally {
  if (secretsDir) rmSync(secretsDir, { recursive: true, force: true });
}
for (const k of Object.keys(upload)) upload[k] = "";
say("  Deployed. Temporary secrets file removed. Checking that anonymous visitors are refused…");
let failures = ["not run"];
for (let i = 0; i < 6 && failures.length; i++) {
  if (i) await new Promise((r) => setTimeout(r, 5000));
  failures = await anonymousChecks((p, init = {}) =>
    fetch(STAGING.origin + p, { redirect: "manual", ...init }),
  );
}
if (failures.length)
  stop(
    `ANONYMOUS ACCESS CHECK FAILED — treat the site as exposed and run "npx ${WRANGLER} delete -c ${STAGING.config}":\n  - ${failures.join("\n  - ")}`,
  );
say(
  `  ✔ Anonymous visitors only reach the sign-in page.\n\n✔ Staging is live and protected: ${STAGING.origin}`,
);
if (keyFile) {
  const ok = await ask(
    `\nHave you saved BOTH access keys in your password manager? Type SAVED to delete the local key file: `,
  );
  if (ok === "SAVED") {
    rmSync(keyFile, { force: true });
    say("  Key file deleted.");
  } else say(`  Key file kept at ${keyFile}. Delete it yourself once the keys are safe.`);
}
say(
  "\nNext: submissions stay OFF. Connect Workers Builds and test the CMS (docs/COWORK-HANDOFF.md). Enabling submissions needs the owner's authorization.",
);
