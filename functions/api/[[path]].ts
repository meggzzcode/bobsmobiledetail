/**
 * Same-origin /api/* forwarder for a pages.dev hostname (no custom domain needed).
 * Forwards the UNMODIFIED request (Origin, Access JWT, client address) over a service binding to the
 * existing inquiry Worker. The Worker still does every check: Origin, Turnstile, rate limit, Access
 * JWT signature/issuer/audience/expiry, allowlist. There is no other route into the Worker
 * (workers_dev is off, no public route), so this is the only door and it is not an authorization layer.
 * If the API binding is absent (e.g. any non-staging project) every call is a 404.
 */
interface ApiEnv {
  API?: { fetch(request: Request): Promise<Response> };
}

export async function forward(request: Request, env: ApiEnv): Promise<Response> {
  if (!env.API) return new Response("Not found", { status: 404 });
  return env.API.fetch(request);
}

/** Minimal shape of a Pages Function context (avoids a workers-types dependency). */
type PagesHandler<E> = (ctx: {
  request: Request;
  env: E;
  next: () => Promise<Response>;
}) => Response | Promise<Response>;

export const onRequest: PagesHandler<ApiEnv> = (ctx) => forward(ctx.request, ctx.env);
