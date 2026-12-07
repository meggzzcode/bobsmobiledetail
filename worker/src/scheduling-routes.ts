/**
 * HTTP layer for scheduling. Owner routes run AFTER index.ts has authenticated the owner (a staging
 * reviewer session is not an owner and never gets here), checked Origin / X-Requested-With on writes and
 * passed the schema guard. Public routes authenticate nobody and apply the same gates as POST /api/inquiries.
 *
 * Error body: { ok:false, code, message, error:{code,message} } (the nested copy matches the older routes).
 */
import type { ZodType } from "zod";
import {
  blockSchema,
  communityPatchSchema,
  communityServiceSchema,
  completeSchema,
  manualReservationSchema,
  moveSchema,
  privateAppointmentSchema,
  privatePatchSchema,
  residentRequestSchema,
  statusTokenSchema,
  visitCreateSchema,
  visitPatchSchema,
  visitPreviewSchema,
} from "../../src/shared/scheduling-input";
import { isRealIsoDate } from "../../src/shared/inquiry";
import type { SchedulingErrorCode } from "../../src/shared/scheduling-types";
import { authenticateViewer } from "./auth";
import {
  activateCommunity,
  getCommunityService,
  getCommunitySettings,
  getPublicCommunity,
  getPublicVisit,
  saveCommunityService,
  saveCommunitySettings,
  statusByToken,
  visitForRequest,
} from "./community";
import { HttpError, json, originAllowed, readJson } from "./http";
import { audit } from "./inquiries";
import { allowSubmission, RATE_RETRY_AFTER_SEC } from "./ratelimit";
import {
  bookSlot,
  cancelAppointment,
  cancelVisit,
  closeVisit,
  completeAppointment,
  confirmVisit,
  createBlock,
  createPrivate,
  createVisit,
  ERROR_STATUS,
  expireDueVisits,
  getSchedule,
  getVisit,
  listVisits,
  moveAppointment,
  previewVisit,
  SchedError,
  toAppointment,
  updatePrivate,
  updateVisit,
  getAppointmentRow,
  getVisitRow,
  visitService,
} from "./scheduling";
import { schemaStatus } from "./schema";
import { recordTurnstile } from "./settings";
import { verifyTurnstileClass } from "./turnstile";
import type { Env } from "./types";

export interface SchedDeps {
  fetcher?: typeof fetch | undefined;
  now?: (() => Date) | undefined;
}

const MAX_BODY = 8 * 1024;
const PUBLIC_HEADERS = { "X-Robots-Tag": "noindex, nofollow" };

export function sfail(
  code: SchedulingErrorCode | string,
  message: string,
  status?: number,
  extra: Record<string, string> = {},
  body: Record<string, unknown> = {},
): Response {
  const st = status ?? ERROR_STATUS[code as SchedulingErrorCode] ?? 400;
  return json({ ok: false, code, message, error: { code, message }, ...body }, st, extra);
}

const nowIso = (d: SchedDeps) => (d.now ? d.now() : new Date()).toISOString();

async function body<T>(req: Request, schema: ZodType<T>): Promise<T> {
  const raw = await readJson(req, MAX_BODY);
  const p = schema.safeParse(raw);
  if (!p.success) {
    const fields = [...new Set(p.error.issues.map((i) => String(i.path[0] ?? "request")))];
    throw new SchedError("invalid", "Please check the highlighted fields.", fields);
  }
  return p.data;
}

/** Maps domain/HTTP errors to responses. `conflicts` doubles as the field list for `invalid`. */
function handleError(e: unknown, headers: Record<string, string> = {}): Response {
  if (e instanceof SchedError) {
    const extra: Record<string, unknown> =
      e.code === "invalid"
        ? { fields: e.conflicts }
        : e.conflicts.length
          ? { conflicts: e.conflicts }
          : {};
    return sfail(e.code, e.message, e.status, headers, extra);
  }
  if (e instanceof HttpError) {
    const code = e.status === 413 || e.status === 415 || e.status === 400 ? "invalid" : e.code;
    return sfail(
      code,
      e.status === 413 ? "Request is too large." : "The request was not valid.",
      e.status,
      headers,
    );
  }
  throw e;
}

const ID = {
  appt: /^A-[A-Z0-9]{8}$/,
  visit: /^V-[A-Z0-9]{8}$/,
  partner: /^PM?-[A-Z0-9]{8}$/,
  community: /^[A-Z2-9]{12}$/,
  publicVisit: /^[A-Z2-9]{10}$/,
};
const NOT_FOUND = () => sfail("not_found", "Not found.");

