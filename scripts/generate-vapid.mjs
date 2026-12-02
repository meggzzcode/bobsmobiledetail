#!/usr/bin/env node
/**
 * Generates a Web Push (VAPID) key pair for ONE environment. Run it once for staging and once,
 * separately, for production — never share keys between environments.
 *   node scripts/generate-vapid.mjs
 * Prints:
 *   VAPID_PUBLIC_KEY   (not secret)  -> wrangler.toml [vars]
 *   VAPID_PRIVATE_JWK  (SECRET)      -> `wrangler secret put VAPID_PRIVATE_JWK`  (paste the JSON)
 * Nothing is written to disk. Do not commit or paste the private value anywhere else.
 */
import { webcrypto as crypto } from "node:crypto";

const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
  "sign",
  "verify",
]);
const raw = Buffer.from(await crypto.subtle.exportKey("raw", kp.publicKey)).toString("base64url");
const jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
console.log(`VAPID_PUBLIC_KEY=${raw}\n`);
console.log("VAPID_PRIVATE_JWK (secret — paste into `wrangler secret put VAPID_PRIVATE_JWK`):");
console.log(JSON.stringify(jwk));
