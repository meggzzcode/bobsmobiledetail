#!/usr/bin/env node
/** Writes a permanent id into any service that lacks one (derived from its name, de-duplicated).
 *  Run by the web helper (or CI) after the owner adds a service:  node scripts/ensure-service-ids.mjs */
import { readFileSync, writeFileSync } from "node:fs";
const FILE = "src/content/services.json";
const slug = (n) =>
  n
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
const data = JSON.parse(readFileSync(FILE, "utf8"));
const used = new Set(data.services.map((s) => s.id?.trim()).filter(Boolean));
let changed = 0;
for (const s of data.services) {
  if (s.id?.trim()) continue;
  const base = slug(s.name ?? "") || "service";
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
  used.add(id);
  s.id = id;
  changed++;
}
if (changed) writeFileSync(FILE, JSON.stringify(data, null, 2) + "\n");
console.log(changed ? `Wrote ${changed} new service id(s).` : "All services already have ids.");