/* ====================================================================================== OWNER */

export async function ownerScheduling(
  req: Request,
  env: Env,
  deps: SchedDeps,
  path: string,
  url: URL,
): Promise<Response | null> {
  const m = req.method;
  let r: RegExpExecArray | null;
  try {
    if (path === "/api/owner/schedule" && m === "GET") {
      const from = url.searchParams.get("from") ?? "";
      const to = url.searchParams.get("to") ?? "";
      if (!isRealIsoDate(from) || !isRealIsoDate(to))
        throw new SchedError("invalid", "Give from and to as YYYY-MM-DD dates.");
      return json({ ok: true, ...(await getSchedule(env, from, to, nowIso(deps))) });
    }
    if (path === "/api/owner/appointments" && m === "POST") {
      const b = await body(req, privateAppointmentSchema);
      return json({ ok: true, appointment: await createPrivate(env, b, nowIso(deps)) }, 201);
    }
    if (path === "/api/owner/blocks" && m === "POST") {
      const b = await body(req, blockSchema);
      return json({ ok: true, appointment: await createBlock(env, b, nowIso(deps)) }, 201);
    }
    if ((r = /^\/api\/owner\/appointments\/([^/]+)(?:\/(cancel|complete|move))?$/.exec(path))) {
      const id = decodeURIComponent(r[1]!);
      if (!ID.appt.test(id)) return NOT_FOUND();
      const act = r[2];
      const now = nowIso(deps);
      if (!act && m === "PATCH")
        return json({
          ok: true,
          appointment: await updatePrivate(env, id, await body(req, privatePatchSchema), now),
        });
      if (act === "cancel" && m === "POST")
        return json({ ok: true, appointment: await cancelAppointment(env, id, now) });
      if (act === "complete" && m === "POST")
        return json({
          ok: true,
          appointment: await completeAppointment(env, id, await body(req, completeSchema), now),
        });
      if (act === "move" && m === "POST") {
        const { slotIndex } = await body(req, moveSchema);
        return json({ ok: true, appointment: await moveAppointment(env, id, slotIndex, now) });
      }
      if (!act && m === "GET") {
        const row = await getAppointmentRow(env, id);
        return row ? json({ ok: true, appointment: toAppointment(row) }) : NOT_FOUND();
      }
      return null;
    }
    if (path === "/api/owner/visits/preview" && m === "POST") {
      const b = await body(req, visitPreviewSchema);
      return json({ ok: true, ...(await previewVisit(env, b, nowIso(deps))) });
    }
    if (path === "/api/owner/visits" && m === "GET") {
      const pid = url.searchParams.get("partnerId");
      if (pid !== null && !ID.partner.test(pid)) return NOT_FOUND();
      return json({ ok: true, visits: await listVisits(env, pid, nowIso(deps)) });
    }
    if (path === "/api/owner/visits" && m === "POST") {
      const b = await body(req, visitCreateSchema);
      const visit = await createVisit(env, b, nowIso(deps));
      await audit(
        env,
        "visit_create",
        visit.id,
        `partner ${visit.partnerId}`,
        new Date(nowIso(deps)),
      );
      return json({ ok: true, visit }, 201);
    }
    if (
      (r = /^\/api\/owner\/visits\/([^/]+)(?:\/(confirm|close|cancel|reservations))?$/.exec(path))
    ) {
      const id = decodeURIComponent(r[1]!);
      if (!ID.visit.test(id)) return NOT_FOUND();
      const act = r[2];
      const now = nowIso(deps);
      if (!act && m === "GET") return json({ ok: true, visit: await getVisit(env, id, now) });
      if (!act && m === "PATCH")
        return json({
          ok: true,
          visit: await updateVisit(env, id, await body(req, visitPatchSchema), now),
        });
      if (act === "confirm" && m === "POST") {
        const visit = await confirmVisit(env, id, now);
        await audit(env, "visit_confirm", id, `${visit.reserved} booked`, new Date(now));
        return json({ ok: true, visit });
      }
      if (act === "close" && m === "POST") {
        const visit = await closeVisit(env, id, now);
        await audit(env, "visit_close", id, "owner", new Date(now));
        return json({ ok: true, visit });
      }
      if (act === "cancel" && m === "POST") {
        const visit = await cancelVisit(env, id, now);
        await audit(env, "visit_cancel", id, "owner", new Date(now));
        return json({ ok: true, visit });
      }
      if (act === "reservations" && m === "POST") {
        const b = await body(req, manualReservationSchema);
        await expireDueVisits(env, now);
        const visit = await getVisitRow(env, id);
        if (!visit) return NOT_FOUND();
        const res = await bookSlot(env, {
          visit,
          slotIndex: b.slotIndex,
          customer: { inquiryId: b.inquiryId, newCustomer: b.newCustomer },
          vehicle: b.vehicle,
          vehicleColor: "",
          notes: b.notes ?? "",
          idempotencyKey: b.idempotencyKey,
          withToken: false,
          now,
        });
        return json(
          { ok: true, appointment: toAppointment(res.appointment) },
          res.replay ? 200 : 201,
        );
      }
      return null;
    }
    if ((r = /^\/api\/owner\/partners\/([^/]+)\/community(?:\/(activate))?$/.exec(path))) {
      const id = decodeURIComponent(r[1]!);
      if (!ID.partner.test(id)) return NOT_FOUND();
      const now = nowIso(deps);
      if (!r[2] && m === "GET") {
        const s = await getCommunitySettings(env, id);
        return s ? json({ ok: true, settings: s }) : NOT_FOUND();
      }
      if (!r[2] && m === "PATCH") {
        const patch = await body(req, communityPatchSchema);
        return json({
          ok: true,
          settings: await saveCommunitySettings(
            env,
            id,
            strip(patch) as Parameters<typeof saveCommunitySettings>[2],
            now,
          ),
        });
      }
      if (r[2] === "activate" && m === "POST") {
        const before = await getCommunitySettings(env, id);
        const s = await activateCommunity(env, id, now);
        if (before && !before.communityId)
          await audit(env, "community_activate", id, "activated", new Date(now));
        return json({ ok: true, settings: s });
      }
      return null;
    }
    if (path === "/api/owner/community-service") {
      if (m === "GET") return json({ ok: true, service: await getCommunityService(env) });
      if (m === "PUT") {
        const s = await body(req, communityServiceSchema);
        return json({ ok: true, service: await saveCommunityService(env, s, nowIso(deps)) });
      }
    }
    return null;
  } catch (e) {
    return handleError(e);
  }
}

