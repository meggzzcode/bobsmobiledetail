import type { Env } from "./types";

export async function verifyTurnstile(
  token: string,
  env: Pick<Env, "TURNSTILE_SECRET">,
  ip: string | null,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  if (!env.TURNSTILE_SECRET || !token) return false;
  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const res = await fetcher("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
    });
    if (!res.ok) return false;
    const out = (await res.json()) as { success?: boolean };
    return out.success === true;
  } catch {
    return false; // fail closed
  }
}
