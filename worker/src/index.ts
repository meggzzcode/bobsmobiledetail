import { submissionEnvelopeSchema } from "../../src/shared/inquiry";
import { REF_RE } from "../../src/shared/outbound";
import { authenticateOwner, authenticateViewer } from "./auth";
import { fail, HttpError, json, originAllowed, readJson } from "./http";
import {
  audit,
  createManual,
  deleteInquiryAudited,
  exportCsv,
  findHistory,
  getInquiry,
  listInquiries,
  parseInquiry,
  partnerActivity,
  patchInquiry,
  purgeExpired,
  removeSubscription,
  retentionPolicy,
  saveSubscription,
  searchInquiries,
  setLinkCode,
  storeInquiry,
  summary,
} from "./inquiries";
import { notifyOwnerDevices, notifyOwnerEmail } from "./push";
import { allowSubmission } from "./ratelimit";
import { verifyTurnstile } from "./turnstile";
import type { Env } from "./types";

const MAX_SUBMIT_BYTES = 16 * 1024;
const REF = REF_RE;

export interface Deps {
  fetcher?: typeof fetch;
  /** Lets the runtime keep notification work alive after the response (ctx.waitUntil). */
  waitUntil?: (p: Promise<unknown>) => void;
}

export async function handle(req: Request, env: Env, deps: Deps = {}): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  try {
    if (path === "/api/inquiries" && req.method === "POST") return await submit(req, env, deps);
    if (path.startsWith("/api/owner/") || path === "/api/owner")
      return await owner(req, env, deps, path, url);
    return fail(404, "not_found", "Not found.");
  } catch (e) {
    if (e instanceof HttpError) return fail(e.status, e.code, e.message);
    // Deliberately no logging of request data; a generic error code only.
    return fail(500, "server_error", "Something went wrong.");
  }
}

async function submit(req: Request, env: Env, deps: Deps): Promise<Response> {
  if (env.SUBMISSIONS_ENABLED !== "true")
    return fail(503, "disabled", "Online requests are not enabled yet.");
  if (!originAllowed(req, env.ALLOWED_ORIGIN)) return fail(403, "origin", "Request not allowed.");
  if (
    (env.REQUIRE_ACCESS_FOR_PUBLIC === "true" || env.AUTH_MODE === "session") &&
    !(await authenticateViewer(req, env, deps.fetcher))
  )
    return fail(401, "unauthorized", "Sign-in required.");
  const ip = req.headers.get("cf-connecting-ip");
  if (!(await allowSubmission(env, ip)))
    return fail(429, "rate_limited", "Too many requests. Please try again later.");
  const raw = await readJson(req, MAX_SUBMIT_BYTES);
  const env_ = submissionEnvelopeSchema.safeParse(raw);
  if (!env_.success) return fail(400, "invalid", "The request was not valid.");
  if (!(await verifyTurnstile(env_.data.turnstileToken, env, ip, deps.fetcher)))
    return fail(403, "spam_check", "Spam check failed. Please try again.");
  const parsed = parseInquiry(env_.data.inquiry);
  if (!parsed.ok)
    return json(
      {
        ok: false,
        error: {
          code: "invalid",
          message: "Please check the highlighted fields.",
          fields: parsed.fields,
        },
      },
      422,
    );
  let stored;
  try {
    stored = await storeInquiry(env, parsed.value);
  } catch {
    return fail(503, "storage", "We couldn't save your request. Nothing was received."); // NOT a success
  }
  if (stored.conflict)
    return fail(
      409,
      "submission_conflict",
      "This request was already used. Please submit it again.",
    );
  if (!stored.duplicate) {
    // Alerts are best-effort and cannot undo the stored inquiry.
    const work = Promise.allSettled([
      notifyOwnerDevices(env, stored.id, deps.fetcher),
      notifyOwnerEmail(env, stored.id),
    ]);
    if (deps.waitUntil) deps.waitUntil(work);
    else await work;
  }
  return json({ ok: true, reference: stored.id }, stored.duplicate ? 200 : 201);
}

