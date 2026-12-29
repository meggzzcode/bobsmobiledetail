import { line, type QuoteInquiryInput } from "../../src/shared/inquiry";
import { z } from "zod";
import { checkPreferredDate, submissionEnvelopeSchema } from "../../src/shared/inquiry";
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
import {
  INQUIRY_KINDS,
  INQUIRY_ORIGINS,
  isInquiryFilterId,
} from "../../src/shared/inquiry-filters";
import { canonicalPricing } from "./pricing";
import { checkQuotePricing } from "./quote-pricing";
import { addressMiles, signMiles, START_ADDRESS_KEY } from "./travel";
import { ownerOpportunities } from "./opportunities";
import { ownerQuotes } from "./quotes";
import {
  attachPhotos,
  createPhotoSession,
  ownerPhotos,
  photoRequest,
  type PhotoAction,
} from "./photos";
import { PHOTO_SESSION_SECONDS, PHOTO_TOKEN_RE } from "../../src/shared/photo";
import {
  findReturning,
  lookupSchema,
  ownerMembers,
  publicPlan,
  returningSchema,
  storeReturning,
} from "./members";
import { ownerReceipts, publicVisitReceipt } from "./receipts";
import { ownerReferrals, recordReferral } from "./referrals";
import { ownerNudges } from "./nudges";
import { normalizePhone } from "../../src/shared/normalize";
import { publicPricingConfig } from "../../src/shared/pricing";
import { notifyOwnerDevices, notifyOwnerEmail } from "./push";
import { allowSubmission, RATE_RETRY_AFTER_SEC } from "./ratelimit";
import { REQUIRED_SCHEMA, schemaStatus } from "./schema";
import { ownerScheduling, publicScheduling } from "./scheduling-routes";
import {
  effectiveRetention,
  getSetting,
  lastTurnstile,
  putSetting,
  recordTurnstile,
  saveRetention,
} from "./settings";
import { verifyTurnstileClass } from "./turnstile";
import type { Env } from "./types";
import { settingsUpdateSchema, type HealthDto } from "../../src/shared/settings";
import toolkitPack from "../../src/features/toolkit/clients/bobs-mobile-detail/pack.json";

const MAX_SUBMIT_BYTES = 16 * 1024;
const REF = REF_RE;

export interface Deps {
  fetcher?: typeof fetch;
  /** Lets the runtime keep notification work alive after the response (ctx.waitUntil). */
  waitUntil?: (p: Promise<unknown>) => void;
  /** Testable clock for deadline logic (defaults to the real time). */
  now?: () => Date;
}

export async function handle(req: Request, env: Env, deps: Deps = {}): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  // A malformed percent-escape in the path (e.g. /api/owner/inquiries/%E0%A4%A) is a plain not-found, never the
  // generic 500 the route handlers' decodeURIComponent would otherwise raise.
  try {
    decodeURIComponent(path);
  } catch {
    return fail(404, "not_found", "Not found.");
  }
  try {
    if (path === "/api/inquiries" && req.method === "POST") return await submit(req, env, deps);
    if (path === "/api/public/pricing" && req.method === "GET") {
      // Public by design (the same numbers the site shows). No DB access; money is stripped when prices are not shown.
      const { config, version } = canonicalPricing(env);
      return json({
        ok: true,
        pricingVersion: version,
        showPrices: config.showPrices,
        sample: config.sample,
        config: publicPricingConfig(config),
      });
    }
    if (path === "/api/returning" && req.method === "POST") return await returning(req, env, deps);
    if (path === "/api/returning/lookup" && req.method === "POST")
      return await lookup(req, env, deps);
    if (path === "/api/public/travel" && req.method === "POST") return await travel(req, env, deps);
    if (path === "/api/public/plan" && req.method === "GET") {
      const blocked = await schemaGuard(env);
      return (
        blocked ??
        (await publicPlan(env, req.headers.get("x-plan-key") ?? "", deps.now?.() ?? new Date()))
      );
    }
    if (path === "/api/public/visit" && req.method === "GET") {
      const blocked = await schemaGuard(env);
      return (
        blocked ??
        (await publicVisitReceipt(
          env,
          req.headers.get("x-visit-key") ?? "",
          deps.now?.() ?? new Date(),
        ))
      );
    }
    const photo = /^\/api\/photos(?:\/(session|list|remove))?$/.exec(path);
    if (photo && req.method === "POST")
      return await photos(req, env, deps, (photo[1] ?? "upload") as PhotoAction | "session");
    if (path.startsWith("/api/public/")) {
      const r = await publicScheduling(req, env, deps, path);
      if (r) return r;
    }
    if (path.startsWith("/api/owner/") || path === "/api/owner")
      return await owner(req, env, deps, path, url);
    return fail(404, "not_found", "Not found.");
  } catch (e) {
    if (e instanceof HttpError) return fail(e.status, e.code, e.message);
    // Deliberately no logging of request data; a generic error code only.
    return fail(500, "server_error", "Something went wrong.");
  }
}

