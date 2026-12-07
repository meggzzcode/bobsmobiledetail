#!/usr/bin/env node
/**
 * Writes a permanent id into every service and extra that lacks one (and gives a DUPLICATED id's later copies a
 * new one). Existing ids are never changed. Run automatically by .github/workflows/ensure-ids.yml after the owner
 * saves in Pages CMS; safe to run by hand.  --check  only reports (exit 1 if anything would change).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { assignMissingIds } from "./lib/ids.mjs";

export const TARGETS = [
  { file: "src/content/services.json", key: "services", prefix: "svc" },
  { file: "src/content/extras.json", key: "extras", prefix: "extra" },
];

export function ensureIds(
  read = (f) => readFileSync(f, "utf8"),
  write = writeFileSync,
  check = false,
) {
  let total = 0;
  for (const t of TARGETS) {
    let data;
    let text;
    try {
      text = read(t.file);
    } catch (e) {
      if (e && e.code === "ENOENT") continue; // an optional file that does not exist yet
      throw e;
    }
    // A file that is not valid JSON must FAIL the run (visible, re-runnable), never read as "all ids present".
    try {
      data = JSON.parse(text);
    } catch (e) {
      throw new Error(`${t.file} is not valid JSON, so no ids were written: ${e.message}`);
    }
    const list = Array.isArray(data[t.key])
      ? data[t.key].filter((x) => x && typeof x === "object")
      : [];
    const { assigned, repaired } = assignMissingIds(
      list.filter((x) => String(x.name ?? "").trim() || x.id),
      t.prefix,
    );
    const n = assigned + repaired;
    total += n;
    if (n && !check) write(t.file, JSON.stringify(data, null, 2) + "\n");
    if (n) console.log(`${t.file}: ${assigned} new id(s), ${repaired} repaired duplicate(s).`);
  }
  return total;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const check = process.argv.includes("--check");
  const n = ensureIds(undefined, undefined, check);
  console.log(n ? (check ? `${n} id(s) missing.` : `Wrote ${n} id(s).`) : "All ids present.");
  if (check && n) process.exit(1);
}