/** Drops undefined keys (exactOptionalPropertyTypes friendliness). */
function strip<T extends Record<string, unknown>>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

/* ====================================================================================== PUBLIC */

const pjson = (b: unknown, status = 200, extra: Record<string, string> = {}) =>
  json(b, status, { ...PUBLIC_HEADERS, ...extra });
const pfail = (
  code: string,
  message: string,
  status?: number,
  extra: Record<string, string> = {},
) => sfail(code, message, status, { ...PUBLIC_HEADERS, ...extra });

async function schemaOk(env: Env): Promise<Response | null> {
  const s = await schemaStatus(env);
  return s.ok
    ? null
    : pfail("schema_outdated", "Temporarily unavailable. Please try again shortly.", 503, {
        "Retry-After": "60",
      });
}

/** The gates shared by every public route that is not a plain read of public data. */
async function viewerGate(req: Request, env: Env, deps: SchedDeps): Promise<Response | null> {
  if (
    (env.REQUIRE_ACCESS_FOR_PUBLIC === "true" || env.AUTH_MODE === "session") &&
    !(await authenticateViewer(req, env, deps.fetcher))
  )
    return pfail("unauthorized", "Sign-in required.", 401);
  return null;
}

export async function publicScheduling(
  req: Request,
  env: Env,
  deps: SchedDeps,
  path: string,
): Promise<Response | null> {
  const m = req.method;
  const gm = /^\/api\/public\/community\/([^/]+)(?:\/visits\/([^/]+)(\/requests)?)?$/.exec(path);
  const isStatus = path === "/api/public/status";
  if (!gm && !isStatus) return null;
  try {
    // ---- reads: work while submissions are disabled (bookingOpen reports false) ----
    if (gm && m === "GET" && !gm[3]) {
      const denied = (await viewerGate(req, env, deps)) ?? (await schemaOk(env));
      if (denied) return denied;
      const cid = gm[1]!;
      const vid = gm[2];
      if (!ID.community.test(cid) || (vid !== undefined && !ID.publicVisit.test(vid)))
        return pfail("not_found", "This page is not available.");
      const now = nowIso(deps);
      await expireDueVisits(env, now);
      const open = env.SUBMISSIONS_ENABLED === "true";
      if (vid === undefined) {
        const c = await getPublicCommunity(env, cid, open, now);
        return c ? pjson({ ok: true, ...c }) : pfail("not_found", "This page is not available.");
      }
      const v = await getPublicVisit(env, cid, vid, open, now);
      return v ? pjson({ ok: true, ...v }) : pfail("not_found", "This page is not available.");
    }

    // ---- POST /api/public/status {token}: a read, so not gated by SUBMISSIONS_ENABLED ----
    if (isStatus) {
      if (m !== "POST") return pfail("not_found", "Not found.", 404);
      if (!originAllowed(req, env.ALLOWED_ORIGIN))
        return pfail("origin", "Request not allowed.", 403);
      const denied = await viewerGate(req, env, deps);
      if (denied) return denied;
      if (
        !(await allowSubmission(env, req.headers.get("cf-connecting-ip"), undefined, {
          scope: "status",
          max: 30,
        }))
      )
        return pfail("rate_limited", "Too many requests. Please try again later.", 429, {
          "Retry-After": String(RATE_RETRY_AFTER_SEC),
        });
      const bad = await schemaOk(env);
      if (bad) return bad;
      const { token } = await body(req, statusTokenSchema);
      const now = nowIso(deps);
      await expireDueVisits(env, now);
      const view = await statusByToken(env, token, now);
      return view
        ? pjson({ ok: true, ...view })
        : pfail("not_found", "This link is no longer available.", 404);
    }

    // ---- POST .../requests: gated exactly like POST /api/inquiries ----
    if (gm && gm[3] && m === "POST") {
      if (env.SUBMISSIONS_ENABLED !== "true")
        return pfail("disabled", "Online requests are not open right now.", 503);
      if (!originAllowed(req, env.ALLOWED_ORIGIN))
        return pfail("origin", "Request not allowed.", 403);
      const denied = await viewerGate(req, env, deps);
      if (denied) return denied;
      const ip = req.headers.get("cf-connecting-ip");
      if (!(await allowSubmission(env, ip, undefined, { scope: "community", max: 10 })))
        return pfail("rate_limited", "Too many requests. Please try again later.", 429, {
          "Retry-After": String(RATE_RETRY_AFTER_SEC),
        });
      const bad = await schemaOk(env);
      if (bad) return bad;
      const cid = gm[1]!;
      const vid = gm[2]!;
      if (!ID.community.test(cid) || !ID.publicVisit.test(vid))
        return pfail("not_found", "This page is not available.");
      const b = await body(req, residentRequestSchema);
      const key = `req:${b.requestId}`;
      // A retry of an already-stored request is a replay: it needs no new (single-use) spam token.
      const known = await env.DB.prepare(
        "SELECT 1 AS x FROM appointments WHERE idempotency_key = ?",
      )
        .bind(key)
        .first();
      if (!known) {
        const cls = await verifyTurnstileClass(b.turnstileToken ?? "", env, ip, deps.fetcher);
        if (cls !== "ok") {
          if (cls !== "no_token") await recordTurnstile(env, cls);
          return pfail("verification_failed", "Spam check failed. Please try again.", 403);
        }
        await recordTurnstile(env, "ok");
      }
      const now = nowIso(deps);
      await expireDueVisits(env, now);
      const visit = await visitForRequest(env, cid, vid);
      if (!visit) return pfail("not_found", "This page is not available.");
      // The suitability acknowledgment is a server rule too, not only a checkbox in the page. A replay of a
      // request that was already stored (and so already acknowledged) needs no second confirmation.
      if (!known && visitService(visit).suitability.trim() && b.suitableConfirmed !== true)
        return pfail("invalid", "Please confirm your vehicle is suitable for this service.", 422);
      const res = await bookSlot(env, {
        visit,
        slotIndex: b.slotIndex,
        customer: {
          newCustomer: { name: b.name, phone: b.phone, email: b.email },
        },
        vehicle: b.vehicle,
        vehicleColor: b.vehicleColor ?? "",
        notes: b.notes ?? "",
        idempotencyKey: key,
        withToken: true,
        now,
      });
      return pjson(
        {
          ok: true,
          ref: res.appointment.public_ref,
          statusToken: res.token ?? "",
          status: res.appointment.status,
        },
        res.replay ? 200 : 201,
      );
    }
    return pfail("not_found", "Not found.", 404);
  } catch (e) {
    const r =
      e instanceof SchedError || e instanceof HttpError ? handleError(e, PUBLIC_HEADERS) : null;
    if (r) return r;
    return pfail("server_error", "Something went wrong.", 500);
  }
}