/** Operational log line: the failure CLASS only. Never request data, never a secret, never a person. */
function logClass(code: string, detail = "") {
  console.warn(JSON.stringify({ evt: "submit_rejected", code, ...(detail ? { detail } : {}) }));
}

/** Public submission failures. Codes are a stable contract (docs/DATABASE.md "Public submission errors"). */
function reject(
  status: number,
  code: string,
  message: string,
  extra: Record<string, string> = {},
): Response {
  return fail(status, code, message, extra);
}

/** 503 for "we cannot store this right now" (database error or a database behind the Worker). */
export function unavailable(reason?: "schema_outdated" | "database_unavailable"): Response {
  return json(
    {
      ok: false,
      error: {
        code: "temporarily_unavailable",
        message:
          "We couldn't save your request right now. Nothing was received. Please try again shortly.",
        ...(reason ? { reason } : {}),
      },
    },
    503,
    { "Retry-After": "60" },
  );
}

/** Null when the database is at the version this Worker needs; otherwise the 503 to return. */
async function schemaGuard(env: Env): Promise<Response | null> {
  const s = await schemaStatus(env);
  if (s.ok) return null;
  logClass("temporarily_unavailable", s.readable ? "schema_outdated" : "database_unavailable");
  return unavailable(s.readable ? "schema_outdated" : "database_unavailable");
}

async function submit(req: Request, env: Env, deps: Deps): Promise<Response> {
  try {
    return await submitInner(req, env, deps);
  } catch (e) {
    if (e instanceof HttpError) {
      if (e.status === 400) return reject(400, "invalid_input", "The request was not valid.");
      throw e; // 413 / 415 keep their own codes
    }
    // Any other failure here (rate-limit table, storage) means we could not accept the request.
    logClass("temporarily_unavailable", "error");
    return unavailable("database_unavailable");
  }
}

const travelSchema = z
  .object({ street: line(100).min(3), city: line(60).min(1), zip: z.string().regex(/^\d{5}$/) })
  .strict();

/**
 * Miles for a customer's full address. Nothing is logged or stored. Anything inside the free distance is
 * answered as exactly that distance, so the answer says as little as possible about where the owner starts.
 */
async function travel(req: Request, env: Env, deps: Deps): Promise<Response> {
  if (env.SUBMISSIONS_ENABLED !== "true")
    return reject(503, "submissions_disabled", "Online requests are not enabled yet.");
  if (!originAllowed(req, env.ALLOWED_ORIGIN)) return fail(403, "origin", "Request not allowed.");
  if (
    (env.REQUIRE_ACCESS_FOR_PUBLIC === "true" || env.AUTH_MODE === "session") &&
    !(await authenticateViewer(req, env, deps.fetcher))
  )
    return fail(401, "unauthorized", "Sign-in required.");
  const ip = req.headers.get("cf-connecting-ip");
  if (!(await allowSubmission(env, ip, undefined, { scope: "travel", max: 10 })))
    return reject(429, "rate_limited", "Too many requests. Please try again later.", {
      "Retry-After": String(RATE_RETRY_AFTER_SEC),
    });
  const p = travelSchema.safeParse(await readJson(req, 1024));
  if (!p.success) return reject(400, "invalid_input", "Please check the address.");
  const { street, city, zip } = p.data;
  const found = await addressMiles(env, `${street}, ${city}, GA ${zip}`, deps.fetcher);
  if (found === null) return json({ ok: true, miles: null });
  const policy = canonicalPricing(env).config.travel;
  const miles = Math.max(found, policy.kind === "mileage" ? Math.ceil(policy.includedMiles) : 0);
  return json({ ok: true, miles, sig: await signMiles(env, p.data, miles) });
}

