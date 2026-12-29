#!/usr/bin/env node
/**
 * PUBLISH GATE: decides, at the start of every site build, which files in public/uploads may be published.
 *
 * Why: Pages CMS commits the owner's ORIGINAL photos/videos straight to the auto-deployed branch, and the
 * GitHub Action (scripts/process-uploads.py) only cleans them up afterwards. Without this gate the first
 * deployment could publish an unprocessed original (GPS, wrong rotation, 12 MB). The gate does not depend on
 * the Action's timing: a file is publishable only if it IS the processor's output, byte for byte.
 *
 *   node scripts/publish-gate.mjs                 write src/lib/media-publishable.generated.json
 *   node scripts/publish-gate.mjs --filter <dir>  also remove every non-publishable file from <dir>/uploads
 *
 * Rules (src = src/lib/*.json written by the processor; files = public/uploads/**):
 *   publishable  a raster (.jpg .jpeg .png .webp) or .mp4 whose sha256 equals media-state.json, that is not in
 *                media-report.json "rejected", that fits the size caps in media-limits.json, and whose derivatives
 *                (image-variants.json widths, video-manifest.json poster) exist on disk.
 *   static       .svg and .ico are never touched by the processor, so they pass through (an SVG that contains
 *                script, event handlers or javascript: is rejected, and so is one over staticMaxBytes).
 *   pending      a media file that is present but not (yet) the processed output: raw original, replaced file,
 *                .heic/.mov/.m4v/.webm waiting for conversion, missing derivatives. Withheld until the Action commits.
 *   rejected     the processor refused it (too long, corrupt, unsupported type, ...) or it breaks a cap. Withheld.
 *   derivatives  -NNNw.webp / -poster.webp are not listed; they ship only when a publishable manifest entry names them.
 * Anything else (dotfiles, unknown extensions) never ships. Bad media is withheld, never a build failure.
 *
 * Contract with site code: src/lib/media-publishable.generated.json is gitignored. Absent, or `publishable: null`
 * = gate inactive (dev, tests). Present with an array = ONLY those paths are publishable.
 */
import { resolveAppEnv } from "./app-env.mjs";
import { createHash } from "node:crypto";
import {
  existsSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
  rmdirSync,
} from "node:fs";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_LIMITS = join(HERE, "media-limits.json");
export const GATE_FILE = "src/lib/media-publishable.generated.json";
/** Raster formats the processor emits as-is. */
export const PUBLISHED_RASTER = new Set([".jpg", ".jpeg", ".png", ".webp"]);
/** Formats the processor converts (HEIC to JPG, MOV to MP4, ...): never published as they arrive. */
export const CONVERTED_EXT = new Set([".heic", ".heif", ".mov", ".m4v", ".webm"]);
export const STATIC_EXT = new Set([".svg", ".ico"]);
export const DERIVED_RE = /-(\d+)w\.webp$|-poster\.webp$/i;
const UNSAFE_SVG = /<script|\son[a-z]+\s*=|javascript:|<foreignObject|<iframe|<!ENTITY/i;

export function loadLimits(path = DEFAULT_LIMITS) {
  return JSON.parse(readFileSync(path, "utf8"));
}

export const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

