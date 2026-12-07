#!/usr/bin/env node
/** Staging build with the public staging values built in, so Workers Builds needs no build variables. */
import { spawnSync } from "node:child_process";
import { STAGING } from "./staging-config.mjs";

if (process.env.GATE_REQUIRED) {
  // GATE_REQUIRED is a local REHEARSAL override of the schema gate (scripts/check-schema-gate.mjs). A real build
  // must never run with it, or a stray variable could weaken the gate.
  console.error(
    "[build-staging] GATE_REQUIRED is set. Unset it: a real build always uses REQUIRED_SCHEMA.",
  );
  process.exit(2);
}
const env = { ...process.env, ...STAGING.build };
delete env.VITE_DEMO_MODE; // staging is selected by VITE_APP_ENV only; never inherit a launch switch
const sh = process.platform === "win32";
for (const [cmd, args] of [
  // FIRST: the pre-deployment schema gate (mandatory release blocker). If the real database is behind the schema
  // this Worker needs, the build fails here and the previously deployed Worker stays live.
  [process.execPath, ["scripts/check-schema-gate.mjs"]],
  [process.execPath, ["scripts/publish-gate.mjs"]], // second: decide which uploads may be published
  [process.execPath, ["scripts/sync-brand.mjs"]],
  [sh ? "npx.cmd" : "npx", ["vite", "build"]],
  [process.execPath, ["scripts/finalize-static.mjs"]],
  [process.execPath, ["scripts/sync-brand.mjs", "--copy"]],
]) {
  const r = spawnSync(cmd, args, { stdio: "inherit", env, shell: sh && cmd.endsWith(".cmd") });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