/** The miles a submission carries, only if this Worker signed them for this very address. */
async function verifiedMiles(env: Env, v: QuoteInquiryInput): Promise<number | undefined> {
  if (!v.travel) return undefined;
  const a = { street: v.street ?? "", city: v.city ?? "", zip: v.zip ?? "" };
  return (await signMiles(env, a, v.travel.miles)) === v.travel.sig ? v.travel.miles : undefined;
}

/** Per-address ceilings in one ten-minute window. A computer polls the list while its QR code is open. */
const PHOTO_LIMITS = { session: 6, upload: 20, remove: 20, list: 200 } as const;

/**
 * Booking photos: the same gate as a request (enabled, origin, sign-in on staging, rate limit, schema).
 * Starting a session also needs the spam check; the unguessable token it returns covers the uploads.
 */
async function photos(
  req: Request,
  env: Env,
  deps: Deps,
  action: PhotoAction | "session",
): Promise<Response> {
  if (env.SUBMISSIONS_ENABLED !== "true")
    return reject(503, "submissions_disabled", "Online requests are not enabled yet.");
  if (!originAllowed(req, env.ALLOWED_ORIGIN)) return fail(403, "origin", "Request not allowed.");
  if (
    (env.REQUIRE_ACCESS_FOR_PUBLIC === "true" || env.AUTH_MODE === "session") &&
    !(await authenticateViewer(req, env, deps.fetcher))
  )
    return fail(401, "unauthorized", "Sign-in required.");
  const ip = req.headers.get("cf-connecting-ip");
  const limit = { scope: `photo-${action}`, max: PHOTO_LIMITS[action] };
  if (!(await allowSubmission(env, ip, undefined, limit)))
    return reject(429, "rate_limited", "Too many tries. Please try again later.", {
      "Retry-After": String(RATE_RETRY_AFTER_SEC),
    });
  const blocked = await schemaGuard(env);
  if (blocked) return blocked;
  const nowSec = Math.floor((deps.now?.() ?? new Date()).getTime() / 1000);
  if (action !== "session") return photoRequest(req, env, action, nowSec);
  const p = z
    .object({ turnstileToken: z.string().max(4096).default("") })
    .strict()
    .safeParse(await readJson(req, 8 * 1024));
  if (!p.success) return reject(400, "invalid_input", "The request was not valid.");
  if ((await verifyTurnstileClass(p.data.turnstileToken, env, ip, deps.fetcher)) !== "ok")
    return reject(403, "verification_failed", "Spam check failed. Please try again.");
  return json(
    { ok: true, token: await createPhotoSession(env, nowSec), expiresIn: PHOTO_SESSION_SECONDS },
    201,
  );
}

/** Phone + first + last name -> last service. Same protections as the request below, with its own limits. */
async function lookup(req: Request, env: Env, deps: Deps): Promise<Response> {
  if (env.SUBMISSIONS_ENABLED !== "true")
    return reject(503, "submissions_disabled", "Online requests are not enabled yet.");
  if (!originAllowed(req, env.ALLOWED_ORIGIN)) return fail(403, "origin", "Request not allowed.");
  if (
    (env.REQUIRE_ACCESS_FOR_PUBLIC === "true" || env.AUTH_MODE === "session") &&
    !(await authenticateViewer(req, env, deps.fetcher))
  )
    return fail(401, "unauthorized", "Sign-in required.");
  const limited = () =>
    reject(429, "rate_limited", "Too many tries. Please try again later.", {
      "Retry-After": String(RATE_RETRY_AFTER_SEC),
    });
  const ip = req.headers.get("cf-connecting-ip");
  if (!(await allowSubmission(env, ip, undefined, { scope: "lookup-ip" }))) return limited();
  const blocked = await schemaGuard(env);
  if (blocked) return blocked;
  const p = lookupSchema.safeParse(await readJson(req, 4 * 1024));
  if (!p.success)
    return reject(400, "invalid_input", "Please enter your phone number, first and last name.");
  if ((await verifyTurnstileClass(p.data.turnstileToken, env, ip, deps.fetcher)) !== "ok")
    return reject(403, "verification_failed", "Spam check failed. Please try again.");
  // Guessing names against one number is limited whatever address the guesses come from.
  const phone = normalizePhone(p.data.phone);
  if (!(await allowSubmission(env, phone, undefined, { scope: "lookup-phone" }))) return limited();
  return json({ ok: true, match: await findReturning(env, p.data) });
}

