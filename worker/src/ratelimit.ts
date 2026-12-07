import type { Env } from "./types";

const WINDOW_SEC = 600;
/** Seconds a throttled client is told to wait (Retry-After). */
export const RATE_RETRY_AFTER_SEC = WINDOW_SEC;
const MAX_PER_WINDOW = 5;

async function hashKey(salt: string, ip: string): Promise<string> {
  const k = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(salt),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(ip)));
  return Array.from(sig.slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** True when the request is allowed. Uses the Workers rate-limit binding if configured, else D1. */
export async function allowSubmission(
  env: Env,
  ip: string | null,
  nowSec = Math.floor(Date.now() / 1000),
  opts: { scope?: string; max?: number } = {},
): Promise<boolean> {
  const who = `${opts.scope ? `${opts.scope}|` : ""}${ip ?? "unknown"}`;
  const max = opts.max ?? MAX_PER_WINDOW;
  if (env.SUBMIT_LIMITER) {
    const { success } = await env.SUBMIT_LIMITER.limit({
      key: await hashKey(env.RATE_SALT ?? "s", who),
    });
    if (!success) return false;
  }
  if (!env.RATE_SALT) {
    // The D1 fallback throttle needs a salt. A hosted Worker with NEITHER the binding nor the salt must not run
    // unthrottled (a forgotten secret would silently open the public form to floods): it refuses instead.
    // Local development and tests (no ENVIRONMENT, or "local") keep working without one.
    const hosted = env.ENVIRONMENT === "production" || env.ENVIRONMENT === "staging";
    return !hosted || !!env.SUBMIT_LIMITER; // binding (if any) already ran above
  }
  const bucket = await hashKey(env.RATE_SALT, who);
  const since = nowSec - WINDOW_SEC;
  const row = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM rate_events WHERE bucket = ? AND at > ?",
  )
    .bind(bucket, since)
    .first<{ n: number }>();
  if ((row?.n ?? 0) >= max) return false;
  await env.DB.batch([
    env.DB.prepare("INSERT INTO rate_events (bucket, at) VALUES (?, ?)").bind(bucket, nowSec),
    env.DB.prepare("DELETE FROM rate_events WHERE at < ?").bind(nowSec - 86_400),
  ]);
  return true;
}
