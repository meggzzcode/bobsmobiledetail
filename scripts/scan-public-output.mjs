#!/usr/bin/env node
/**
 * Build-artifact scan: fails when the PUBLIC static output (.output/public) contains something that must
 * only ever live in the owner-authenticated Worker or in a secret store:
 *   - the growth toolkit pack (real prospect names, addresses, phones, emails, pack markers, template text)
 *   - secret-like material (private keys, JWKs with a private part, tokens, secret variable NAMES)
 *   - secret/credential files shipped by accident
 *   - photo/video privacy and hygiene (scanMedia): no EXIF/GPS/XMP in any JPEG/PNG/WebP, no GPS tag in any
 *     MP4, every file under uploads/ is the processor's output, a manifest-listed derivative or an allowed
 *     static file (no raw originals, .heic/.mov or stray files), and per-type size caps
 * It prints WHICH rule matched in WHICH file, never the matched text.
 *
 *   npm run build:static && npm run check:public-output
 *   node scripts/scan-public-output.mjs [dir] [pack.json]
 *
 * Pack markers are derived at run time from the real pack.json, so the scan follows the pack when it changes.
 * The business's OWN phone/email are public by design and are not treated as markers (only prospects' are).
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, extname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import {
  DEFAULT_LIMITS,
  DERIVED_RE,
  STATIC_EXT,
  PUBLISHED_RASTER,
  listedDerivatives,
  loadLimits,
  readManifests,
  sha256,
} from "./publish-gate.mjs";

export const DEFAULT_DIR = ".output/public";
export const DEFAULT_PACK = "src/features/toolkit/clients/bobs-mobile-detail/pack.json";

const TEXT_EXT = /\.(html?|m?js|css|json|txt|xml|webmanifest|svg|map|md|ya?ml|toml|csv)$/i;
const MAX_BYTES = 25 * 1024 * 1024;

/** Names of secrets/variables that must never appear in anything served publicly. */
const SECRET_NAMES = [
  "VAPID_PRIVATE_JWK",
  "TURNSTILE_SECRET",
  "SESSION_SECRET",
  "OWNER_KEY_HASH",
  "REVIEWER_KEY_HASH",
  "RATE_SALT",
  "LOVABLE_API_KEY",
  "CLOUDFLARE_API_TOKEN",
  // Worker-only SQL: owner quotes and the stored pricing snapshot live in D1, never in the public bundle.
  "INSERT INTO quotes",
  "FROM quotes WHERE",
  "pricing_snapshot",
];

const SECRET_PATTERNS = [
  ["private key block", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  [
    "private JWK (EC/RSA with a private part)",
    /"kty"\s*:\s*"(?:EC|RSA)"[^}]*"(?:d|p|q|dp|dq)"\s*:\s*"[A-Za-z0-9_-]{20,}"/,
  ],
  [
    "private JWK (private part first)",
    /"(?:d|dp|dq)"\s*:\s*"[A-Za-z0-9_-]{40,}"[^}]*"kty"\s*:\s*"(?:EC|RSA)"/,
  ],
  ["GitHub token", /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|github_pat_[A-Za-z0-9_]{30,}/],
  ["API secret key (sk-...)", /\bsk-[A-Za-z0-9_-]{24,}/],
  ["AWS access key id", /\bAKIA[0-9A-Z]{16}\b/],
  ["Slack token", /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ["bearer credential", /\bBearer\s+[A-Za-z0-9._~+/-]{32,}={0,2}/],
  ["Turnstile SECRET key (0x4...)", /\b0x4[A-Za-z0-9_-]{20,}\b(?=[^]{0,40}secret)/i],
  ["Cloudflare API token variable", /CF_API_TOKEN|CLOUDFLARE_API_KEY/],
];

const SECRET_FILES = [
  /^\.env(\..+)?$/,
  /^\.dev\.vars/,
  /^\.staging-secrets/,
  /secrets?\.json$/i,
  /\.(pem|key|jwk)$/i,
  /^access-keys.*\.txt$/i,
  /^vapid/i,
];

const PACK_FILES = [/^pack\.json$/i, /toolkit.*pack/i, /prospects?\.json$/i];

const digits = (s) => String(s ?? "").replace(/\D/g, "");

/** A regexp that finds a 10-digit US phone written with ANY separators. */
function phoneRegex(d10) {
  return new RegExp(
    `(?<!\\d)\\(?${d10.slice(0, 3)}\\)?[\\s.\\-\\u00a0]{0,2}${d10.slice(3, 6)}[\\s.\\-\\u00a0]{0,2}${d10.slice(6)}(?!\\d)`,
  );
}