async function owner(
  req: Request,
  env: Env,
  deps: Deps,
  path: string,
  url: URL,
): Promise<Response> {
  const me = await authenticateOwner(req, env, deps.fetcher);
  if (!me) return fail(401, "unauthorized", "Sign in required.");
  const method = req.method;
  if (
    method !== "GET" &&
    (!originAllowed(req, env.ALLOWED_ORIGIN) || req.headers.get("x-requested-with") !== "manager")
  )
    return fail(403, "origin", "Request not allowed.");

  if (path === "/api/owner/me" && method === "GET")
    return json({ ok: true, email: me.email, retention: retentionPolicy(env) });
  if (path === "/api/owner/export.csv" && method === "GET") {
    // A cross-site page must not be able to trigger a customer-data download.
    if (req.headers.get("sec-fetch-site") === "cross-site")
      return fail(403, "origin", "Request not allowed.");
    const { csv, rows } = await exportCsv(env);
    await audit(env, "export_csv", "", `${rows} rows`);
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="bobs-inquiries-${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      },
    });
  }
  if (path === "/api/owner/summary" && method === "GET")
    return json({ ok: true, ...(await summary(env)) });
  if (path === "/api/owner/inquiries" && method === "POST") {
    // Owner-added lead or partnership. Owner authentication and the Origin / X-Requested-With checks
    // above already passed; there is deliberately no Turnstile here (the owner is signed in).
    const r = await createManual(env, await readJson(req, 8 * 1024));
    if (!r.ok)
      return json(
        {
          ok: false,
          error: {
            code: "invalid",
            message: "Please check the highlighted fields.",
            fields: r.fields,
          },
        },
        422,
      );
    return json({ ok: true, inquiry: r.inquiry }, r.duplicate ? 200 : 201);
  }
  if (path === "/api/owner/inquiries" && method === "GET") {
    const f = url.searchParams.get("filter");
    const filter = f && f !== "all" ? f : null;
    const sp = url.searchParams;
    if (sp.has("q") || sp.has("limit") || sp.has("offset") || sp.has("kind") || sp.has("origin")) {
      const num = (k: string, d: number) => {
        const n = Number(sp.get(k));
        return sp.has(k) && Number.isFinite(n) ? n : d;
      };
      const r = await searchInquiries(env, {
        filter,
        kind: sp.get("kind"),
        origin: sp.get("origin"),
        q: sp.get("q"),
        limit: num("limit", 25),
        offset: num("offset", 0),
      });
      return json({ ok: true, ...r });
    }
    return json({ ok: true, inquiries: await listInquiries(env, filter) });
  }
  const h = /^\/api\/owner\/inquiries\/([^/]+)\/history$/.exec(path);
  if (h && method === "GET") {
    const id = decodeURIComponent(h[1]!);
    if (!REF.test(id)) return fail(404, "not_found", "Not found.");
    const matches = await findHistory(env, id);
    return matches ? json({ ok: true, matches }) : fail(404, "not_found", "Not found.");
  }
  const sub = /^\/api\/owner\/inquiries\/([^/]+)\/(partner|link-code)$/.exec(path);
  if (sub) {
    const id = decodeURIComponent(sub[1]!);
    if (!REF.test(id)) return fail(404, "not_found", "Not found.");
    if (sub[2] === "partner" && method === "GET") {
      const a = await partnerActivity(env, id);
      return a ? json({ ok: true, activity: a }) : fail(404, "not_found", "Not found.");
    }
    if (sub[2] === "link-code" && (method === "POST" || method === "DELETE")) {
      const r = await setLinkCode(env, id, method === "POST" ? "generate" : "revoke");
      if (r === "invalid") return fail(400, "invalid", "Only partnerships have a quote link.");
      return r ? json({ ok: true, inquiry: r }) : fail(404, "not_found", "Not found.");
    }
  }
  const m = /^\/api\/owner\/inquiries\/([^/]+)$/.exec(path);
  if (m) {
    const id = decodeURIComponent(m[1]!);
    if (!REF.test(id)) return fail(404, "not_found", "Not found.");
    if (method === "GET") {
      const i = await getInquiry(env, id);
      return i ? json({ ok: true, inquiry: i }) : fail(404, "not_found", "Not found.");
    }
    if (method === "PATCH") {
      const r = await patchInquiry(env, id, await readJson(req, 8 * 1024));
      if (r === "invalid") return fail(400, "invalid", "The update was not valid.");
      return r ? json({ ok: true, inquiry: r }) : fail(404, "not_found", "Not found.");
    }
    if (method === "DELETE")
      return (await deleteInquiryAudited(env, id))
        ? json({ ok: true })
        : fail(404, "not_found", "Not found.");
  }
  if (path === "/api/owner/push/config" && method === "GET")
    return json({
      ok: true,
      enabled: env.PUSH_ENABLED === "true",
      publicKey: env.VAPID_PUBLIC_KEY ?? "",
    });
  if (path === "/api/owner/push/subscription") {
    if (method === "POST") {
      return (await saveSubscription(env, await readJson(req, 4 * 1024), me.email))
        ? json({ ok: true })
        : fail(400, "invalid", "The subscription was not valid.");
    }
    if (method === "DELETE") {
      const b = (await readJson(req, 4 * 1024)) as { endpoint?: unknown };
      await removeSubscription(env, b.endpoint);
      return json({ ok: true });
    }
  }
  return fail(404, "not_found", "Not found.");
}

export default {
  fetch: (req: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) =>
    handle(req, env, { waitUntil: (p) => ctx.waitUntil(p) }),
  scheduled: async (_e: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) => {
    ctx.waitUntil(purgeExpired(env));
  },
};
