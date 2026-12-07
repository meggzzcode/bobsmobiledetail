/**
 * Community (partnership) settings, the reusable community service, and the PUBLIC read models.
 * Public payloads are built field by field from explicit columns: resident names/contacts, private access
 * notes, prices paid, revenue and owner details are never selected for them.
 */
import business from "../../src/content/business.json";
import { communityServiceSchema } from "../../src/shared/scheduling-input";
import { randomCode } from "../../src/shared/outbound";
import type {
  CommunityService,
  CommunitySettings,
  PublicCommunity,
  PublicSlot,
  PublicVisit,
  PublicVisitStatus,
  ResidentStatusView,
} from "../../src/shared/scheduling-types";
import {
  SchedError,
  STATUS_LINK_DAYS,
  sha256Hex,
  visitService,
  visitSlots,
  type VisitRow,
} from "./scheduling";
import { getSetting, putSetting } from "./settings";
import type { Env } from "./types";

const K_SERVICE = "community_service";
const CONTACT_PHONE = String((business as { phone?: string }).phone ?? "");

interface PartnerRow {
  id: string;
  details: string;
  community_id: string | null;
  community_enabled: number;
  public_name: string;
  public_work_area: string;
  public_arrival: string;
  partner_link_code: string | null;
  private_access: string;
  permission_notes: string;
  utilities: string;
  address: string;
}
const PARTNER_COLS =
  "id, details, community_id, community_enabled, public_name, public_work_area, public_arrival, partner_link_code, private_access, permission_notes, utilities, address";

const orgOf = (r: Pick<PartnerRow, "details">): string => {
  try {
    const o = (JSON.parse(r.details) as { org?: unknown }).org;
    return typeof o === "string" ? o : "";
  } catch {
    return "";
  }
};
/** The name shown publicly: the owner's public name, else the organization (never a person's name). */
const publicNameOf = (r: Pick<PartnerRow, "public_name" | "details">): string =>
  r.public_name || orgOf(r).slice(0, 80) || "Community";

const toSettings = (r: PartnerRow): CommunitySettings => ({
  enabled: !!r.community_enabled && !!r.community_id,
  communityId: r.community_id ?? "",
  publicName: r.public_name || orgOf(r).slice(0, 80),
  publicWorkArea: r.public_work_area,
  publicArrival: r.public_arrival,
  privateAccess: r.private_access,
  permissionNotes: r.permission_notes,
  utilities: r.utilities,
  address: r.address,
});

async function partner(env: Env, id: string): Promise<PartnerRow | null> {
  return env.DB.prepare(
    `SELECT ${PARTNER_COLS} FROM inquiries WHERE id = ? AND kind = 'partnership'`,
  )
    .bind(id)
    .first<PartnerRow>();
}

export async function getCommunitySettings(
  env: Env,
  id: string,
): Promise<CommunitySettings | null> {
  const r = await partner(env, id);
  return r ? toSettings(r) : null;
}

const FIELD_COL: Record<string, string> = {
  publicName: "public_name",
  publicWorkArea: "public_work_area",
  publicArrival: "public_arrival",
  privateAccess: "private_access",
  permissionNotes: "permission_notes",
  utilities: "utilities",
  address: "address",
};

export async function saveCommunitySettings(
  env: Env,
  id: string,
  patch: Partial<CommunitySettings>,
  now: string,
): Promise<CommunitySettings> {
  const cur = await partner(env, id);
  if (!cur) throw new SchedError("not_found", "Partnership not found.");
  const sets: string[] = [];
  const vals: unknown[] = [];
  for (const [k, col] of Object.entries(FIELD_COL)) {
    const v = (patch as Record<string, unknown>)[k];
    if (typeof v === "string") {
      sets.push(`${col} = ?`);
      vals.push(v);
    }
  }
  if (patch.enabled !== undefined) {
    if (patch.enabled && !cur.community_id)
      throw new SchedError("bad_state", "Activate community scheduling first.");
    sets.push("community_enabled = ?");
    vals.push(patch.enabled ? 1 : 0);
  }
  if (sets.length) {
    sets.push("updated_at = ?");
    vals.push(now);
    await env.DB.prepare(
      `UPDATE inquiries SET ${sets.join(", ")} WHERE id = ? AND kind = 'partnership'`,
    )
      .bind(...vals, id)
      .run();
  }
  return (await getCommunitySettings(env, id))!;
}

