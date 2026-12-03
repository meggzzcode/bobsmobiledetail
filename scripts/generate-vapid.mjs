#!/usr/bin/env node
/**
 * Generates a Web Push (VAPID) key pair for ONE environment, locally, with Node's built-in WebCrypto.
 * Run it once for staging and once, separately, for production: never share keys between environments.
 *
 *   node scripts/generate-vapid.mjs
 *
 * Prints, to THIS terminal only:
 *   VAPID_PUBLIC_KEY   (not secret)   base64url of the 65-byte uncompressed P-256 point
 *                                     -> Worker variable (Cloudflare dashboard > Worker > Settings > Variables)
 *   VAPID_PRIVATE_JWK  (SECRET)       one-line JSON Web Key
 *                                     -> Worker SECRET with exactly that name
 * Then set VAPID_SUBJECT (a mailto: address you control) and PUSH_ENABLED="true" as variables.
 * See docs/NOTIFICATIONS.md for the browser-only procedure.
 *
 * Safety: nothing is written to disk by this script. It refuses to print into a pipe or a file
 * (`> keys.txt`) unless you pass --stdout deliberately, so the private key is not left lying around by accident.
 * Do not paste the private value into chat, tickets or the repository.
 */
import { webcrypto as crypto } from "node:crypto";

if (!process.stdout.isTTY && !process.argv.includes("--stdout")) {
  console.error(
    "Refusing to print a private key into a pipe or file. Run it directly in a terminal (or pass --stdout if you really mean it).",
  );
  process.exit(2);
}

const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
  "sign",
  "verify",
]);
const publicKey = Buffer.from(await crypto.subtle.exportKey("raw", kp.publicKey)).toString(
  "base64url",
);
const jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
console.log(`VAPID_PUBLIC_KEY=${publicKey}\n`);
console.log(
  "VAPID_PRIVATE_JWK (SECRET: paste it as the value of a Worker secret named VAPID_PRIVATE_JWK):",
);
console.log(JSON.stringify(jwk));
