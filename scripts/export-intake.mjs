#!/usr/bin/env node
/**
 * Downloads what was sent through the staging intake page: node scripts/export-intake.mjs <folder>
 * Writes <folder>/intake.md (changes since "Mark as reviewed" highlighted) and
 * <folder>/photos/round-N/*.jpg. READ ONLY: SELECT statements against the staging D1.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { diffIntake } from "./lib/intake-diff.mjs";
import { outsideRepo } from "./lib/outside-repo.mjs";
import { STAGING, WRANGLER } from "./staging-config.mjs";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function d1(sql) {
  if (!/^SELECT [^;"]+$/.test(sql)) throw new Error("Only a single SELECT is allowed.");
  const win = process.platform === "win32";
  const r = spawnSync(
    win ? "npx.cmd" : "npx",
    ["--yes", WRANGLER, "d1", "execute", STAGING.dbName, "--remote", "--json"].concat([
      "-c",
      STAGING.config,
      "--command",
      win ? `"${sql}"` : sql,
    ]),
    {
      encoding: "utf8",
      shell: win,
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: STAGING.accountId },
    },
  );
  const at = r.stdout?.search(/^\[/m) ?? -1;
  if (r.status !== 0 || at < 0) throw new Error("wrangler could not read the staging database.");
  return JSON.parse(r.stdout.slice(at))[0].results;
}

/** His words stay on one line each, so they cannot reshape the report. */
const line = (v) => String(v).replace(/\s+/g, " ").trim();
const shown = (v) => line(v) || "(blank)";
const tag = (status) => (status === "same" ? "" : `**${status.toUpperCase()}** `);
const change = (f) =>
  f.status === "same"
    ? `- ${line(f.label)}: ${shown(f.value)}`
    : `- ${tag(f.status)}${line(f.label)}: ${shown(f.old)} → ${shown(f.value)}`;

export function renderMarkdown(diff, files, done) {
  const caption = (id) => diff.fields.find((f) => f.field === `caption:${id}`)?.value;
  const photo = (p) =>
    `- ${tag(p.status)}photos/${p.path}${caption(p.id) ? `: ${line(caption(p.id))}` : ""}`;
  const changed = [
    ...diff.fields.filter((f) => f.status !== "same").map(change),
    ...files.filter((p) => p.status !== "same").map(photo),
  ];
  return `${[
    "# Intake answers",
    "",
    `Done last tapped: ${done ?? "not yet"}.`,
    "Text below was typed into the form; check it before putting anything on the site.",
    "Prices and ticks not listed still show the website's suggested value.",
    "",
    "## Changes since last reviewed",
    ...(changed.length ? changed : ["None."]),
    "",
    "## All answers",
    ...diff.fields.map(change),
    "",
    "## Photos",
    ...files.map((p) => `${photo(p)}${p.gone ? " (he removed this)" : ""}`),
  ].join("\n")}\n`;
}

export function exportIntake(folder, query = d1) {
  const dir = outsideRepo(folder);
  mkdirSync(join(dir, "photos"), { recursive: true });
  const fields = query("SELECT field, label, value FROM intake_fields ORDER BY field");
  const history = query("SELECT seq, kind, field, old, new FROM intake_history ORDER BY seq");
  const photos = query(
    "SELECT id, round, removed_at FROM intake_photos ORDER BY created_at, rowid",
  );
  const state = Object.fromEntries(
    query("SELECT key, value FROM intake_state").map((r) => [r.key, r.value]),
  );
  const diff = diffIntake({ fields, history, photos, reviewedSeq: state.reviewed_seq ?? 0 });
  const files = [];
  diff.photos.forEach((p, i) => {
    if (!UUID.test(p.id)) return;
    const data = query(`SELECT data FROM intake_photos WHERE id = '${p.id}'`)[0]?.data;
    if (!data) return;
    const round = `round-${Number(p.round)}`;
    const name = `${String(i + 1).padStart(3, "0")}-${p.id.slice(0, 8)}.jpg`;
    mkdirSync(join(dir, "photos", round), { recursive: true });
    writeFileSync(join(dir, "photos", round, name), Buffer.from(data, "base64"));
    files.push({ ...p, path: `${round}/${name}` });
  });
  const done = state.done_at ? new Date(state.done_at * 1000).toISOString() : null;
  writeFileSync(join(dir, "intake.md"), renderMarkdown(diff, files, done));
  return { dir, photos: files.length, answers: fields.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const folder = process.argv[2];
  if (!folder) {
    console.error("Usage: node scripts/export-intake.mjs <folder>");
    process.exit(2);
  }
  try {
    const r = exportIntake(folder);
    console.log(`Saved ${r.answers} answers and ${r.photos} photos to ${r.dir}`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