/** Generates the stable public id ONCE (random, never derived from the name). Idempotent. */
export async function activateCommunity(
  env: Env,
  id: string,
  now: string,
): Promise<CommunitySettings> {
  const cur = await partner(env, id);
  if (!cur) throw new SchedError("not_found", "Partnership not found.");
  if (!cur.community_id) {
    for (let attempt = 0; ; attempt++) {
      try {
        await env.DB.prepare(
          `UPDATE inquiries SET community_id = ?, community_enabled = 1, updated_at = ?,
             public_name = CASE WHEN public_name = '' THEN ? ELSE public_name END
           WHERE id = ? AND kind = 'partnership' AND community_id IS NULL`,
        )
          .bind(randomCode(12), now, orgOf(cur).slice(0, 80), id)
          .run();
        break;
      } catch (e) {
        if (attempt >= 3) throw e; // unique-index collision: astronomically unlikely
      }
    }
  }
  // Already activated (or just now): make sure it is switched on; the id never changes.
  await env.DB.prepare(
    "UPDATE inquiries SET community_enabled = 1, updated_at = ? WHERE id = ? AND community_id IS NOT NULL AND community_enabled = 0",
  )
    .bind(now, id)
    .run();
  return (await getCommunitySettings(env, id))!;
}

export async function getCommunityService(env: Env): Promise<CommunityService | null> {
  const raw = await getSetting(env, K_SERVICE);
  if (!raw) return null;
  try {
    const p = communityServiceSchema.safeParse(JSON.parse(raw));
    return p.success ? p.data : null;
  } catch {
    return null;
  }
}
export async function saveCommunityService(
  env: Env,
  s: CommunityService,
  now: string,
): Promise<CommunityService> {
  await putSetting(env, K_SERVICE, JSON.stringify(s), new Date(now));
  return s;
}

/* ------------------------------------------------------------------------------------ public views */

const publicStatus = (v: Pick<VisitRow, "status" | "close_reason">): PublicVisitStatus => {
  if (v.status === "closed") return v.close_reason === "deadline" ? "expired" : "closed";
  if (
    v.status === "proposed" ||
    v.status === "confirmed" ||
    v.status === "canceled" ||
    v.status === "completed"
  )
    return v.status;
  return "closed";
};

async function takenSlots(env: Env, visitIds: string[]): Promise<Map<string, Set<number>>> {
  const out = new Map<string, Set<number>>();
  if (!visitIds.length) return out;
  const res = await env.DB.prepare(
    `SELECT visit_id, slot_index FROM appointments WHERE slot_index IS NOT NULL AND status IN ('requested','confirmed','completed')
       AND visit_id IN (${visitIds.map(() => "?").join(",")})`,
  )
    .bind(...visitIds)
    .all<{ visit_id: string; slot_index: number }>();
  for (const r of res.results ?? []) {
    const s = out.get(r.visit_id) ?? new Set<number>();
    s.add(r.slot_index);
    out.set(r.visit_id, s);
  }
  return out;
}

function publicVisit(
  v: VisitRow,
  taken: Set<number>,
  submissionsOpen: boolean,
  now: string,
  /** The community's default arrival/parking text: used when this visit has none of its own. */
  defaultArrival = "",
): PublicVisit {
  const svc = visitService(v);
  const bookable =
    (v.status === "proposed" || v.status === "confirmed") &&
    v.deadline_at > now &&
    v.start_at > now;
  const slots: PublicSlot[] = visitSlots(v).map((s) => ({
    index: s.index,
    startAt: s.startAt,
    endAt: s.endAt,
    available: bookable && !taken.has(s.index),
  }));
  return {
    visitId: v.public_id,
    status: publicStatus(v),
    localDate: v.local_date,
    startAt: v.start_at,
    endAt: v.end_at,
    deadlineAt: v.deadline_at,
    serviceName: svc.name,
    serviceDescription: svc.description,
    suitability: svc.suitability,
    priceCents: svc.priceCents,
    durationMin: svc.durationMin,
    slots,
    arrival: v.public_arrival.trim() || defaultArrival,
    bookingOpen: submissionsOpen && slots.some((s) => s.available),
  };
}

async function communityHead(env: Env, communityId: string): Promise<PartnerRow | null> {
  return env.DB.prepare(
    `SELECT ${PARTNER_COLS} FROM inquiries WHERE community_id = ? AND kind = 'partnership'`,
  )
    .bind(communityId)
    .first<PartnerRow>();
}

export async function getPublicCommunity(
  env: Env,
  communityId: string,
  submissionsOpen: boolean,
  now: string,
): Promise<PublicCommunity | null> {
  const p = await communityHead(env, communityId);
  if (!p?.community_id) return null;
  let visits: PublicVisit[] = [];
  if (p.community_enabled) {
    const res = await env.DB.prepare(
      `SELECT * FROM visits WHERE partner_id = ? AND status IN ('proposed','confirmed') AND end_at > ?
         ORDER BY start_at LIMIT 12`,
    )
      .bind(p.id, now)
      .all<VisitRow>();
    const rows = res.results ?? [];
    const taken = await takenSlots(
      env,
      rows.map((r) => r.id),
    );
    visits = rows.map((v) =>
      publicVisit(v, taken.get(v.id) ?? new Set(), submissionsOpen, now, p.public_arrival),
    );
  }
  return {
    communityId: p.community_id,
    name: publicNameOf(p),
    workArea: p.public_work_area,
    quoteRef: p.partner_link_code ?? null,
    visits,
    contactPhone: CONTACT_PHONE,
  };
}

