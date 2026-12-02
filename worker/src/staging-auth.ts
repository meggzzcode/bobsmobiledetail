/**
 * STAGING-ONLY sign-in (Cloudflare Access needs card billing consent, which is not authorized).
 * Two roles, each with its own random 256-bit access key (not a human-chosen password):
 *   reviewer: view the staging site, submit fictional inquiries     owner: everything + Business Manager
 * Because the keys are high-entropy random values, a single HMAC-SHA256 (WebCrypto, platform primitive, ~0 CPU)
 * is a sound verifier; a slow password KDF is only needed for guessable passwords. Only HMACs of the keys are
 * stored (as Worker secrets); the HMAC key is a separate Worker secret. Sessions are opaque random tokens
 * kept server-side in D1 (revocable); the cookie holds no data. No custom cryptography is implemented.
 */
import type { Env } from "./types";

export type Role = "reviewer" | "owner";
export const COOKIE = "__Host-bobs_session";
const TTL: Record<Role, number> = { reviewer: 12 * 3600, owner: 8 * 3600 };
const FAIL_WINDOW = 15 * 60;
const MAX_FAIL_PER_IP = 5;
const MAX_FAIL_GLOBAL = 30;

const enc = new TextEncoder();
const hex = (b: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");

export async function sha256Hex(s: string) {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}
/** HMAC-SHA256(secret, value) as hex. Shared by the credential generator script and the verifier. */
export async function hmacHex(secret: string, value: string) {
  const k = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(value)));
}
function equalHex(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const randomToken = () => {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
};

/** Which role does this key unlock? Both hashes are always compared (no early exit). */
export async function roleForKey(
  key: string,
  env: Env,
): Promise<{ role: Role; tag: string } | null> {
  const secret = env.SESSION_SECRET;
  if (!secret || secret.length < 32 || !key || key.length > 256) return null;
  const h = await hmacHex(secret, key);
  const isOwner = equalHex(h, env.OWNER_KEY_HASH ?? "-");
  const isReviewer = equalHex(h, env.REVIEWER_KEY_HASH ?? "-");
  if (isOwner) return { role: "owner", tag: h.slice(0, 12) };
  if (isReviewer) return { role: "reviewer", tag: h.slice(0, 12) };
  return null;
}

export async function loginThrottled(env: Env, ip: string | null, now: number): Promise<boolean> {
  const since = now - FAIL_WINDOW;
  const mine = `login:${await sha256Hex(`${env.SESSION_SECRET ?? ""}|${ip ?? "unknown"}`)}`;
  const q = (b: string) =>
    env.DB.prepare("SELECT COUNT(*) AS n FROM rate_events WHERE bucket = ? AND at > ?")
      .bind(b, since)
      .first<{ n: number }>();
  const [a, g] = await Promise.all([q(mine), q("login:all")]);
  return (a?.n ?? 0) >= MAX_FAIL_PER_IP || (g?.n ?? 0) >= MAX_FAIL_GLOBAL;
}
export async function recordLoginFailure(env: Env, ip: string | null, now: number) {
  const mine = `login:${await sha256Hex(`${env.SESSION_SECRET ?? ""}|${ip ?? "unknown"}`)}`;
  await env.DB.batch([
    env.DB.prepare("INSERT INTO rate_events (bucket, at) VALUES (?, ?)").bind(mine, now),
    env.DB.prepare("INSERT INTO rate_events (bucket, at) VALUES ('login:all', ?)").bind(now),
  ]);
}

export async function createSession(env: Env, role: Role, tag: string, now: number) {
  const token = randomToken();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
    env.DB.prepare(
      "INSERT INTO sessions (token_hash, role, key_tag, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
    ).bind(await sha256Hex(token), role, tag, now, now + TTL[role]),
  ]);
  return { token, maxAge: TTL[role] };
}

export const sessionCookie = (token: string, maxAge: number) =>
  `${COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
export const clearCookie = () => `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;

function cookieToken(req: Request): string | null {
  const m = (req.headers.get("cookie") ?? "").match(
    new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{43})(?:;|$)`),
  );
  return m?.[1] ?? null;
}

/** The signed-in role for this request, or null. Re-checks expiry and that the credential has not been rotated. */
export async function getSession(
  req: Request,
  env: Env,
  now = Math.floor(Date.now() / 1000),
): Promise<Role | null> {
  const t = cookieToken(req);
  if (!t) return null;
  const row = await env.DB.prepare(
    "SELECT role, key_tag, expires_at FROM sessions WHERE token_hash = ?",
  )
    .bind(await sha256Hex(t))
    .first<{ role: Role; key_tag: string; expires_at: number }>();
  if (!row || row.expires_at <= now) return null;
  const hash = row.role === "owner" ? env.OWNER_KEY_HASH : env.REVIEWER_KEY_HASH;
  if (!hash || row.key_tag !== hash.slice(0, 12)) return null; // key rotated => session revoked
  return row.role;
}

export async function destroySession(req: Request, env: Env) {
  const t = cookieToken(req);
  if (t)
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(await sha256Hex(t))
      .run();
}
export async function purgeSessions(env: Env, now = Math.floor(Date.now() / 1000)) {
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now).run();
}
