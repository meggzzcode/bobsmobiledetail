#!/usr/bin/env node
/**
 * Generates staging sign-in credentials locally. Run it yourself in a private terminal:
 *   node scripts/generate-staging-credentials.mjs
 * It prints (once, never saved): an OWNER access key and a REVIEWER access key (give these to the people,
 * store them in a password manager) and the three Worker secrets to paste into `wrangler secret put`:
 * SESSION_SECRET, OWNER_KEY_HASH, REVIEWER_KEY_HASH. The keys themselves are never stored server-side.
 * Re-run and re-put the secrets to rotate: every existing session for a rotated key stops working.
 */
import { webcrypto as c } from "node:crypto";

const rand = () => Buffer.from(c.getRandomValues(new Uint8Array(32))).toString("base64url");
const enc = new TextEncoder();
const secret = rand();
const k = await c.subtle.importKey(
  "raw",
  enc.encode(secret),
  { name: "HMAC", hash: "SHA-256" },
  false,
  ["sign"],
);
const h = async (v) => Buffer.from(await c.subtle.sign("HMAC", k, enc.encode(v))).toString("hex");
const owner = rand();
const reviewer = rand();
console.log(`OWNER access key (keep private):    ${owner}`);
console.log(`REVIEWER access key (keep private): ${reviewer}\n`);
console.log("Worker secrets (wrangler secret put <NAME> -c worker/wrangler.staging.toml):");
console.log(`SESSION_SECRET=${secret}`);
console.log(`OWNER_KEY_HASH=${await h(owner)}`);
console.log(`REVIEWER_KEY_HASH=${await h(reviewer)}`);
