/**
 * Cloudflare Access JWT verification (RS256) with WebCrypto — no third-party auth code.
 * Access injects `Cf-Access-Jwt-Assertion`; we verify signature, issuer, audience and expiry
 * server-side on EVERY owner request. A frontend route guard is never relied on.
 * Docs: developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/
 */
import { getSession } from "./staging-auth";
import type { Env, Owner } from "./types";

interface Jwk {
  kid: string;
  kty: string;
  n: string;
  e: string;
  alg?: string;
}

let jwksCache: { at: number; team: string; keys: Jwk[] } | null = null;
const JWKS_TTL_MS = 60 * 60 * 1000;

export function _resetAuthCache() {
  jwksCache = null;
}

function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
function decodePart<T>(s: string): T {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(s))) as T;
}

async function getKeys(team: string, fetcher: typeof fetch, force = false): Promise<Jwk[]> {
  if (!force && jwksCache && jwksCache.team === team && Date.now() - jwksCache.at < JWKS_TTL_MS)
    return jwksCache.keys;
  const res = await fetcher(`https://${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error("jwks");
  const body = (await res.json()) as { keys?: Jwk[] };
  jwksCache = { at: Date.now(), team, keys: body.keys ?? [] };
  return jwksCache.keys;
}

export async function verifyAccessJwt(
  token: string,
  env: Pick<Env, "ACCESS_TEAM_DOMAIN" | "ACCESS_AUD">,
  fetcher: typeof fetch = fetch,
  nowSec: number = Math.floor(Date.now() / 1000),
): Promise<{ email: string } | null> {
  const team = env.ACCESS_TEAM_DOMAIN;
  const aud = env.ACCESS_AUD;
  if (!team || !aud) return null; // not configured => fail closed
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [h, p, s] = parts as [string, string, string];
  try {
    const header = decodePart<{ alg?: string; kid?: string }>(h);
    if (header.alg !== "RS256" || !header.kid) return null;
    let keys = await getKeys(team, fetcher);
    let jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) {
      keys = await getKeys(team, fetcher, true); // key rotation
      jwk = keys.find((k) => k.kid === header.kid);
    }
    if (!jwk) return null;
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const ok = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      b64urlToBytes(s),
      new TextEncoder().encode(`${h}.${p}`),
    );
    if (!ok) return null;
    const c = decodePart<{
      iss?: string;
      aud?: string | string[];
      exp?: number;
      nbf?: number;
      email?: string;
    }>(p);
    if (c.iss !== `https://${team}`) return null;
    const auds = Array.isArray(c.aud) ? c.aud : c.aud ? [c.aud] : [];
    if (!auds.includes(aud)) return null;
    if (typeof c.exp !== "number" || c.exp <= nowSec) return null;
    if (typeof c.nbf === "number" && c.nbf > nowSec + 30) return null;
    if (!c.email) return null;
    return { email: c.email.toLowerCase() };
  } catch {
    return null;
  }
}

/** Returns the signed-in owner or null. Fails closed when Access is not configured. */
export async function authenticateOwner(
  req: Request,
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<Owner | null> {
  if (env.AUTH_MODE === "session")
    return (await getSession(req, env)) === "owner" ? { email: "owner@staging" } : null;
  if (env.ENVIRONMENT === "local" && env.DEV_OWNER_EMAIL) return { email: env.DEV_OWNER_EMAIL };
  const token = req.headers.get("cf-access-jwt-assertion");
  if (!token) return null;
  const id = await verifyAccessJwt(token, env, fetcher);
  if (!id) return null;
  const allow = (env.OWNER_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  // Fail closed: an empty/missing allowlist admits nobody (a valid Access login alone is not enough).
  if (!allow.includes(id.email.toLowerCase())) return null;
  return { email: id.email };
}

/** Any signed-in staging role (reviewer or owner), or an allow-listed Access identity. */
export async function authenticateViewer(
  req: Request,
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  if (env.AUTH_MODE === "session") return (await getSession(req, env)) !== null;
  return (await authenticateOwner(req, env, fetcher)) !== null;
}
