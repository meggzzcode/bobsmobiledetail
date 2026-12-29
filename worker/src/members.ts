/** Memberships: the owner's plan list, the customer's private plan page, and the returning-customer lookup and request. */
import { z } from "zod";
import {
  GEORGIA_TZ,
  isValidPhone,
  line,
  para,
  TIME_WINDOW_IDS,
  todayInGeorgia,
  type InquiryInput,
} from "../../src/shared/inquiry";
import { normalizePhone } from "../../src/shared/normalize";
import {
  planById,
  type LookupMatchDto,
  type MemberDto,
  type PlanStatusDto,
} from "../../src/shared/plans";
import { fail, json, readJson } from "./http";
import { storeInquiry } from "./inquiries";
import { hashToken } from "./photos";
import type { Env } from "./types";
import { buildSnapshot, computeEstimate } from "../../src/shared/pricing";
import { canonicalPricing } from "./pricing";

interface MemberRow {
  inquiry_id: string;
  plan_id: string;
  token: string;
  paused: number;
}

/** The person behind a record: every record with the same phone number (the record itself if it has none). */
const SAME_PERSON = `SELECT id FROM inquiries WHERE id = ?1
  OR (phone_norm <> '' AND phone_norm = (SELECT phone_norm FROM inquiries WHERE id = ?1))`;

export async function memberRow(env: Env, inquiryId: string): Promise<MemberRow | null> {
  return env.DB.prepare(`SELECT * FROM memberships WHERE inquiry_id IN (${SAME_PERSON}) LIMIT 1`)
    .bind(inquiryId)
    .first<MemberRow>();
}