/** A returning customer asks for a visit. Same protections as the quote form; the reply never varies. */
async function returning(req: Request, env: Env, deps: Deps): Promise<Response> {
  if (env.SUBMISSIONS_ENABLED !== "true")
    return reject(503, "submissions_disabled", "Online requests are not enabled yet.");
  if (!originAllowed(req, env.ALLOWED_ORIGIN)) return fail(403, "origin", "Request not allowed.");
  if (
    (env.REQUIRE_ACCESS_FOR_PUBLIC === "true" || env.AUTH_MODE === "session") &&
    !(await authenticateViewer(req, env, deps.fetcher))
  )
    return fail(401, "unauthorized", "Sign-in required.");
  const ip = req.headers.get("cf-connecting-ip");
  if (!(await allowSubmission(env, ip)))
    return reject(429, "rate_limited", "Too many requests. Please try again later.", {
      "Retry-After": String(RATE_RETRY_AFTER_SEC),
    });
  const blocked = await schemaGuard(env);
  if (blocked) return blocked;
  const p = returningSchema.safeParse(await readJson(req, 4 * 1024));
  if (!p.success) return reject(400, "invalid_input", "Please check your name and phone number.");
  if ((await verifyTurnstileClass(p.data.turnstileToken, env, ip, deps.fetcher)) !== "ok")
    return reject(403, "verification_failed", "Spam check failed. Please try again.");
  if (checkPreferredDate(p.data.date, deps.now?.() ?? new Date()))
    return reject(400, "invalid_input", "Choose a day from today onwards.");
  const stored = await storeReturning(env, p.data, (deps.now?.() ?? new Date()).toISOString());
  if (!stored) return reject(400, "invalid_input", "Please check your name and phone number.");
  if (!stored.duplicate) {
    const work = Promise.allSettled([
      notifyOwnerDevices(env, stored.id, deps.fetcher),
      notifyOwnerEmail(env, stored.id),
    ]);
    if (deps.waitUntil) deps.waitUntil(work);
    else await work;
  }
  return json({ ok: true }, 201);
}

