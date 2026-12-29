#!/usr/bin/env node
/**
 * One-command browser test run:  npm run test:e2e   (docs/E2E.md)
 *
 * Builds the site four ways (demo, live-like, staging, staging-like live for the quote server-error script), serves each locally, and runs the Playwright scripts
 * in e2e/. Nothing here touches Cloudflare, a real database, notifications or real submissions: live and staging
 * use e2e/local-server.ts (the real Worker code over an in-memory SQLite D1 shim, mocked Turnstile).
 *
 * Needs `playwright` with a Chromium (global install is fine: NODE_PATH is set from `npm root -g`).
 * Ports: 4890 demo (Pages emulation), 4891 live, 4892 staging, 4893 staging with a live (non-demo) quote form, 4894 a second, fresh
 * server on that same build for e2e/opportunities.cjs (it needs an empty database and moves the test clock). Set E2E_PORT_BASE to move them.
 * `E2E_AXE=/path/to/axe.min.js` turns on the axe checks inside e2e/opportunities.cjs (not a dependency; skipped when unset).
 * `E2E_SKIP_QUOTE_UI=1` skips the OLD quote-form UI steps (see TODO(quote-3-step) in the scripts).
 */
import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const BASE = Number(process.env.E2E_PORT_BASE ?? 4890);
const REVIEWER_KEY = "e2e-reviewer-key-" + "r".repeat(30); // fixed in e2e/local-server.ts
const OWNER_KEY = "e2e-owner-key-" + "o".repeat(30); // fixed in e2e/local-server.ts
const work = mkdtempSync(join(tmpdir(), "bmd-e2e-"));
const nodeBin = process.execPath;
const root = (...p) => resolve(...p);

const npmRoot = spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim();
const env = {
  // The partner tools are hidden in the real site; the browser tests keep checking them.
  VITE_SHOW_GROWTH: "true",
  ...process.env,
  NODE_PATH: [process.env.NODE_PATH, npmRoot].filter(Boolean).join(":"),
};

function build(name, extra) {
  console.log(`\n=== build: ${name}`);
  const r = spawnSync("npm", ["run", "build:static"], {
    stdio: "inherit",
    env: { ...env, ...extra },
  });
  if (r.status !== 0) throw new Error(`build ${name} failed`);
  rmSync(join(work, name), { recursive: true, force: true });
  cpSync(".output", join(work, name, ".output"), { recursive: true });
}

const servers = [];
function serve(args, extraEnv = {}) {
  const p = spawn(args[0], args.slice(1), {
    env: { ...env, ...extraEnv },
    stdio: "ignore",
  });
  servers.push(p);
}
const waitFor = async (url) => {
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error(`server did not start: ${url}`);
};

const results = [];
function run(label, script, args, extraEnv = {}) {
  console.log(`\n=== ${label}`);
  const r = spawnSync(nodeBin, [script, ...args], {
    stdio: "inherit",
    env: { ...env, ...extraEnv },
  });
  results.push([label, r.status === 0]);
}

try {
  build("demo", { VITE_DEMO_MODE: "", VITE_APP_ENV: "" });
  // A non-demo build: the live quote flow needs a (dummy) Turnstile key and the site address the script asserts.
  build("live", {
    VITE_DEMO_MODE: "false",
    VITE_SITE_URL: "https://example.test",
    VITE_TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
  });
  build("staging", { VITE_APP_ENV: "staging" });
  // Staging Worker entry + a LIVE quote form (dummy Turnstile key): e2e/quote-server-errors.cjs forces real rejections.
  build("quote-errors", {
    VITE_DEMO_MODE: "false",
    VITE_APP_ENV: "staging",
    VITE_SITE_URL: "https://example.test",
    VITE_TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
  });

  const demo = `http://localhost:${BASE}`;
  const live = `http://localhost:${BASE + 1}`;
  const staging = `http://localhost:${BASE + 2}`;
  const quoteErrors = `http://localhost:${BASE + 3}`;
  const opportunities = `http://localhost:${BASE + 4}`;
  serve([nodeBin, root("e2e/pages-server.mjs"), String(BASE), join(work, "demo/.output/public")]);
  const jiti = root("node_modules/.bin/jiti");
  serve([jiti, root("e2e/local-server.ts")], {
    PORT: String(BASE + 1),
    E2E_ROOT: join(work, "live/.output/public"),
  });
  serve([jiti, root("e2e/local-server.ts")], {
    PORT: String(BASE + 2),
    E2E_ROOT: join(work, "staging/.output/public"),
    E2E_STAGING: "1",
  });
  serve([jiti, root("e2e/local-server.ts")], {
    PORT: String(BASE + 3),
    E2E_ROOT: join(work, "quote-errors/.output/public"),
    E2E_STAGING: "1",
  });
  // A fresh Worker + database on the same staging-like build, only for the opportunities journeys.
  serve([jiti, root("e2e/local-server.ts")], {
    PORT: String(BASE + 4),
    E2E_ROOT: join(work, "quote-errors/.output/public"),
    E2E_STAGING: "1",
  });
  await Promise.all([
    waitFor(demo),
    waitFor(live),
    waitFor(staging),
    waitFor(quoteErrors),
    waitFor(opportunities),
  ]);

  run("mobile-flow (demo build)", "e2e/mobile-flow.cjs", [demo]);
  run("manager-detail-pages (demo)", "e2e/manager-detail-pages.cjs", [demo, "demo"]);
  run("community-links (Pages _redirects emulation, demo build)", "e2e/community-links.cjs", [
    demo,
    "pages",
  ]);
  run("live-flow (live build, real Worker code)", "e2e/live-flow.cjs", [live]);
  run(
    "community-owner-flow (live build: the sixteen community scenarios)",
    "e2e/community-owner-flow.cjs",
    [live],
  );
  run(
    "quote-server-errors (staging Worker, real rejections)",
    "e2e/quote-server-errors.cjs",
    [quoteErrors],
    {
      E2E_OWNER_KEY: OWNER_KEY,
    },
  );
  run("quote-scenarios (demo build)", "e2e/quote-scenarios.cjs", [demo]);
  run(
    "quote-scenarios (staging Worker, live quote form)",
    "e2e/quote-scenarios.cjs",
    [quoteErrors, "--live"],
    { E2E_OWNER_KEY: OWNER_KEY },
  );
  run(
    "opportunities (staging Worker: empty state, repeat, quote, consolidated, partner, restriction, mobile)",
    "e2e/opportunities.cjs",
    [opportunities],
    { E2E_OWNER_KEY: OWNER_KEY },
  );
  run("manager-detail-pages (live)", "e2e/manager-detail-pages.cjs", [live, "live"]);
  run("community-links (staging Worker entry)", "e2e/community-links.cjs", [staging, "staging"], {
    E2E_REVIEWER_KEY: REVIEWER_KEY,
  });
} finally {
  for (const s of servers) s.kill();
  rmSync(work, { recursive: true, force: true });
}

console.log("\n=== e2e summary");
for (const [label, pass] of results) console.log(`${pass ? "PASS" : "FAIL"}  ${label}`);
process.exit(results.length > 0 && results.every(([, p]) => p) ? 0 : 1);
