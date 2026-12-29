#!/usr/bin/env node
/**
 * The private link to the staging intake page.
 *   node scripts/make-intake-link.mjs <file> [--days 90]   new link (the old one stops working)
 *   node scripts/make-intake-link.mjs --renew [--days 90]  extend the current link, same token
 * Stores only the token's SHA-256 (and the last valid day) as staging Worker secrets by piping them to
 * wrangler, and writes the link to <file>. The token and link are never printed or passed as arguments.
 * Answers and photos already sent are kept either way.
 */
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { outsideRepo } from "./lib/outside-repo.mjs";
import { STAGING, WRANGLER } from "./staging-config.mjs";

function wranglerSecret(name, value) {
  const win = process.platform === "win32";
  const r = spawnSync(
    win ? "npx.cmd" : "npx",
    ["--yes", WRANGLER, "secret", "put", name, "-c", STAGING.config],
    {
      input: value,
      shell: win,
      stdio: ["pipe", "inherit", "inherit"],
      env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: STAGING.accountId },
    },
  );
  return r.status === 0;
}

function lastDay(days, now) {
  if (!Number.isInteger(days) || days < 1 || days > 365)
    throw new Error("--days must be 1 to 365.");
  return new Date(now + days * 86_400_000).toISOString().slice(0, 10);
}
const failed = "wrangler could not set the secret.";

export function renewIntakeLink({ days = 90, put = wranglerSecret, now = Date.now() } = {}) {
  const expires = lastDay(days, now);
  if (!put("INTAKE_EXPIRES", expires)) throw new Error(failed);
  return { expires };
}

export function makeIntakeLink(file, { days = 90, put = wranglerSecret, now = Date.now() } = {}) {
  const expires = lastDay(days, now);
  const out = outsideRepo(file);
  const token = randomBytes(32).toString("base64url");
  // Never overwrites an existing link file, and fails before any secret changes if it cannot be written.
  writeFileSync(out, "", { mode: 0o600, flag: "wx" });
  if (
    !put("INTAKE_EXPIRES", expires) ||
    !put("INTAKE_TOKEN_HASH", createHash("sha256").update(token).digest("hex"))
  )
    throw new Error(`${failed} No link was written.`);
  writeFileSync(out, `${STAGING.origin}/bob-intake#${token}\n`);
  return { file: out, expires };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--days");
  const opts = at >= 0 ? { days: Number(args.splice(at, 2)[1]) } : {};
  const [target] = args;
  if (args.length !== 1 || (target.startsWith("--") && target !== "--renew")) {
    console.error("Usage: node scripts/make-intake-link.mjs <file>|--renew [--days 90]");
    process.exit(2);
  }
  try {
    if (target === "--renew")
      console.log(`Current link now works through ${renewIntakeLink(opts).expires}.`);
    else {
      const r = makeIntakeLink(target, opts);
      console.log(`Link written to ${r.file} (works through ${r.expires}).`);
    }
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
