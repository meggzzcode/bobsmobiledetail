#!/usr/bin/env node
/**
 * Report-only scan for "AI slop" tells in client-editable copy and prerendered pages.
 * Heuristic: a hit means "read this", not "this is wrong". Exit code is always 0 unless --strict is passed.
 *
 *   node scripts/slop-scan.mjs                 # scans src/content/*.json and .output/public/**\/*.html if present
 *   node scripts/slop-scan.mjs path/to/dir     # scans extra .html/.json/.md/.tsx files under a directory
 *   node scripts/slop-scan.mjs --strict        # exit 1 when any hit is found
 */
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, extname, relative } from "node:path";

const args = process.argv.slice(2);
const strict = args.includes("--strict");
const extra = args.filter((a) => !a.startsWith("--"));
const root = process.cwd();

const PHRASES = [
  "welcome to",
  "in today's fast-paced",
  "we pride ourselves",
  "your trusted partner",
  "look no further",
  "take it to the next level",
  "elevate your",
  "seamless",
  "unlock",
  "unparalleled",
  "state-of-the-art",
  "cutting-edge",
  "world-class",
  "second to none",
  "tailored solutions",
  "one-stop shop",
  "game-changer",
  "revolutionize",
  "delve",
  "dive in",
  "journey",
  "passion for excellence",
  "best in class",
  "top-notch",
  "above and beyond",
  "peace of mind",
  "no job too big or small",
  "lorem ipsum",
  "your company",
  "click here",
];
const PATTERNS = [
  [/not just [^.!?]{3,60}, but /gi, "'not just X, but Y' construction"],
  [/\b(\w+), (\w+),? and (\w+)\b[^.]{0,3}\./g, "rule-of-three list (check it is specific)"],
  [/!{1}(?=\s|$)/g, "exclamation mark (fine in an acknowledgement, suspect in marketing copy)"],
  [/\u2014/g, "em dash (check it reads naturally)"],
  [
    /\bperfect\b|\bflawless\b|\bguarantee[ds]?\b/gi,
    "absolute or guarantee claim (needs owner proof)",
  ],
  [
    /\b\d{1,3}(,\d{3})*\+? (happy )?(customers|clients|cars|vehicles|reviews)\b/gi,
    "count claim (needs owner-supplied number)",
  ],
  [/\b(5|4\.\d)[- ]star\b/gi, "rating claim (needs a real, dated source)"],
];

const files = [];
function walk(dir, exts) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".git" || name === "worktrees") continue;
    // Owner-only and staging pages are not public marketing copy.
    if (name === "manager" || name === "staging") continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, exts);
    else if (exts.includes(extname(p))) files.push(p);
  }
}
walk(join(root, "src/content"), [".json"]);
walk(join(root, ".output/public"), [".html"]);
for (const d of extra) walk(join(root, d), [".html", ".json", ".md", ".tsx"]);

/** Visible text only: strip tags, scripts and styles from HTML; JSON string values only. */
function textOf(file, raw) {
  if (file.endsWith(".html")) {
    return raw
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ");
  }
  if (file.endsWith(".json")) {
    const out = [];
    try {
      JSON.parse(raw, (_k, v) => {
        if (typeof v === "string" && /\s/.test(v) && !v.startsWith("/")) out.push(v);
        return v;
      });
    } catch {
      return raw;
    }
    return out.join("\n");
  }
  return raw;
}

let hits = 0;
const byFile = new Map();
for (const f of files) {
  const text = textOf(f, readFileSync(f, "utf8")).replace(/\s+/g, " ");
  const lower = text.toLowerCase();
  const found = [];
  for (const ph of PHRASES) {
    let i = lower.indexOf(ph);
    while (i !== -1) {
      found.push(`phrase "${ph}": ...${text.slice(Math.max(0, i - 30), i + ph.length + 40)}...`);
      i = lower.indexOf(ph, i + ph.length);
    }
  }
  for (const [re, label] of PATTERNS) {
    for (const m of text.matchAll(re))
      found.push(
        `${label}: ...${text.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30)}...`,
      );
  }
  if (found.length) {
    byFile.set(relative(root, f), found);
    hits += found.length;
  }
}

console.log(`slop-scan: ${files.length} files, ${hits} hits (heuristic; read each in context)`);
for (const [f, found] of byFile) {
  console.log(`\n${f}  (${found.length})`);
  for (const l of found.slice(0, 12)) console.log("  - " + l);
  if (found.length > 12) console.log(`  ... ${found.length - 12} more`);
}
process.exit(strict && hits ? 1 : 0);