async function submitInner(req: Request, env: Env, deps: Deps): Promise<Response> {
  if (env.SUBMISSIONS_ENABLED !== "true")
    return reject(503, "submissions_disabled", "Online requests are not enabled yet.");
  if (!originAllowed(req, env.ALLOWED_ORIGIN)) return fail(403, "origin", "Request not allowed.");
  if (
    (env.REQUIRE_ACCESS_FOR_PUBLIC === "true" || env.AUTH_MODE === "session") &&
    !(await authenticateViewer(req, env, deps.fetcher))
  )
    return fail(401, "unauthorized", "Sign-in required.");
  const ip = req.headers.get("cf-connecting-ip");
  // Abuse protection comes FIRST: rate limiting runs before any validation, spam check or storage.
  if (!(await allowSubmission(env, ip)))
    return reject(429, "rate_limited", "Too many requests. Please try again later.", {
      "Retry-After": String(RATE_RETRY_AFTER_SEC),
    });
  const blocked = await schemaGuard(env);
  if (blocked) return blocked;
  const raw = await readJson(req, MAX_SUBMIT_BYTES);
  const env_ = submissionEnvelopeSchema.safeParse(raw);
  if (!env_.success) return reject(400, "invalid_input", "The request was not valid.");
  const cls = await verifyTurnstileClass(env_.data.turnstileToken, env, ip, deps.fetcher);
  if (cls !== "ok") {
    if (cls !== "no_token") await recordTurnstile(env, cls);
    logClass("verification_failed", cls);
    return reject(403, "verification_failed", "Spam check failed. Please try again.");
  }
  await recordTurnstile(env, "ok");
  const parsed = parseInquiry(env_.data.inquiry);
  if (!parsed.ok)
    return json(
      {
        ok: false,
        error: {
          code: "invalid_input",
          message: "Please check the highlighted fields.",
          fields: parsed.fields,
        },
      },
      400,
    );
  // Pricing integrity (quote requests): recompute server-side BEFORE storing anything. A replay of an already
  // stored submission skips this, so an honest retry after a price change still returns its original reference.
  let derived;
  if (parsed.value.kind === "quote") {
    let known = false;
    try {
      known = !!(await env.DB.prepare("SELECT 1 AS x FROM inquiries WHERE submission_id = ?")
        .bind(parsed.value.submissionId)
        .first());
    } catch {
      logClass("temporarily_unavailable", "store");
      return unavailable("database_unavailable");
    }
    if (!known) {
      const chk = checkQuotePricing(
        env,
        parsed.value,
        (deps.now?.() ?? new Date()).toISOString(),
        await verifiedMiles(env, parsed.value),
      );
      if (!chk.ok && chk.kind === "invalid")
        return json(
          {
            ok: false,
            error: {
              code: "invalid_input",
              message: "Please check the highlighted fields.",
              fields: chk.fields,
            },
          },
          400,
        );
      if (!chk.ok) {
        logClass("pricing_changed");
        return json(
          {
            ok: false,
            error: {
              code: "pricing_changed",
              message: "Our prices changed. Please review the updated estimate and send again.",
            },
            pricing: chk.body,
          },
          409,
        );
      }
      derived = { serviceName: chk.serviceName, snapshot: chk.snapshot };
    }
  }
  let stored;
  try {
    stored = await storeInquiry(env, parsed.value, derived);
  } catch {
    logClass("temporarily_unavailable", "store");
    return unavailable("database_unavailable"); // NOT a success: nothing was stored
  }
  if (stored.conflict)
    // This id was already stored with DIFFERENT content (an edited resend after a lost answer). Nothing is
    // changed or created, and no reference or detail is returned: the browser recovers its own reference by
    // resending the ORIGINAL content, which the idempotent path acknowledges (see EarlierRequest).
    return reject(
      409,
      "conflict",
      "An earlier version of this request was already received. Nothing was changed.",
    );
  const photoToken = parsed.value.kind === "quote" ? parsed.value.photoToken : undefined;
  if (photoToken && PHOTO_TOKEN_RE.test(photoToken)) {
    try {
      const nowSec = Math.floor((deps.now?.() ?? new Date()).getTime() / 1000);
      await attachPhotos(env, photoToken, stored.id, nowSec);
    } catch {
      // The request IS stored, so this is still a success. A resend of the same request tries again.
      logClass("photos_not_attached");
    }
  }
  const friendCode = parsed.value.kind === "quote" ? parsed.value.friendCode : undefined;
  if (friendCode && !stored.duplicate) {
    try {
      await recordReferral(env, friendCode, stored.id, (deps.now?.() ?? new Date()).toISOString());
    } catch {
      logClass("referral_not_recorded"); // the booking itself is stored
    }
  }
  if (!stored.duplicate) {
    // Alerts are best-effort and cannot undo the stored inquiry (notify* never throw; allSettled as belt and braces).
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

  if (path === "/api/owner/me" && method === "GET") {
    const { mode, days } = await effectiveRetention(env);
    return json({ ok: true, email: me.email, retention: { mode, days } });
  }
  // The growth toolkit pack is private: it ships ONLY inside this Worker bundle (never in the public
  // static output) and is served to the authenticated owner alone. No DB access, so no schema guard.
  if (path === "/api/owner/toolkit" && method === "GET") return json(toolkitPack);
  if (path === "/api/owner/health" && method === "GET") return json(await health(env));
  // Everything below reads or writes D1: refuse cleanly while the database is behind this Worker.
  const blocked = await schemaGuard(env);
  if (blocked) return blocked;
  if (path === "/api/owner/settings") {
    if (method === "GET") return json({ ok: true, retention: await effectiveRetention(env) });
    if (method === "PUT") {
      const p = settingsUpdateSchema.safeParse(await readJson(req, 1024));
      if (!p.success) return fail(400, "invalid", "The settings were not valid.");
      const cur = await effectiveRetention(env);
      const days = p.data.retentionDays ?? (p.data.retentionMode === "days" ? cur.days : undefined);
      const retention = await saveRetention(env, p.data.retentionMode, days);
      // Audit: the policy only (a mode and a number), never any customer data.
      await audit(
        env,
        "update_settings",
        "",
        `retention=${retention.mode}${retention.mode === "days" ? `:${retention.days}` : ""}`,
      );
      return json({ ok: true, retention });
    }
  }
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
    const sp = url.searchParams;
    // An unsupported filter / type / source is a 400, never "everything" (docs/AUDIT-BACKEND.md, finding F-66).
    const f = sp.get("filter");
    if (f !== null && !isInquiryFilterId(f)) return fail(400, "invalid_filter", "Unknown filter.");
    const kindParam = sp.get("kind");
    if (
      kindParam !== null &&
      kindParam !== "all" &&
      !(INQUIRY_KINDS as readonly string[]).includes(kindParam)
    )
      return fail(400, "invalid_filter", "Unknown type.");
    const originParam = sp.get("origin");
    if (
      originParam !== null &&
      originParam !== "all" &&
      !(INQUIRY_ORIGINS as readonly string[]).includes(originParam)
    )
      return fail(400, "invalid_filter", "Unknown source.");
    const filter = f && f !== "all" ? f : null;
    if (sp.has("q") || sp.has("limit") || sp.has("offset") || sp.has("kind") || sp.has("origin")) {
      const num = (k: string, d: number) => {
        const n = Number(sp.get(k));
        return sp.has(k) && Number.isFinite(n) ? n : d;
      };
      const r = await searchInquiries(env, {
        filter,
        kind: sp.get("kind"),
        origin: sp.get("origin"),
        today: sp.get("today"),
        q: sp.get("q"),
        limit: num("limit", 25),
        offset: num("offset", 0),
      });
      return json({ ok: true, ...r });
    }
    return json({ ok: true, inquiries: await listInquiries(env, filter, sp.get("today")) });
  }
  const h = /^\/api\/owner\/inquiries\/([^/]+)\/history$/.exec(path);
  if (h && method === "GET") {
    const id = decodeURIComponent(h[1]!);
    if (!REF.test(id)) return fail(404, "not_found", "Not found.");
    const matches = await findHistory(env, id);
    return matches ? json({ ok: true, matches }) : fail(404, "not_found", "Not found.");
  }
  const ph = /^\/api\/owner\/inquiries\/([^/]+)\/photos$/.exec(path);
  if (ph && method === "GET") {
    const id = decodeURIComponent(ph[1]!);
    if (!REF.test(id)) return fail(404, "not_found", "Not found.");
    return ownerPhotos(env, id);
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
      if (r === "invalid") return fail(400, "invalid", "Only partnerships have a booking link.");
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
      if (r === "blocked")
        return fail(
          409,
          "bad_state",
          "This customer has an upcoming appointment. Complete or cancel it first.",
        );
      if (r === "needs_appointment")
        return fail(
          409,
          "needs_appointment",
          "There is no appointment on the schedule for this customer yet. Arrange one first.",
        );
      if (r === "needs_price")
        return fail(409, "needs_price", "Enter the price to mark this job complete.");
      if (r === "needs_quote")
        return fail(
          409,
          "needs_quote",
          "Record the price you gave this customer first. Price given needs a recorded price.",
        );
      return r ? json({ ok: true, inquiry: r }) : fail(404, "not_found", "Not found.");
    }
    if (method === "DELETE") {
      const done = await deleteInquiryAudited(env, id);
      if (done === "blocked")
        return fail(
          409,
          "bad_state",
          "This record still has upcoming visits or appointments. Complete or cancel them before deleting it.",
        );
      return done ? json({ ok: true }) : fail(404, "not_found", "Not found.");
    }
  }
  // Where the owner starts from: private, owner-only, never part of any public answer.
  if (path === "/api/owner/start-address") {
    if (method === "PUT") {
      const p = z
        .object({ address: line(160) })
        .strict()
        .safeParse(await readJson(req, 1024));
      if (!p.success) return fail(400, "invalid", "That address was not valid.");
      await putSetting(env, START_ADDRESS_KEY, p.data.address);
    } else if (method !== "GET") return fail(404, "not_found", "Not found.");
    return json({ ok: true, address: (await getSetting(env, START_ADDRESS_KEY)) ?? "" });
  }
  if (path === "/api/owner/travel-miles" && method === "POST") {
    const p = z
      .object({ address: line(200).min(5) })
      .strict()
      .safeParse(await readJson(req, 1024));
    if (!p.success) return fail(400, "invalid", "That address was not valid.");
    return json({
      ok: true,
      miles: await addressMiles(env, p.data.address, deps.fetcher),
      start: (await getSetting(env, START_ADDRESS_KEY)) ?? "",
    });
  }
  if (path === "/api/owner/push/test" && method === "POST") {
    const sent = await notifyOwnerDevices(env, "TEST", deps.fetcher);
    return json({ ok: true, ...sent });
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
  const member = await ownerMembers(req, env, path, deps.now?.() ?? new Date());
  if (member) return member;
  const receipt = await ownerReceipts(req, env, path, deps.now?.() ?? new Date());
  if (receipt) return receipt;
  const referral = await ownerReferrals(req, env, path);
  if (referral) return referral;
  const nudge = await ownerNudges(req, env, path, deps.now?.() ?? new Date());
  if (nudge) return nudge;
  const q = await ownerQuotes(req, env, deps, path);
  if (q) return q;
  const sched = await ownerScheduling(req, env, deps, path, url);
  if (sched) return sched;
  const opp = await ownerOpportunities(req, env, deps, path, url);
  if (opp) return opp;
  return fail(404, "not_found", "Not found.");
}

