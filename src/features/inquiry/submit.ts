import { DEMO_MODE } from "@/config/demo";
import { API_BASE } from "@/config/runtime";
import {
  PARTNER_CODE_RE,
  type InquiryInput,
  type PartnershipInquiryInput,
  type QuoteInquiryInput,
} from "@/shared/inquiry";
import type { PartnerState, QuoteState } from "@/features/quote/message";

export type SubmitOutcome =
  | { ok: true; mode: "demo" | "live"; reference?: string }
  | {
      ok: false;
      error: "network" | "rejected" | "invalid" | "spam" | "disabled" | "rate_limited" | "conflict";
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
        return { ok: false, error: "network" };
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
      // The Worker's error code (docs/DATABASE.md "Public submission errors") is authoritative; the HTTP
      // status is only a fallback for an older Worker or a gateway error page without a JSON body.
      let code = "";
      try {
        const body = (await res.clone().json()) as { error?: { code?: unknown } };
        if (typeof body.error?.code === "string") code = body.error.code;
      } catch {
        /* no JSON body */
      }
      if (code === "invalid_input") return { ok: false, error: "invalid" };
      if (code === "verification_failed") return { ok: false, error: "spam" };
      if (code === "rate_limited") return { ok: false, error: "rate_limited" };
      if (code === "submissions_disabled") return { ok: false, error: "disabled" };
      if (code === "conflict") return { ok: false, error: "conflict" };
      // Nothing was stored; show the generic "could not send" message, not "not enabled".
      if (code === "temporarily_unavailable") return { ok: false, error: "rejected" };
      if (res.status === 422) return { ok: false, error: "invalid" };
      if (res.status === 403) return { ok: false, error: "spam" };
      if (res.status === 409) return { ok: false, error: "conflict" };
      if (res.status === 429) return { ok: false, error: "rate_limited" };
      if (res.status === 503) return { ok: false, error: "disabled" };
      return { ok: false, error: "rejected" };
    },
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
