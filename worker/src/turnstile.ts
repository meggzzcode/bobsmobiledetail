import type { TurnstileClass } from "./settings";
import type { Env } from "./types";

const URL_ = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Verifies a Turnstile token and says WHICH KIND of outcome it was (never the token, never the secret).
 * Fails closed: anything other than an explicit success is a rejection.
 */
export async function verifyTurnstileClass(
  token: string,
  env: Pick<Env, "TURNSTILE_SECRET">,
  ip: string | null,
  fetcher: typeof fetch = fetch,
): Promise<TurnstileClass> {
  if (!env.TURNSTILE_SECRET) return "secret_missing";
  if (!token) return "no_token";
  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const res = await fetcher(URL_, { method: "POST", body });
    if (!res.ok) return "unreachable";
    const out = (await res.json()) as { success?: boolean; "error-codes"?: unknown };
    if (out.success === true) return "ok";
    const codes = Array.isArray(out["error-codes"]) ? out["error-codes"].map(String) : [];
    if (codes.some((c) => c === "missing-input-secret" || c === "invalid-input-secret"))
      return "secret_rejected";
    return "token_rejected";
  } catch {
    return "unreachable"; // fail closed
  }
}

export async function verifyTurnstile(
  token: string,
  env: Pick<Env, "TURNSTILE_SECRET">,
  ip: string | null,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  return (await verifyTurnstileClass(token, env, ip, fetcher)) === "ok";
}