/** Markers that identify the private pack. Each has a label (printed) and a test (never printed). */
export function packMarkers(pack) {
  const markers = [
    {
      label: "pack marker: packId",
      test: (t) =>
        t.includes(`"packId":"${pack.packId}"`) || t.includes(`"packId": "${pack.packId}"`),
    },
  ];
  // Only the PRIVATE parts of the pack are markers: prospect identities and contact details. The shared wording
  // (templates, objections, proposal) and the schema field names legitimately ship in the sample toolkit.
  (pack.prospects ?? []).forEach((p, i) => {
    const l = `prospects[${i}]`;
    if (p.organization && p.organization.length >= 8)
      markers.push({
        label: `${l}.organization`,
        test: (t) => t.toLowerCase().includes(p.organization.toLowerCase()),
      });
    if (p.address && p.address.length >= 10)
      markers.push({
        label: `${l}.address`,
        test: (t) => t.toLowerCase().includes(p.address.toLowerCase()),
      });
    if (p.publicEmail)
      markers.push({
        label: `${l}.publicEmail`,
        test: (t) => t.toLowerCase().includes(String(p.publicEmail).toLowerCase()),
      });
    if (p.publicContactName && String(p.publicContactName).length >= 8)
      markers.push({
        label: `${l}.publicContactName`,
        test: (t) => t.includes(p.publicContactName),
      });
    if (p.website) {
      try {
        const host = new URL(p.website).host.replace(/^www\./, "");
        if (host.length >= 8)
          markers.push({
            label: `${l}.website`,
            test: (t) => t.toLowerCase().includes(host.toLowerCase()),
          });
      } catch {
        /* not a URL */
      }
    }
    const phones = new Set();
    for (const src of [p.publicPhone, p.phoneNote]) {
      for (const m of String(src ?? "").matchAll(
        /\(?\d{3}\)?[\s.\- ]{0,2}\d{3}[\s.\- ]{0,2}\d{4}/g,
      )) {
        const d = digits(m[0]);
        if (d.length === 10) phones.add(d);
      }
    }
    for (const d of phones) {
      const re = phoneRegex(d);
      markers.push({ label: `${l}.phone`, test: (t) => re.test(t) });
    }
  });
  return markers;
}

const RASTER_META = /\.(jpe?g|png|webp)$/i;
const GPS_XMP = /GPS|geo:/i;

/** Metadata findings (labels only, never contents) for a JPEG/PNG/WebP buffer. */
export function imageMetadata(buf) {
  const out = [];
  const u32 = (b, o, le) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o));
  const u16 = (b, o, le) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o));
  const exifHasGps = (tiff) => {
    try {
      const le = tiff.toString("latin1", 0, 2) === "II";
      const ifd = u32(tiff, 4, le);
      const n = u16(tiff, ifd, le);
      for (let i = 0; i < n; i++) if (u16(tiff, ifd + 2 + i * 12, le) === 0x8825) return true;
    } catch {
      /* malformed: reported as plain EXIF */
    }
    return false;
  };
  const exif = (tiff) => {
    out.push("EXIF metadata");
    if (exifHasGps(tiff)) out.push("GPS location (EXIF GPS IFD)");
  };
  const xmp = (text) => out.push(GPS_XMP.test(text) ? "XMP geo location" : "XMP metadata");
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let pos = 2;
    while (pos + 4 <= buf.length && buf[pos] === 0xff) {
      const marker = buf[pos + 1];
      if (marker === 0xda || marker === 0xd9) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        pos += 2;
        continue;
      }
      const len = buf.readUInt16BE(pos + 2);
      const seg = buf.subarray(pos + 4, pos + 2 + len);
      if (marker === 0xe1) {
        if (seg.toString("latin1", 0, 6) === "Exif\0\0") exif(seg.subarray(6));
        else if (seg.toString("latin1", 0, 28) === "http://ns.adobe.com/xap/1.0/")
          xmp(seg.toString("latin1"));
      }
      pos += 2 + len;
    }
  } else if (buf.length > 8 && buf.toString("latin1", 0, 8) === "\x89PNG\r\n\x1a\n") {
    let pos = 8;
    while (pos + 12 <= buf.length) {
      const len = buf.readUInt32BE(pos);
      const type = buf.toString("latin1", pos + 4, pos + 8);
      const data = buf.subarray(pos + 8, pos + 8 + len);
      if (type === "eXIf") exif(data);
      if (
        (type === "iTXt" || type === "tEXt") &&
        data.toString("latin1", 0, 17) === "XML:com.adobe.xmp"
      )
        xmp(data.toString("latin1"));
      if (type === "IEND") break;
      pos += 12 + len;
    }
  } else if (
    buf.length > 12 &&
    buf.toString("latin1", 0, 4) === "RIFF" &&
    buf.toString("latin1", 8, 12) === "WEBP"
  ) {
    let pos = 12;
    while (pos + 8 <= buf.length) {
      const type = buf.toString("latin1", pos, pos + 4);
      const len = buf.readUInt32LE(pos + 4);
      const data = buf.subarray(pos + 8, pos + 8 + len);
      if (type === "EXIF")
        exif(data.toString("latin1", 0, 6) === "Exif\0\0" ? data.subarray(6) : data);
      if (type === "XMP ") xmp(data.toString("latin1"));
      pos += 8 + len + (len % 2);
    }
  }
  return out;
}

/**
 * Photo/video findings for a built output directory. `root` holds the processor's src/lib manifests.
 * @returns {{ file: string, rule: string }[]}
 */
