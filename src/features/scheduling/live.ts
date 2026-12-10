/**
 * Live scheduling client: `fetch` against the Worker API. Replies are `{ok:true,...}` or
 * `{ok:false,code,message}` (the latter becomes a SchedulingApiError). Owner calls follow the Manager's
 * conventions (same-origin credentials, `X-Requested-With: manager`, no redirects: an expired Access
 * session raises the Manager's AuthError). Nothing is stored in the browser.
 */
import { API_BASE } from "@/config/runtime";
import type {
  Appointment,
  CommunityService,
  CommunitySettings,
  PublicCommunity,
  PublicVisit,
  ResidentRequestInput,
  ResidentRequestResult,
  ResidentStatusView,
  SchedulingErrorCode,
  Visit,
  VisitWithAppointments,
} from "@/shared/scheduling-types";
import { AuthError, NotFoundError } from "../manager/source";
import { getTurnstileToken } from "./turnstile";
import {
  SchedulingApiError,
  type OwnerSchedulingClient,
  type PublicSchedulingClient,
  type Schedule,
} from "./types";

const CODES: SchedulingErrorCode[] = [
  "disabled",
  "slot_taken",
  "visit_closed",
  "deadline_passed",
  "conflict",
  "invalid",
  "not_found",
  "bad_state",
  "rate_limited",
  "schema_outdated",
];
const isCode = (c: unknown): c is SchedulingErrorCode => CODES.includes(c as SchedulingErrorCode);
const enc = encodeURIComponent;

type Fetcher = typeof fetch;
interface Opts {
  base?: string;
  fetcher?: Fetcher;
}

function retryAfterSec(res: Response): number | undefined {
  const n = Number(res.headers?.get?.("Retry-After"));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 3600) : undefined;
}

function makeCall(owner: boolean, { base = API_BASE, fetcher }: Opts) {
  return async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (method !== "GET") {
      headers["Content-Type"] = "application/json";
      if (owner) headers["X-Requested-With"] = "manager"; // checked server-side alongside Origin
    }
    let res: Response;
    try {
      res = await (fetcher ?? fetch)(`${base}${path}`, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        credentials: "same-origin",
        cache: "no-store",
        redirect: "manual", // an expired Access session redirects to a login page, which is not JSON
      });
    } catch {
      throw new Error("network");
    }
    if (owner && (res.type === "opaqueredirect" || res.status === 401))
      throw new AuthError("session");
    type Body = { ok?: boolean; code?: unknown; message?: unknown };
    let json = null as Body | null;
    try {
      json = (await res.json()) as Body;
    } catch {
      /* not JSON */
    }
    if (json && json.ok === true) return json as T;
    if (json && json.ok === false) {
      const code = isCode(json.code) ? json.code : res.status === 429 ? "rate_limited" : "invalid";
      throw new SchedulingApiError(
        code,
        typeof json.message === "string" ? json.message : "",
        code === "rate_limited" ? retryAfterSec(res) : undefined,
      );
    }
    if (owner && res.status === 403) throw new AuthError("session");
    if (res.status === 404) throw new NotFoundError("missing");
    if (res.status === 429) throw new SchedulingApiError("rate_limited", "", retryAfterSec(res));
    throw new Error(`status ${res.status}`);
  };
}

/** The Worker spreads payload fields next to `ok`; drop the envelope flag. */
function unok<T extends { ok?: boolean }>(body: T): Omit<T, "ok"> {
  const { ok: _ok, ...rest } = body;
  return rest;
}