export async function getPublicVisit(
  env: Env,
  communityId: string,
  publicVisitId: string,
  submissionsOpen: boolean,
  now: string,
): Promise<{ community: Omit<PublicCommunity, "visits">; visit: PublicVisit } | null> {
  const p = await communityHead(env, communityId);
  if (!p?.community_id || !p.community_enabled) return null;
  const v = await env.DB.prepare(
    "SELECT * FROM visits WHERE public_id = ? AND partner_id = ? AND status <> 'draft'",
  )
    .bind(publicVisitId, p.id)
    .first<VisitRow>();
  if (!v) return null;
  const taken = await takenSlots(env, [v.id]);
  return {
    community: {
      communityId: p.community_id,
      name: publicNameOf(p),
      workArea: p.public_work_area,
      quoteRef: p.partner_link_code ?? null,
      contactPhone: CONTACT_PHONE,
    },
    visit: publicVisit(v, taken.get(v.id) ?? new Set(), submissionsOpen, now, p.public_arrival),
  };
}

/** The visit a resident request targets (by public ids), only while community pages are enabled. */
export async function visitForRequest(
  env: Env,
  communityId: string,
  publicVisitId: string,
): Promise<VisitRow | null> {
  return env.DB.prepare(
    `SELECT v.* FROM visits v JOIN inquiries p ON p.id = v.partner_id
       WHERE p.community_id = ? AND p.kind = 'partnership' AND p.community_enabled = 1
         AND v.public_id = ? AND v.status <> 'draft'`,
  )
    .bind(communityId, publicVisitId)
    .first<VisitRow>();
}

interface StatusRow {
  public_ref: string;
  status: ResidentStatusView["status"];
  start_at: string;
  end_at: string;
  visit_public_id: string;
  visit_status: VisitRow["status"];
  close_reason: VisitRow["close_reason"];
  local_date: string;
  deadline_at: string;
  visit_end: string;
  public_arrival: string;
  community_arrival: string;
  service_json: string;
  community_id: string | null;
  public_name: string;
  details: string;
  partner_link_code: string | null;
}

/**
 * Resident status by token. The token is hashed and looked up with ONE query; unknown, expired, removed or
 * malformed tokens all produce the same `null` (the route answers an identical generic 404), so the response
 * does not reveal which case it was and cannot be used to enumerate.
 */
export async function statusByToken(
  env: Env,
  token: string,
  now: string,
): Promise<ResidentStatusView | null> {
  const hash = await sha256Hex(token);
  const r = await env.DB.prepare(
    `SELECT a.public_ref, a.status, a.start_at, a.end_at, v.public_id AS visit_public_id, v.status AS visit_status,
            v.close_reason, v.local_date, v.deadline_at, v.end_at AS visit_end, v.public_arrival, p.public_arrival AS community_arrival, v.service_json,
            p.community_id, p.public_name, p.details, p.partner_link_code
       FROM appointments a JOIN visits v ON v.id = a.visit_id JOIN inquiries p ON p.id = v.partner_id
      WHERE a.token_hash = ? AND a.kind = 'community'`,
  )
    .bind(hash)
    .first<StatusRow>();
  if (!r?.community_id) return null;
  const expires = new Date(
    new Date(r.visit_end).getTime() + STATUS_LINK_DAYS * 86_400_000,
  ).toISOString();
  if (now > expires) return null;
  const svc = visitService({ service_json: r.service_json } as VisitRow);
  const showArrival = r.status === "confirmed" || r.status === "completed";
  return {
    ref: r.public_ref,
    status: r.status,
    visitStatus: publicStatus({ status: r.visit_status, close_reason: r.close_reason }),
    communityName: publicNameOf(r),
    localDate: r.local_date,
    startAt: r.start_at,
    endAt: r.end_at,
    durationMin: svc.durationMin,
    serviceName: svc.name,
    priceCents: svc.priceCents,
    deadlineAt: r.deadline_at,
    arrival: showArrival ? r.public_arrival.trim() || r.community_arrival || "" : "",
    contactPhone: CONTACT_PHONE,
    communityId: r.community_id,
    quoteRef: r.partner_link_code ?? null,
    visitId: r.visit_public_id,
  };
}
