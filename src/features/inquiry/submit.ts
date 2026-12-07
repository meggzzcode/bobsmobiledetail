import { DEMO_MODE } from "@/config/demo";
import { API_BASE } from "@/config/runtime";
import {
  PARTNER_CODE_RE,
  type InquiryInput,
  type PartnershipInquiryInput,
  type QuoteInquiryInput,
} from "@/shared/inquiry";
import type { PartnerState, QuoteState } from "@/features/quote/message";
import type { Estimate, RemovedExtra, SelectionProblem } from "@/shared/pricing";

/** Why a public submission was not stored. Nothing here ever reveals server configuration. */
export type SubmitError =
  | "invalid_input"
  | "verification_failed"
  | "rate_limited"
  | "submissions_disabled"
  | "temporarily_unavailable"
  | "schema_outdated"
  | "conflict"
  | "pricing_changed"
  | "offline"
  | "network"
  | "rejected";

/** Body of a `pricing_changed` answer: nothing was stored; show the customer the updated estimate. */
export interface PricingChangedInfo {
  pricingVersion: string;
  estimate: Estimate | null;
  removedExtras: RemovedExtra[];
  problems: SelectionProblem[];
}

export type SubmitOutcome =
  | { ok: true; mode: "demo" | "live"; reference?: string }
  | {
      ok: false;
      error: SubmitError;
      /** rate_limited: seconds to wait (from Retry-After), clamped to 1..3600. */
      retryAfter?: number;
      /** invalid_input: names of the fields the server refused (names only, never values). */
      fields?: string[];
      /** pricing_changed: the Worker's current pricing version and recomputed estimate. */
      pricing?: PricingChangedInfo;
    };

/**
 * Replaceable delivery interface. The demonstration submitter never touches the network.
 * The live submitter posts to the Cloudflare Worker, which validates again, stores the inquiry
 * in D1 and only then answers ok:true. Success is reported ONLY on that durable acceptance.
 */
export interface InquirySubmitter {
  submit(input: InquiryInput, turnstileToken: string): Promise<SubmitOutcome>;
}

export const demoInquirySubmitter: InquirySubmitter = {
  async submit() {
    return { ok: true, mode: "demo" };
  },
};

export function liveInquirySubmitter(
  base: string,
  fetcher: typeof fetch = fetch,
): InquirySubmitter {
  return {
    async submit(inquiry, turnstileToken) {
      let res: Response;
      try {
        res = await fetcher(`${base}/api/inquiries`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ turnstileToken, inquiry }),
        });
      } catch {
        return { ok: false, error: isOffline() ? "offline" : "network" };
      }
      if (res.status === 200 || res.status === 201) {
        try {
          const body = (await res.json()) as { ok?: boolean; reference?: string };
          if (body.ok === true && typeof body.reference === "string")
            return { ok: true, mode: "live", reference: body.reference };
        } catch {
          /* fall through: an unreadable success body is not proof of storage */
        }
        return { ok: false, error: "rejected" };
      }
      const err = await readError(res);
      const out = classifyFailure(res.status, err, res.headers.get("Retry-After"));
      return err.pricing && out.error === "pricing_changed"
        ? { ...out, pricing: err.pricing }
        : out;
    },
  };
}

function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

interface ErrorBody {
  code: string;
  /** Worker detail for temporarily_unavailable: "schema_outdated" | "database_unavailable". */
  reason?: string;
  fields: string[];
  pricing?: PricingChangedInfo;
}
async function readError(res: Response): Promise<ErrorBody> {
  try {
    const b = (await res.json()) as {
      error?: { code?: unknown; reason?: unknown; fields?: unknown };
      pricing?: unknown;
    };
    const code = typeof b.error?.code === "string" ? b.error.code : "";
    const reason = typeof b.error?.reason === "string" ? b.error.reason : undefined;
    const fields = Array.isArray(b.error?.fields)
      ? b.error.fields.filter((f): f is string => typeof f === "string").slice(0, 20)
      : [];
    const pricing =
      code === "pricing_changed" && b.pricing && typeof b.pricing === "object"
        ? (b.pricing as PricingChangedInfo)
        : undefined;
    return { code, ...(reason ? { reason } : {}), fields, ...(pricing ? { pricing } : {}) };
  } catch {
    return { code: "", fields: [] };
  }
}