export async function planStatus(env: Env, m: MemberRow, now: Date): Promise<PlanStatusDto> {
  const plan = planById(m.plan_id);
  const today = todayInGeorgia(now);
  const used = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM appointments
     WHERE status = 'completed' AND substr(local_date, 1, 7) = ?2 AND inquiry_id IN (${SAME_PERSON})`,
  )
    .bind(m.inquiry_id, today.slice(0, 7))
    .first<{ n: number }>();
  const next = await env.DB.prepare(
    `SELECT local_date, start_at, price_cents FROM appointments
     WHERE status = 'confirmed' AND local_date >= ?2 AND inquiry_id IN (${SAME_PERSON})
     ORDER BY start_at LIMIT 1`,
  )
    .bind(m.inquiry_id, today)
    .first<{ local_date: string; start_at: string; price_cents: number | null }>();
  const perMonth = plan?.visitsPerMonth ?? 0;
  return {
    plan: plan?.label ?? "Plan",
    visitsPerMonth: perMonth,
    visitsLeft: Math.max(0, perMonth - Number(used?.n ?? 0)),
    next: next
      ? {
          date: next.local_date,
          time: new Intl.DateTimeFormat("en-US", {
            timeZone: GEORGIA_TZ,
            hour: "numeric",
            minute: "2-digit",
          }).format(new Date(next.start_at)),
          priceCents: next.price_cents,
        }
      : null,
    paused: m.paused === 1,
  };
}

const newToken = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

const memberUpdate = z
  .object({
    planId: z.string().max(40).optional(),
    paused: z.boolean().optional(),
    newLink: z.boolean().optional(),
  })
  .strict();

/** /api/owner/members/:id (owner authentication and request checks already passed). */
export async function ownerMembers(
  req: Request,
  env: Env,
  path: string,
  now: Date,
): Promise<Response | null> {
  const hit = /^\/api\/owner\/members\/((?:Q|QM)-[0-9A-Z]{8})$/.exec(path);
  if (!hit) return null;
  const id = hit[1]!;
  const known = await env.DB.prepare("SELECT 1 AS x FROM inquiries WHERE id = ?").bind(id).first();
  if (!known) return fail(404, "not_found", "Not found.");
  const reply = async () => {
    const m = await memberRow(env, id);
    const member: MemberDto | null = m
      ? { ...(await planStatus(env, m, now)), planId: m.plan_id, token: m.token }
      : null;
    return json({ ok: true, member });
  };
  if (req.method === "GET") return reply();
  const current = await memberRow(env, id);
  if (req.method === "DELETE") {
    if (current)
      await env.DB.prepare("DELETE FROM memberships WHERE inquiry_id = ?")
        .bind(current.inquiry_id)
        .run();
    return reply();
  }
  if (req.method !== "PUT") return null;
  const p = memberUpdate.safeParse(await readJson(req, 1024));
  if (!p.success) return fail(400, "invalid", "The update was not valid.");
  // Only an offered plan can be newly given; a member already on one keeps it (pause, new link, end).
  const wanted = p.data.planId;
  if (wanted && wanted !== current?.plan_id && !planById(wanted)?.offered)
    return fail(400, "invalid", "That plan is not offered right now.");
  if (!current) {
    if (!p.data.planId) return fail(400, "invalid", "Choose a plan.");
    await env.DB.prepare(
      "INSERT INTO memberships (inquiry_id, plan_id, token, paused, created_at) VALUES (?, ?, ?, 0, ?)",
    )
      .bind(id, p.data.planId, newToken(), now.toISOString())
      .run();
  } else {
    await env.DB.prepare(
      "UPDATE memberships SET plan_id = ?, paused = ?, token = ? WHERE inquiry_id = ?",
    )
      .bind(
        p.data.planId ?? current.plan_id,
        p.data.paused === undefined ? current.paused : p.data.paused ? 1 : 0,
        p.data.newLink ? newToken() : current.token,
        current.inquiry_id,
      )
      .run();
  }
  return reply();
}

/** GET /api/public/plan with the link's key in `x-plan-key`. The link is the only key; the answer holds no contact details or address. */
export async function publicPlan(env: Env, token: string, now: Date): Promise<Response> {
  const none = () => fail(404, "not_found", "This link is not active.");
  if (!/^[A-Za-z0-9_-]{24}$/.test(token)) return none();
  const m = await env.DB.prepare("SELECT * FROM memberships WHERE token = ?")
    .bind(token)
    .first<MemberRow>();
  if (!m) return none();
  const who = await env.DB.prepare("SELECT name FROM inquiries WHERE id = ?")
    .bind(m.inquiry_id)
    .first<{ name: string }>();
  const last = await env.DB.prepare(
    `SELECT service, local_date, inquiry_id FROM appointments
     WHERE status = 'completed' AND service <> '' AND inquiry_id IN (${SAME_PERSON})
     ORDER BY start_at DESC LIMIT 1`,
  )
    .bind(m.inquiry_id)
    .first<{ service: string; local_date: string; inquiry_id: string }>();
  return json({
    ok: true,
    plan: {
      ...(await planStatus(env, m, now)),
      firstName: (who?.name ?? "").split(" ")[0] ?? "",
      last: last
        ? { service: last.service, date: last.local_date, ...(await addOns(env, last.inquiry_id)) }
        : null,
    },
  });
}

/** What was added to that visit. Bob's quote, when there is one, beats what was first requested. */
export async function addOns(env: Env, inquiryId: string) {
  const row = await env.DB.prepare(
    `SELECT i.details, q.extras_json, q.additional_label
     FROM inquiries i LEFT JOIN quotes q ON q.inquiry_id = i.id WHERE i.id = ?`,
  )
    .bind(inquiryId)
    .first<{ details: string; extras_json: string | null; additional_label: string | null }>();
  const parse = <T>(text: string | null | undefined, fallback: T): T => {
    try {
      return text ? (JSON.parse(text) as T) : fallback;
    } catch {
      return fallback;
    }
  };
  const details = parse<{ extras?: string; vehicle?: string }>(row?.details, {});
  const quoted = parse<{ id: string }[] | null>(row?.extras_json, null);
  return {
    vehicle: details.vehicle ?? "",
    extraIds: quoted ? quoted.map((x) => x.id) : (details.extras ?? "").split(",").filter(Boolean),
    also: row?.additional_label ?? "",
  };
}

/** Name and phone behind a private link, so a member does not retype them. Never sent to the browser. */
export async function memberContact(env: Env, token: string) {
  const member = await env.DB.prepare(
    "SELECT i.name, i.phone FROM memberships m JOIN inquiries i ON i.id = m.inquiry_id WHERE m.token = ?",
  )
    .bind(token)
    .first<{ name: string; phone: string }>();
  if (member) return member;
  // "Book again" from a visit receipt. Those keys are stored hashed.
  return env.DB.prepare(
    "SELECT i.name, i.phone FROM receipt_links r JOIN inquiries i ON i.id = r.inquiry_id WHERE r.token_hash = ?",
  )
    .bind(await hashToken(token))
    .first<{ name: string; phone: string }>();
}

export const lookupSchema = z
  .object({
    turnstileToken: z.string().max(4096).default(""),
    phone: z.string().trim().max(30).refine(isValidPhone),
    firstName: line(60).min(1),
    lastName: line(60).min(1),
  })
  .strict();

const nameKey = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * "Find my last visit": phone AND first name AND last name must all match one stored request. Only records under
 * that name are read (never everything on the number), and only the first name plus configured service, vehicle
 * type and extra ids go back: no address, contact details, notes or other free text. null = no match.
 */
export async function findReturning(
  env: Env,
  input: z.infer<typeof lookupSchema>,
): Promise<LookupMatchDto | null> {
  const wanted = nameKey(`${input.firstName} ${input.lastName}`);
  const { results } = await env.DB.prepare(
    `SELECT id, name, details FROM inquiries WHERE kind = 'quote' AND phone_norm = ?
     ORDER BY created_at DESC LIMIT 50`,
  )
    .bind(normalizePhone(input.phone))
    .all<{ id: string; name: string; details: string }>();
  const mine = (results ?? []).filter((r) => nameKey(r.name) === wanted);
  if (!mine.length) return null;
  const firstName = mine[0]!.name
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, nameKey(input.firstName).length);

  const { config } = canonicalPricing(env);
  const done = await env.DB.prepare(
    `SELECT service, inquiry_id FROM appointments
     WHERE status = 'completed' AND service <> '' AND inquiry_id IN (${mine.map(() => "?").join(",")})
     ORDER BY start_at DESC LIMIT 1`,
  )
    .bind(...mine.map((r) => r.id))
    .first<{ service: string; inquiry_id: string }>();
  let id = done?.inquiry_id ?? "";
  let service = done
    ? config.services.find((s) => s.name.toLowerCase() === done.service.toLowerCase())
    : undefined;
  if (!done) {
    // No completed visit yet: the newest request that named a service.
    for (const r of mine) {
      let asked = "";
      try {
        asked = String((JSON.parse(r.details) as { serviceId?: string }).serviceId ?? "");
      } catch {
        /* unreadable details: no service to offer */
      }
      service = config.services.find((s) => s.id === asked);
      if (service) {
        id = r.id;
        break;
      }
    }
  }
  if (!service) return { firstName, last: null };
  const added = await addOns(env, id);
  return {
    firstName,
    last: {
      service: service.name,
      vehicle: ["car", "suv", "truck", "large-suv"].includes(added.vehicle) ? added.vehicle : "",
      extraIds: added.extraIds.filter((x) => config.extras.some((e) => e.id === x)),
    },
  };
}

export const returningSchema = z
  .object({
    turnstileToken: z.string().max(4096).default(""),
    submissionId: z.uuid(),
    /** A member arriving from their private link sends the token instead of name and phone. */
    planToken: z.string().max(40).default(""),
    name: line(60).default(""),
    phone: z.string().trim().max(30).default(""),
    want: line(80).min(1),
    serviceId: z
      .string()
      .regex(/^[a-z0-9-]{0,60}$/)
      .default(""),
    extraIds: z
      .array(z.string().regex(/^[a-z0-9-]{1,60}$/))
      .max(10)
      .default([]),
    vehicle: z.enum(["", "car", "suv", "truck", "large-suv"]).default(""),
    date: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]),
    window: z.enum(["", ...TIME_WINDOW_IDS]),
    note: para(500).default(""),
    /** Where Bob should come: an address or just a ZIP. */
    location: line(120).default(""),
    source: line(130).optional(),
  })
  .strict();

/**
 * Stores a returning customer's request as an ordinary request. Nothing is looked up for the sender and the
 * answer is the same whether or not the number is already known.
 */
export async function storeReturning(
  env: Env,
  input: z.infer<typeof returningSchema>,
  at: string = new Date().toISOString(),
) {
  const known = input.planToken ? await memberContact(env, input.planToken) : null;
  const v = known ? { ...input, name: known.name, phone: known.phone } : input;
  if (!v.name || !isValidPhone(v.phone)) return null;
  // Priced here, never from the browser. An unlisted service has no id and so no estimate.
  const { config } = canonicalPricing(env);
  const known_ = config.services.some((s) => s.id === v.serviceId);
  const selection = {
    vehicle: v.vehicle,
    serviceId: v.serviceId,
    extraIds: v.extraIds,
    zip: v.location.match(/\b\d{5}\b/)?.[0],
  };
  const derived =
    known_ && v.vehicle
      ? {
          serviceName: v.want,
          snapshot: buildSnapshot(config, selection, computeEstimate(config, selection), at),
        }
      : undefined;
  const request = {
    kind: "quote",
    submissionId: v.submissionId,
    firstName: v.name,
    phone: v.phone,
    email: "",
    contactPreference: "text",
    location: v.location,
    makeModel: "",
    service: v.want,
    ...(v.serviceId ? { serviceId: v.serviceId } : {}),
    ...(v.extraIds.length ? { extras: v.extraIds } : {}),
    condition: "",
    date: v.date,
    time: v.window,
    flexibleDates: false,
    recurring: false,
    notes: v.note ? `Returning customer. ${v.note}` : "Returning customer.",
    vehicle: v.vehicle as never,
    ...(v.source ? { source: v.source } : {}),
  } as InquiryInput;
  return storeInquiry(env, request, derived);
}
