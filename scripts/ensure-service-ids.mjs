#!/usr/bin/env node
/**
 * Writes a permanent id into every service and extra that lacks one (and gives a DUPLICATED id's later copies a
 * new one). Existing ids are never changed. Run automatically by .github/workflows/ensure-ids.yml after the owner
 * saves in Pages CMS; safe to run by hand.  --check  only reports (exit 1 if anything would change).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { assignMissingIds, cascadeRenames, restoreLostIds } from "./lib/ids.mjs";
import { execFileSync } from "node:child_process";

export const TARGETS = [
  { file: "src/content/services.json", key: "services", prefix: "svc" },
  { file: "src/content/extras.json", key: "extras", prefix: "extra" },
];

/**
 * @param {(file: string) => string} [read]
 * @param {(file: string, data: string) => void} [write]
 * @param {boolean} [check]
 * @param {(file: string) => (string | null)} [previous] the file as it was BEFORE the save being processed (null when
 *   unknown). Used to restore
 *   an id a stale editor tab dropped, and to carry a service rename into extras/upgrades that refer to its old name.
 */
export function ensureIds(
  read = (f) => readFileSync(f, "utf8"),
  write = writeFileSync,
  check = false,
  previous = () => null,
) {
  let total = 0;
  const docs = {};
  for (const t of TARGETS) {
    let text;
    try {
      text = read(t.file);
    } catch (e) {
      if (e && e.code === "ENOENT") continue; // an optional file that does not exist yet
      throw e;
    }
    // A file that is not valid JSON must FAIL the run (visible, re-runnable), never read as "all ids present".
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      throw new Error(`${t.file} is not valid JSON, so no ids were written: ${e.message}`);
    }
    const list = Array.isArray(data[t.key])
      ? data[t.key].filter((x) => x && typeof x === "object")
      : [];
    docs[t.key] = { t, data, list, changed: 0, prev: prevList(previous, t) };
  }
  for (const d of Object.values(docs)) {
    const named = d.list.filter((x) => String(x.name ?? "").trim() || x.id);
    const restored = d.prev ? restoreLostIds(named, d.prev) : 0;
    const { assigned, repaired } = assignMissingIds(named, d.t.prefix);
    d.changed = assigned + repaired + restored;
    if (d.changed)
      console.log(
        `${d.t.file}: ${assigned} new id(s), ${repaired} repaired duplicate(s), ${restored} restored after a stale save.`,
      );
  }
  const sv = docs.services;
  const ex = docs.extras;
  const photoDocs = PHOTO_FILES.map((f) => loadPhotos(read, f)).filter(Boolean);
  if (sv?.prev) {
    const refs = cascadeRenames(
      sv.prev,
      sv.list,
      ex?.list ?? [],
      photoDocs.flatMap((d) => d.items),
    );
    if (refs) {
      console.log(`${refs} service reference(s) updated to a renamed service.`);
      sv.changed += refs;
      if (ex) ex.changed += refs;
      for (const d of photoDocs) d.dirty = true;
    }
  }
  for (const d of photoDocs) {
    if (d.dirty) {
      total++;
      if (!check) write(d.file, JSON.stringify(d.data, null, 2) + "\n");
    }
  }
  for (const d of Object.values(docs)) {
    total += d.changed;
    if (d.changed && !check) write(d.t.file, JSON.stringify(d.data, null, 2) + "\n");
  }
  return total;
}

/** Files whose items link to a service by name (gallery photos, before/after pairs). */
const PHOTO_FILES = ["src/content/gallery.json", "src/content/comparisons.json"];
function loadPhotos(read, file) {
  try {
    const data = JSON.parse(read(file));
    const items = Array.isArray(data.items)
      ? data.items.filter((x) => x && typeof x === "object")
      : [];
    return { file, data, items, dirty: false };
  } catch {
    return null; // optional here: a missing or unreadable photo file never blocks the id job
  }
}

function prevList(previous, t) {
  const text = previous(t.file);
  if (!text) return null;
  try {
    const arr = JSON.parse(text)[t.key];
    return Array.isArray(arr) ? arr.filter((x) => x && typeof x === "object") : null;
  } catch {
    return null; // an unreadable earlier version only means no continuity help
  }
}

/** The file at a git ref (the commit before the owner's save). Null when unavailable: continuity is best effort. */
export function previousFromGit(ref) {
  if (!ref || /^0+$/.test(ref) || !/^[0-9a-zA-Z._\/~^-]+$/.test(ref)) return () => null;
  return (file) => {
    try {
      return execFileSync("git", ["show", `${ref}:${file}`], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
    } catch {
      return null;
    }
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const check = process.argv.includes("--check");
  const n = ensureIds(undefined, undefined, check, previousFromGit(process.env.IDS_BEFORE_SHA));
  console.log(n ? (check ? `${n} id(s) missing.` : `Wrote ${n} id(s).`) : "All ids present.");
  if (check && n) process.exit(1);
}
