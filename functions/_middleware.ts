/**
 * STAGING GATE (Cloudflare Pages Function). Runs in front of EVERY request, static files included.
 *
 * Why it exists: Pages' "Access policy" toggle protects preview deployments only, not the project's
 * own *.pages.dev hostname. This gate makes the app itself refuse anything that does not carry a
 * valid Cloudflare Access login for an allow-listed tester, on every hostname and alias.
 *
 * Active only when the Pages project sets STAGING_GATE="true". On any other project (e.g. the final
 * production site) it is a pass-through, so it never affects production. When active it fails CLOSED:
 * missing configuration => 503, no/invalid identity => 403.
 */
import { authenticateOwner } from "../worker/src/auth";
import type { Env as WorkerEnv } from "../worker/src/types";

export interface GateEnv {
  STAGING_GATE?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  /** Comma-separated tester emails (same list as the Worker's OWNER_EMAILS). */
  OWNER_EMAILS?: string;
}

/** Public, non-sensitive files browsers fetch WITHOUT credentials (needed to install the PWA). */
export const GATE_BYPASS = [/^\/manager\/manifest\.webmanifest$/, /^\/manager\/icons\/[\w.-]+$/];

const deny = (status: number, msg: string) =>
  new Response(msg, {
    status,
    headers: { "cache-control": "no-store", "content-type": "text/plain; charset=utf-8" },
  });

export async function gate(
  request: Request,
  env: GateEnv,
  next: () => Promise<Response>,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (env.STAGING_GATE !== "true") return next();
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD || !env.OWNER_EMAILS)
    return deny(503, "Staging is not configured.");
  const { pathname } = new URL(request.url);
  if (request.method === "GET" && GATE_BYPASS.some((r) => r.test(pathname))) return next();
  const who = await authenticateOwner(request, env as unknown as WorkerEnv, fetcher);
  if (!who) return deny(403, "Access required.");
  return next();
}

/** Minimal shape of a Pages Function context (avoids a workers-types dependency). */
type PagesHandler<E> = (ctx: {
  request: Request;
  env: E;
  next: () => Promise<Response>;
}) => Response | Promise<Response>;

export const onRequest: PagesHandler<GateEnv> = (ctx) => gate(ctx.request, ctx.env, ctx.next);