export function createLiveOwnerScheduling(opts: Opts = {}): OwnerSchedulingClient {
  const call = makeCall(true, opts);
  const post = <T>(path: string, body: unknown = {}) => call<T>("POST", path, body);
  const A = "/api/owner/appointments";
  const V = "/api/owner/visits";
  return {
    getSchedule: async (from, to) =>
      unok(
        await call<Schedule & { ok?: boolean }>(
          "GET",
          `/api/owner/schedule?from=${enc(from)}&to=${enc(to)}`,
        ),
      ),
    createPrivate: async (input) =>
      (await post<{ appointment: Appointment }>(A, input)).appointment,
    updateAppointment: async (id, patch) =>
      (await call<{ appointment: Appointment }>("PATCH", `${A}/${enc(id)}`, patch)).appointment,
    cancelAppointment: async (id) =>
      (await post<{ appointment: Appointment }>(`${A}/${enc(id)}/cancel`)).appointment,
    completeAppointment: async (id, input) =>
      (await post<{ appointment: Appointment }>(`${A}/${enc(id)}/complete`, input)).appointment,
    blockTime: async (input) =>
      (await post<{ appointment: Appointment }>("/api/owner/blocks", input)).appointment,
    listVisits: async (partnerId) =>
      (
        await call<{ visits: VisitWithAppointments[] }>(
          "GET",
          partnerId ? `${V}?partnerId=${enc(partnerId)}` : V,
        )
      ).visits,
    getVisit: async (id) =>
      (await call<{ visit: VisitWithAppointments }>("GET", `${V}/${enc(id)}`)).visit,
    previewVisit: async (input) =>
      call<{ slots: Visit["slots"]; conflicts: string[] }>("POST", `${V}/preview`, input).then(
        ({ slots, conflicts }) => ({ slots, conflicts }),
      ),
    createVisit: async (input) => (await post<{ visit: VisitWithAppointments }>(V, input)).visit,
    updateVisit: async (id, patch) =>
      (await call<{ visit: VisitWithAppointments }>("PATCH", `${V}/${enc(id)}`, patch)).visit,
    confirmVisit: async (id) =>
      (await post<{ visit: VisitWithAppointments }>(`${V}/${enc(id)}/confirm`)).visit,
    closeVisit: async (id) =>
      (await post<{ visit: VisitWithAppointments }>(`${V}/${enc(id)}/close`)).visit,
    cancelVisit: async (id) =>
      (await post<{ visit: VisitWithAppointments }>(`${V}/${enc(id)}/cancel`)).visit,
    addManualReservation: async (visitId, input) =>
      (await post<{ appointment: Appointment }>(`${V}/${enc(visitId)}/reservations`, input))
        .appointment,
    moveAppointment: async (id, slotIndex) =>
      (await post<{ appointment: Appointment }>(`${A}/${enc(id)}/move`, { slotIndex })).appointment,
    getCommunitySettings: async (partnerId) =>
      (
        await call<{ settings: CommunitySettings }>(
          "GET",
          `/api/owner/partners/${enc(partnerId)}/community`,
        )
      ).settings,
    saveCommunitySettings: async (partnerId, patch) =>
      (
        await call<{ settings: CommunitySettings }>(
          "PATCH",
          `/api/owner/partners/${enc(partnerId)}/community`,
          patch,
        )
      ).settings,
    activateCommunity: async (partnerId) =>
      (
        await post<{ settings: CommunitySettings }>(
          `/api/owner/partners/${enc(partnerId)}/community/activate`,
        )
      ).settings,
    getCommunityService: async () =>
      (await call<{ service: CommunityService | null }>("GET", "/api/owner/community-service"))
        .service,
    saveCommunityService: async (service) =>
      (await call<{ service: CommunityService }>("PUT", "/api/owner/community-service", service))
        .service,
  };
}

export function createLivePublicScheduling(
  opts: Opts & { turnstile?: () => Promise<string> } = {},
): PublicSchedulingClient {
  const call = makeCall(false, opts);
  const token = opts.turnstile ?? getTurnstileToken;
  const C = (id: string) => `/api/public/community/${enc(id)}`;
  return {
    getCommunity: async (id) => unok(await call<PublicCommunity & { ok?: boolean }>("GET", C(id))),
    getVisit: async (id, visitId) =>
      call<{ community: Omit<PublicCommunity, "visits">; visit: PublicVisit }>(
        "GET",
        `${C(id)}/visits/${enc(visitId)}`,
      ).then(({ community, visit }) => ({ community, visit })),
    requestSlot: async (id, visitId, input: ResidentRequestInput) => {
      const turnstileToken = input.turnstileToken ?? (await token());
      return unok(
        await call<ResidentRequestResult & { ok?: boolean }>(
          "POST",
          `${C(id)}/visits/${enc(visitId)}/requests`,
          {
            ...input,
            turnstileToken,
          },
        ),
      );
    },
    getStatus: async (t) =>
      unok(
        await call<ResidentStatusView & { ok?: boolean }>("POST", "/api/public/status", {
          token: t,
        }),
      ),
  };
}

export const liveOwnerScheduling: OwnerSchedulingClient = createLiveOwnerScheduling();
export const livePublicScheduling: PublicSchedulingClient = createLivePublicScheduling();