/** Seconds from a Retry-After header (number or HTTP date); 30 when absent or unreadable. */
export function parseRetryAfter(v: string | null, now: number = Date.now()): number {
  let s = Number.NaN;
  if (v && /^\d+$/.test(v.trim())) s = Number(v.trim());
  else if (v) s = Math.ceil((Date.parse(v) - now) / 1000);
  if (!Number.isFinite(s)) s = 30;
  return Math.min(3600, Math.max(1, s));
}

const CODES: Record<string, SubmitError> = {
  invalid_input: "invalid_input",
  invalid: "invalid_input",
  verification_failed: "verification_failed",
  spam_check: "verification_failed",
  rate_limited: "rate_limited",
  submissions_disabled: "submissions_disabled",
  disabled: "submissions_disabled",
  temporarily_unavailable: "temporarily_unavailable",
  storage: "temporarily_unavailable",
  schema_outdated: "schema_outdated",
  conflict: "conflict",
  pricing_changed: "pricing_changed",
  submission_conflict: "conflict",
};

/** Maps the Worker's error code (or, for an older Worker, the HTTP status) to one UI error. */
export function classifyFailure(
  status: number,
  body: ErrorBody,
  retryAfter: string | null,
): Extract<SubmitOutcome, { ok: false }> {
  const byCode =
    body.code === "temporarily_unavailable" && body.reason === "schema_outdated"
      ? "schema_outdated"
      : CODES[body.code];
  const error: SubmitError =
    byCode ??
    (status === 422 || status === 400
      ? "invalid_input"
      : status === 403 && body.code !== "origin"
        ? "verification_failed"
        : status === 409
          ? "conflict"
          : status === 429
            ? "rate_limited"
            : status === 503
              ? "temporarily_unavailable"
              : "rejected");
  return {
    ok: false,
    error,
    ...(error === "rate_limited" ? { retryAfter: parseRetryAfter(retryAfter) } : {}),
    ...(error === "invalid_input" && body.fields.length ? { fields: body.fields } : {}),
  };
}

/** Active submitter. Demo mode can never reach the network. */
export const inquirySubmitter: InquirySubmitter = DEMO_MODE
  ? demoInquirySubmitter
  : liveInquirySubmitter(API_BASE);

export function newSubmissionId(): string {
  return crypto.randomUUID();
}

const timeOrBlank = (t: string) => t as QuoteInquiryInput["time"];

/** A partner quote-link code from the page address, or undefined unless it is well-formed. */
export function cleanPartnerRef(v: unknown): string | undefined {
  return typeof v === "string" && PARTNER_CODE_RE.test(v) ? v : undefined;
}

/**
 * `partnerRef` is the optional partner quote-link code from /request-quote?ref=CODE. It is held only
 * in the page address and this submission: never in browser storage, never echoed back on screen.
 */
export function toQuoteInput(
  q: QuoteState,
  submissionId: string,
  partnerRef?: string,
): QuoteInquiryInput {
  const ref = cleanPartnerRef(partnerRef);
  return {
    kind: "quote",
    submissionId,
    firstName: q.firstName.trim(),
    phone: q.phone.trim(),
    email: q.email.trim(),
    vehicle: q.vehicle as QuoteInquiryInput["vehicle"],
    concern: q.concern as QuoteInquiryInput["concern"],
    location: q.location.trim(),
    makeModel: q.makeModel.trim(),
    service: q.service.trim(),
    condition: q.condition.trim(),
    date: q.date,
    time: timeOrBlank(q.time),
    flexibleDates: q.flexibleDates,
    recurring: q.recurring,
    notes: q.notes.trim(),
    ...(ref ? { partnerRef: ref } : {}),
  };
}

export function toPartnerInput(p: PartnerState, submissionId: string): PartnershipInquiryInput {
  return {
    kind: "partnership",
    submissionId,
    name: p.name.trim(),
    phone: p.phone.trim(),
    email: p.email.trim(),
    org: p.org.trim(),
    location: p.location.trim(),
    type: p.type.trim(),
    arrangement: p.arrangement.trim(),
    timeframe: p.timeframe.trim(),
    interest: p.interest.trim(),
    notes: p.notes.trim(),
  };
}