export function scanMedia({ dir = DEFAULT_DIR, root = ".", limitsPath = DEFAULT_LIMITS } = {}) {
  const limits = loadLimits(limitsPath);
  const m = readManifests(root);
  const listed = listedDerivatives(m, [...Object.keys(m.variants), ...Object.keys(m.videos)]);
  const findings = [];
  const abs = resolve(dir);
  for (const file of walk(dir)) {
    const rel = relative(abs, resolve(file)).replace(/\\/g, "/");
    const add = (rule) => findings.push({ file: rel, rule });
    const ext = extname(file).toLowerCase();
    const size = statSync(file).size;
    if (size > MAX_BYTES) add("file is over Cloudflare's 25 MiB static asset limit");
    const inUploads = rel.startsWith("uploads/");
    const url = "/" + rel;
    if (inUploads) {
      const name = basename(file);
      if (name.startsWith(".")) add("hidden file under uploads/");
      else if (DERIVED_RE.test(name)) {
        if (!listed.has(url)) add("uploads/ file is not a manifest-listed derivative");
      } else if (STATIC_EXT.has(ext)) {
        if (size > limits.staticMaxBytes) add("static file over its size cap");
      } else if (PUBLISHED_RASTER.has(ext) || ext === ".mp4") {
        if (m.state[url] !== sha256(file))
          add("uploads/ file is not the processed output (raw original or unprocessed file)");
      } else add(`uploads/ file type ${ext || "(none)"} must not be published`);
      const cap =
        ext === ".mp4"
          ? limits.video.outputMaxBytes
          : ext === ".png"
            ? limits.photo.outputMaxBytes.png
            : PUBLISHED_RASTER.has(ext)
              ? limits.photo.outputMaxBytes.jpeg
              : null;
      if (cap && size > cap) add(`file is over the public size cap (${Math.round(cap / 1024)} KB)`);
    }
    if (RASTER_META.test(file)) {
      for (const label of imageMetadata(readFileSync(file))) add(`image carries ${label}`);
    } else if (inUploads && ext === ".mp4") {
      const b = readFileSync(file);
      if (b.includes(Buffer.from([0xa9, 0x78, 0x79, 0x7a])) || b.includes("ISO6709"))
        add("video carries a GPS location tag");
    }
  }
  const seen = new Set();
  return findings.filter((f) =>
    seen.has(f.file + "|" + f.rule) ? false : seen.add(f.file + "|" + f.rule),
  );
}

function* walk(dir) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

/**
 * @param {{ dir?: string, packPath?: string }} [opts]
 * @returns {{ file: string, rule: string }[]}  findings (empty = clean). Matched text is never included.
 */
export function scanPublicOutput({
  dir = DEFAULT_DIR,
  packPath = DEFAULT_PACK,
  root = ".",
  limitsPath = DEFAULT_LIMITS,
} = {}) {
  if (!existsSync(dir)) throw new Error(`Output directory not found: ${dir} (run the build first)`);
  const markers = existsSync(packPath)
    ? packMarkers(JSON.parse(readFileSync(packPath, "utf8")))
    : [];
  const findings = [];
  const add = (file, rule) =>
    findings.push({ file: relative(resolve(dir), resolve(file)).replace(/\\/g, "/"), rule });
  for (const file of walk(dir)) {
    const name = basename(file);
    if (SECRET_FILES.some((r) => r.test(name)))
      add(file, "secret/credential file in public output");
    if (PACK_FILES.some((r) => r.test(name))) add(file, "growth pack file in public output");
    if (!TEXT_EXT.test(name)) continue;
    if (statSync(file).size > MAX_BYTES) continue;
    const text = readFileSync(file, "utf8");
    for (const m of markers) if (m.test(text)) add(file, m.label);
    for (const n of SECRET_NAMES) if (text.includes(n)) add(file, `secret variable name: ${n}`);
    for (const [label, re] of SECRET_PATTERNS)
      if (re.test(text)) add(file, `secret-like: ${label}`);
  }
  findings.push(...scanMedia({ dir, root, limitsPath }));
  // one finding per (file, rule)
  const seen = new Set();
  return findings.filter((f) =>
    seen.has(f.file + "|" + f.rule) ? false : seen.add(f.file + "|" + f.rule),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const dir = process.argv[2] ?? DEFAULT_DIR;
  const packPath = process.argv[3] ?? DEFAULT_PACK;
  let findings;
  try {
    findings = scanPublicOutput({ dir, packPath });
  } catch (e) {
    console.error(`[scan-public-output] ${e.message}`);
    process.exit(2);
  }
  if (findings.length) {
    console.error(
      `[scan-public-output] FAILED: ${findings.length} finding(s) in ${dir} (matched text is not printed):`,
    );
    for (const f of findings) console.error(`  - ${f.file}: ${f.rule}`);
    process.exit(1);
  }
  console.log(
    `[scan-public-output] OK: no growth-pack data, secret-like material, photo metadata or unprocessed uploads in ${dir}.`,
  );
}
