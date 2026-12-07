/**
 * Owner-prepared quotes: /api/owner/inquiries/:id/quote (GET, PUT draft) and .../quote/communicate (POST).
 * Owner-only: the caller (index.ts owner()) has already authenticated the owner, checked Origin and
 * X-Requested-With, and run the schema guard. The website estimate (pricing_snapshot) is never modified.
 * "Communicate" records that the owner TOLD the customer this amount; nothing is sent to anyone.
 */
import { REF_RE } from "../../src/shared/outbound";
import { computeQuoteTotals, prepareQuote } from "../../src/shared/quote-logic";
import {
  quoteDraftSchema,
  type OwnerQuoteDto,
  type OwnerQuoteExtra,
  type OwnerQuoteHistoryEntry,
  type OwnerQuoteView,
  type QuoteDraftInput,
} from "../../src/shared/quote";
import type { PricingSnapshot } from "../../src/shared/pricing";
import { fail, json, readJson } from "./http";
import { audit } from "./inquiries";
import { canonicalPricing } from "./pricing";
import type { Deps } from "./index";
import type { Env } from "./types";

interface QuoteRow {
  inquiry_id: string;
  status: "draft" | "communicated";
  service_id: string;
  service_name: string;
  service_cents: number | null;
  extras_json: string;
  additional_label: string;
  additional_cents: number | null;
  travel_cents: number | null;
  travel_override: number;
  travel_waived: number;
  miles_one_way: number | null;
  miles_basis: "one-way" | "round-trip" | null;
  miles_included: number | null;
  miles_extra: number | null;
  miles_rate_cents: number | null;
  final_cents: number | null;
  final_explicit: number;
  customer_note: string;
  communicated_at: string | null;
  revision: number;
  history_json: string;
  created_at: string;
  updated_at: string;
}

const MAX_HISTORY = 10;
const jsonList = <T>(s: string): T[] => {
  try {
    const v: unknown = JSON.parse(s);
    return Array.isArray(v) ? (v as T[]) : [];
  } catch {
    return [];
  }
};