/**
 * Owner health report. Reports presence/state only: NEVER a secret value, length, prefix or hash.
 * "configured" means a value is present, not that it is correct (see `notes`).
 */
async function health(env: Env): Promise<HealthDto> {
  let database: "ok" | "error" = "ok";
  try {
    await env.DB.prepare("SELECT 1 AS ok").first();
  } catch {
    database = "error";
  }
  const s = database === "ok" ? await schemaStatus(env, true) : null;
  const last = database === "ok" ? await lastTurnstile(env) : null;
  const authMode =
    env.AUTH_MODE === "session"
      ? "session"
      : env.ENVIRONMENT === "local" && env.DEV_OWNER_EMAIL
        ? "local-dev"
        : "access";
  return {
    ok: true,
    checks: {
      database,
      schema: {
        version: s?.version ?? 0,
        required: REQUIRED_SCHEMA,
        ok: s?.ok ?? false,
      },
      turnstileSecret: env.TURNSTILE_SECRET ? "configured" : "missing",
      turnstileVerify: !last ? "not-tested" : last.class === "ok" ? "last-ok" : "last-failed",
      turnstileLast: last ? { class: last.class, at: last.at } : null,
      submissionsEnabled: env.SUBMISSIONS_ENABLED === "true",
      pushEnabled: env.PUSH_ENABLED === "true",
      pushConfigured: {
        vapidPublic: !!env.VAPID_PUBLIC_KEY,
        vapidPrivate: !!env.VAPID_PRIVATE_JWK,
        subject: !!env.VAPID_SUBJECT,
      },
      authMode,
      retention: await effectiveRetention(env),
    },
    notes: [
      '"configured" only means a value is present in the Worker. It does not prove the value is correct or accepted by the provider.',
      'Turnstile "last-ok" is the outcome of the most recent real visitor submission; "not-tested" means no submission has been checked since the setting was introduced.',
      "Push settings show presence only. Delivery is proven by enrolling a device and submitting a test inquiry (see docs/NOTIFICATIONS.md).",
    ],
  };
}

export default {
  fetch: (req: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) =>
    handle(req, env, { waitUntil: (p) => ctx.waitUntil(p) }),
  scheduled: async (_e: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) => {
    ctx.waitUntil(purgeExpired(env));
  },
};
