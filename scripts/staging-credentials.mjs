/** Local credential generation (WebCrypto). Returns raw keys + the Worker secret values. Never log the result. */
import { webcrypto as c } from "node:crypto";

const rand = () => Buffer.from(c.getRandomValues(new Uint8Array(32))).toString("base64url");
export async function generateStagingCredentials() {
  const enc = new TextEncoder();
  const sessionSecret = rand();
  const k = await c.subtle.importKey(
    "raw",
    enc.encode(sessionSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const h = async (v) => Buffer.from(await c.subtle.sign("HMAC", k, enc.encode(v))).toString("hex");
  const ownerKey = rand();
  const reviewerKey = rand();
  return {
    ownerKey,
    reviewerKey,
    secrets: {
      SESSION_SECRET: sessionSecret,
      OWNER_KEY_HASH: await h(ownerKey),
      REVIEWER_KEY_HASH: await h(reviewerKey),
      RATE_SALT: rand(),
    },
  };
}