export function toQuoteDto(r: QuoteRow): OwnerQuoteDto {
  const extras = jsonList<OwnerQuoteExtra>(r.extras_json);
  const additional = r.additional_label
    ? { label: r.additional_label, cents: r.additional_cents }
    : null;
  const mileage =
    r.miles_one_way !== null && r.miles_basis
      ? {
          oneWayMiles: r.miles_one_way,
          basis: r.miles_basis,
          includedMiles: r.miles_included ?? 0,
          extraMiles: r.miles_extra ?? 0,
          ratePerMileCents: r.miles_rate_cents ?? 0,
        }
      : null;
  const c = computeQuoteTotals({
    serviceCents: r.service_cents,
    extras,
    additional,
    travelCents: r.travel_cents,
  });
  return {
    inquiryId: r.inquiry_id,
    status: r.status,
    revision: r.revision,
    service: { id: r.service_id, name: r.service_name, cents: r.service_cents },
    extras,
    additional,
    travel: {
      cents: r.travel_cents,
      override: r.travel_override === 1,
      waived: r.travel_waived === 1,
      mileage,
    },
    computed: c,
    finalCents: r.final_cents,
    finalExplicit: r.final_explicit === 1,
    customerNote: r.customer_note,
    communicatedAt: r.communicated_at,
    history: jsonList<OwnerQuoteHistoryEntry>(r.history_json),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

const getRow = (env: Env, id: string) =>
  env.DB.prepare("SELECT * FROM quotes WHERE inquiry_id = ?").bind(id).first<QuoteRow>();

async function inquiryInfo(env: Env, id: string) {
  return env.DB.prepare("SELECT kind, status, pricing_snapshot FROM inquiries WHERE id = ?")
    .bind(id)
    .first<{ kind: string; status: string; pricing_snapshot: string | null }>();
}

function snapshotOf(s: string | null): PricingSnapshot | null {
  if (!s) return null;
  try {
    const v = JSON.parse(s) as PricingSnapshot;
    return v?.v === 1 ? v : null;
  } catch {
    return null;
  }
}

function view(inq: { pricing_snapshot: string | null }, row: QuoteRow | null): OwnerQuoteView {
  const website = snapshotOf(inq.pricing_snapshot);
  return {
    quote: row ? toQuoteDto(row) : null,
    website,
    defaults: {
      serviceId: website?.serviceId ?? "",
      serviceName: website?.serviceName ?? "",
      serviceCents: website?.serviceCents ?? null,
      extras: (website?.extras ?? []).map((e) => ({ id: e.id, name: e.name, cents: e.cents })),
    },
    appointmentPriceCents: row?.status === "communicated" ? row.final_cents : null,
  };
}

type SaveResult =
  { ok: true; row: QuoteRow } | { ok: false; code: "invalid" | "conflict"; fields?: string[] };

export async function saveQuoteDraft(
  env: Env,
  inquiryId: string,
  raw: unknown,
  now: Date,
): Promise<SaveResult> {
  const p = quoteDraftSchema.safeParse(raw);
  if (!p.success)
    return {
      ok: false,
      code: "invalid",
      fields: [...new Set(p.error.issues.map((i) => String(i.path[0] ?? "request")))],
    };
  const d: QuoteDraftInput = p.data;
  const { config } = canonicalPricing(env);
  const cur = await getRow(env, inquiryId);
  if (d.expectedRevision !== undefined && d.expectedRevision !== (cur?.revision ?? 0))
    return { ok: false, code: "conflict" };

  const inq = await inquiryInfo(env, inquiryId);
  const snap = snapshotOf(inq?.pricing_snapshot ?? null);
  const prep = prepareQuote(
    config,
    d,
    snap?.serviceId ? { id: snap.serviceId, name: snap.serviceName } : null,
  );
  if (!prep.ok) return { ok: false, code: "invalid", fields: prep.fields };
  const { serviceName, travelCents, travelOverride, mileage, finalCents } = prep.prepared;
  const t = d.travel;

  const at = now.toISOString();
  const revision = !cur ? 1 : cur.status === "communicated" ? cur.revision + 1 : cur.revision;
  await env.DB.prepare(
    `INSERT INTO quotes (inquiry_id, status, service_id, service_name, service_cents, extras_json, additional_label,
       additional_cents, travel_cents, travel_override, travel_waived, miles_one_way, miles_basis, miles_included,
       miles_extra, miles_rate_cents, final_cents, final_explicit, customer_note, communicated_at, revision,
       history_json, created_at, updated_at)
     VALUES (?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(inquiry_id) DO UPDATE SET status = 'draft', service_id = excluded.service_id,
       service_name = excluded.service_name, service_cents = excluded.service_cents,
       extras_json = excluded.extras_json, additional_label = excluded.additional_label,
       additional_cents = excluded.additional_cents, travel_cents = excluded.travel_cents,
       travel_override = excluded.travel_override, travel_waived = excluded.travel_waived,
       miles_one_way = excluded.miles_one_way, miles_basis = excluded.miles_basis,
       miles_included = excluded.miles_included, miles_extra = excluded.miles_extra,
       miles_rate_cents = excluded.miles_rate_cents, final_cents = excluded.final_cents,
       final_explicit = excluded.final_explicit, customer_note = excluded.customer_note,
       revision = excluded.revision, updated_at = excluded.updated_at`,
  )
    .bind(
      inquiryId,
      d.serviceId,
      serviceName,
      d.serviceCents,
      JSON.stringify(d.extras),
      d.additional?.label ?? "",
      d.additional?.cents ?? null,
      travelCents,
      travelOverride ? 1 : 0,
      t.waived ? 1 : 0,
      mileage?.oneWayMiles ?? null,
      mileage?.basis ?? null,
      mileage?.includedMiles ?? null,
      mileage?.extraMiles ?? null,
      mileage?.ratePerMileCents ?? null,
      finalCents,
      d.finalExplicit ? 1 : 0,
      d.customerNote,
      cur?.communicated_at ?? null,
      revision,
      cur?.history_json ?? "[]",
      cur?.created_at ?? at,
      at,
    )
    .run();
  await audit(env, "quote_save", inquiryId, `rev=${revision}`, now);
  return { ok: true, row: (await getRow(env, inquiryId))! };
}

export async function communicateQuote(
  env: Env,
  inquiryId: string,
  now: Date,
): Promise<{ ok: true; row: QuoteRow } | { ok: false; code: "not_found" | "incomplete_quote" }> {
  const cur = await getRow(env, inquiryId);
  if (!cur) return { ok: false, code: "not_found" };
  if (cur.status === "communicated") return { ok: true, row: cur }; // idempotent
  if (cur.final_cents === null) return { ok: false, code: "incomplete_quote" };
  const at = now.toISOString();
  const history = [
    ...jsonList<OwnerQuoteHistoryEntry>(cur.history_json),
    { revision: cur.revision, finalCents: cur.final_cents, communicatedAt: at },
  ].slice(-MAX_HISTORY);
  await env.DB.batch([
    env.DB.prepare(
      "UPDATE quotes SET status = 'communicated', communicated_at = ?, history_json = ?, updated_at = ? WHERE inquiry_id = ? AND status = 'draft'",
    ).bind(at, JSON.stringify(history), at, inquiryId),
    // Same status vocabulary as the Manager: an inquiry that is still new/contacted becomes "quoted".
    env.DB.prepare(
      "UPDATE inquiries SET status = 'quoted', updated_at = ? WHERE id = ? AND status IN ('new','contacted')",
    ).bind(at, inquiryId),
  ]);
  await audit(env, "quote_communicate", inquiryId, `rev=${cur.revision}`, now);
  return { ok: true, row: (await getRow(env, inquiryId))! };
}

const ROUTE = /^\/api\/owner\/inquiries\/([^/]+)\/quote(\/communicate)?$/;

export async function ownerQuotes(
  req: Request,
  env: Env,
  deps: Deps,
  path: string,
): Promise<Response | null> {
  const m = ROUTE.exec(path);
  if (!m) return null;
  const id = decodeURIComponent(m[1]!);
  if (!REF_RE.test(id)) return fail(404, "not_found", "Not found.");
  const inq = await inquiryInfo(env, id);
  if (!inq || inq.kind !== "quote") return fail(404, "not_found", "Not found.");
  const now = deps.now?.() ?? new Date();
  const method = req.method;
  if (!m[2]) {
    if (method === "GET") return json({ ok: true, ...view(inq, await getRow(env, id)) });
    if (method === "PUT") {
      const r = await saveQuoteDraft(env, id, await readJson(req, 8 * 1024), now);
      if (!r.ok)
        return r.code === "conflict"
          ? fail(409, "conflict", "This quote was changed elsewhere. Reload and try again.")
          : json(
              {
                ok: false,
                error: {
                  code: "invalid",
                  message: "Please check the highlighted fields.",
                  fields: r.fields ?? [],
                },
              },
              422,
            );
      return json({ ok: true, ...view(inq, r.row) });
    }
    return null;
  }
  if (method === "POST") {
    const r = await communicateQuote(env, id, now);
    if (!r.ok)
      return r.code === "not_found"
        ? fail(404, "not_found", "Save the quote before recording it as communicated.")
        : fail(
            422,
            "incomplete_quote",
            "Some parts of this quote are not priced yet. Fill them in, or enter your final all-inclusive amount.",
          );
    const fresh = await inquiryInfo(env, id);
    return json({ ok: true, ...view(fresh ?? inq, r.row) });
  }
  return null;
}