function* walk(dir) {
  if (!existsSync(dir)) return;
  for (const e of readdirSync(dir).sort()) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

const stripExt = (url) => url.slice(0, url.length - extname(url).length);

/** Manifests the processor writes (all may be empty). */
export function readManifests(root) {
  const lib = join(root, "src", "lib");
  return {
    state: readJson(join(lib, "media-state.json"), {}),
    variants: readJson(join(lib, "image-variants.json"), {}),
    videos: readJson(join(lib, "video-manifest.json"), {}),
    report: readJson(join(lib, "media-report.json"), {}).rejected ?? [],
  };
}

/** Derivative URLs named by manifest entries of PUBLISHABLE parents only. */
export function listedDerivatives(manifests, publishable) {
  const out = new Set();
  for (const url of publishable) {
    for (const n of manifests.variants[url]?.v ?? []) out.add(`${stripExt(url)}-${n}w.webp`);
    const poster = manifests.videos[url]?.poster;
    if (typeof poster === "string") out.add(poster);
  }
  return out;
}

/** @returns {{generatedAt:string, publishable:string[], pending:string[], rejected:{path:string,reason:string}[]}} */
export function computeGate({ root = ".", limitsPath = DEFAULT_LIMITS } = {}) {
  const limits = loadLimits(limitsPath);
  const m = readManifests(root);
  const publicDir = join(root, "public");
  const publishable = [];
  const pending = [];
  const rejected = [];
  const reports = new Map(m.report.filter((e) => e && e.path).map((e) => [e.path, e]));

  for (const file of walk(join(publicDir, "uploads"))) {
    const url = "/" + relative(publicDir, file).split("\\").join("/");
    const name = basename(file);
    if (name.startsWith(".")) continue; // dotfiles never ship
    if (DERIVED_RE.test(name)) continue; // judged through their parent's manifest entry
    const ext = extname(name).toLowerCase();
    const size = statSync(file).size;
    const reject = (reason) => rejected.push({ path: url, reason });

    if (STATIC_EXT.has(ext)) {
      if (size > limits.staticMaxBytes) reject("This file is too big to publish.");
      else if (ext === ".svg" && UNSAFE_SVG.test(readFileSync(file, "utf8")))
        reject("This SVG contains scripts, so it is not published. Upload a PNG or JPG instead.");
      else publishable.push(url);
      continue;
    }
    const isMedia = PUBLISHED_RASTER.has(ext) || CONVERTED_EXT.has(ext) || ext === ".mp4";
    if (!isMedia) {
      reject(
        reports.get(url)?.reason ??
          `This file type (${ext || "no extension"}) is not supported, so it is not shown on the website.`,
      );
      continue;
    }
    const digest = sha256(file);
    const rep = reports.get(url);
    if (rep && (!rep.sha || rep.sha === digest)) {
      reject(rep.reason ?? "This file could not be used.");
      continue;
    }
    if (CONVERTED_EXT.has(ext) || m.state[url] !== digest) {
      pending.push(url);
      continue;
    }
    // it is the processor's output: check caps and derivatives
    if (ext === ".mp4") {
      const v = m.videos[url];
      if (!v || typeof v.poster !== "string" || !existsSync(join(publicDir, v.poster))) {
        pending.push(url);
      } else if (size > limits.video.outputMaxBytes) {
        reject("This video is too big for the website.");
      } else publishable.push(url);
    } else {
      const entry = m.variants[url];
      const kind = ext === ".png" ? "png" : ext === ".webp" ? "webp" : "jpeg";
      if (
        !entry ||
        !(entry.v ?? []).every((n) => existsSync(join(publicDir, `${stripExt(url)}-${n}w.webp`)))
      )
        pending.push(url);
      else if (size > limits.photo.outputMaxBytes[kind])
        reject("This photo is too big for the website.");
      else publishable.push(url);
    }
  }
  return { generatedAt: new Date().toISOString(), publishable, pending, rejected };
}

export function writeGate(gate, root = ".") {
  writeFileSync(join(root, GATE_FILE), JSON.stringify(gate, null, 2) + "\n");
}

/**
 * Remove from <outDir>/uploads everything that is not publishable, a manifest-listed derivative of a publishable
 * file, or (for rasters/videos) no longer byte-identical to the processed file. Returns what was removed.
 * Static copy of public/ is the only way files get here, so this is the last line of defence.
 */
export function filterOutput({ outDir, gate, root = ".", limitsPath = DEFAULT_LIMITS }) {
  if (!Array.isArray(gate?.publishable))
    throw new Error("publish gate is not active (no publishable list)");
  void limitsPath;
  const m = readManifests(root);
  const allowed = new Set(gate.publishable);
  const derived = listedDerivatives(m, gate.publishable);
  const removed = [];
  let kept = 0;
  const uploadsDir = join(outDir, "uploads");
  for (const file of walk(uploadsDir)) {
    const url = "/uploads/" + relative(uploadsDir, file).split("\\").join("/");
    let reason = null;
    if (derived.has(url)) reason = null;
    else if (!allowed.has(url)) reason = "not publishable";
    else if (!STATIC_EXT.has(extname(url).toLowerCase()) && m.state[url] !== sha256(file))
      reason = "differs from the processed file";
    if (reason) {
      rmSync(file);
      removed.push({ path: url, reason });
    } else kept++;
  }
  // prune empty directories
  const prune = (dir) => {
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir)) {
      const p = join(dir, e);
      if (statSync(p).isDirectory()) prune(p);
    }
    if (dir !== uploadsDir && readdirSync(dir).length === 0) rmdirSync(dir);
  };
  prune(uploadsDir);
  return { removed, kept };
}

/** Deletes the review-only photos (public/review-photos) from a production build's output. */
export function removeReviewPhotos(outDir) {
  rmSync(join(outDir, "review-photos"), { recursive: true, force: true });
}

export function readGate(root = ".") {
  return readJson(join(root, GATE_FILE), null);
}

function main(argv) {
  const arg = (name) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const root = resolve(arg("--root") ?? ".");
  const limitsPath = arg("--limits") ?? DEFAULT_LIMITS;
  const filterDir = arg("--filter");
  let gate = computeGate({ root, limitsPath });
  writeGate(gate, root);
  console.log(
    `[publish-gate] ${gate.publishable.length} publishable, ${gate.pending.length} pending, ${gate.rejected.length} rejected.`,
  );
  for (const p of gate.pending) console.log(`[publish-gate] withheld (not processed yet): ${p}`);
  for (const r of gate.rejected)
    console.log(`[publish-gate] withheld (rejected): ${r.path} - ${r.reason}`);
  if (filterDir !== undefined) {
    const out = resolve(root, filterDir);
    if (!existsSync(out)) {
      console.log(`[publish-gate] ${filterDir} does not exist yet; nothing to filter.`);
      return;
    }
    gate = readGate(root) ?? gate;
    if (resolveAppEnv(process.env.VITE_APP_ENV, process.env.VITE_DEMO_MODE) === "production")
      removeReviewPhotos(out);
    const res = filterOutput({ outDir: out, gate, root, limitsPath });
    for (const r of res.removed)
      console.log(`[publish-gate] removed from output: ${r.path} (${r.reason})`);
    console.log(`[publish-gate] output filtered: ${res.kept} kept, ${res.removed.length} removed.`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(`[publish-gate] internal error: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  }
}
