/**
 * OWNER quote client (Manager only; never import this from a public page). Two implementations behind one
 * interface, mirroring src/features/scheduling:
 *  - demo: in-memory, fictional, uses the SAME arithmetic as the Worker (src/shared/quote-logic.ts)
 *  - live: fetch to /api/owner/inquiries/:id/quote (Worker, behind Cloudflare Access / staging sign-in)
 * Screens call `getOwnerQuotes()`. Nothing is stored in the browser.
 */
import { DEMO_MODE } from "@/config/demo";
import { API_BASE } from "@/config/runtime";
import { pricingConfig } from "@/content";
import {
  quoteDraftSchema,
  type OwnerQuoteDto,
  type OwnerQuoteView,
  type QuoteDraftInput,
  type QuoteErrorCode,
} from "@/shared/quote";
import { prepareQuote } from "@/shared/quote-logic";
import { AuthError, NotFoundError } from "../manager/source";
import { inquirySource, setStatus as demoSetStatus } from "../manager/store";

export class QuoteApiError extends Error {
  constructor(
    public code: QuoteErrorCode | "network",
    message: string,
    public fields: string[] = [],
  ) {
    super(message);
  }
}

export interface OwnerQuoteClient {
  /** The saved quote (or null), the immutable website estimate, defaults for a new draft, and the appointment prefill. */
  get(inquiryId: string): Promise<OwnerQuoteView>;
  /** Saves the whole draft. Editing a communicated quote makes it a draft again (revision + 1). */
  save(inquiryId: string, draft: Partial<QuoteDraftInput>): Promise<OwnerQuoteView>;
  /** Records that the owner told the customer this amount. Idempotent. Fails `incomplete_quote` while unknowns remain. */
  communicate(inquiryId: string): Promise<OwnerQuoteView>;
}

/* ---------------------------------------------------------------------------------------- live */

const CODES: QuoteErrorCode[] = [
  "invalid",
  "incomplete_quote",
  "conflict",
  "not_found",
  "bad_state",
];
type Fetcher = typeof fetch;

export function createLiveOwnerQuotes(
  opts: { base?: string; fetcher?: Fetcher } = {},
): OwnerQuoteClient {
  const base = opts.base ?? API_BASE;
  async function call(method: string, path: string, body?: unknown): Promise<OwnerQuoteView> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (method !== "GET") {
      headers["Content-Type"] = "application/json";
      headers["X-Requested-With"] = "manager"; // checked server-side alongside Origin
    }
    let res: Response;
    try {
      res = await (opts.fetcher ?? fetch)(`${base}${path}`, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        credentials: "same-origin",
        cache: "no-store",
        redirect: "manual",
      });
    } catch {
      throw new QuoteApiError("network", "");
    }
    if (res.type === "opaqueredirect" || res.status === 401) throw new AuthError("session");
    type Body = { ok?: boolean; error?: { code?: unknown; message?: unknown; fields?: unknown } };
    let json: (Body & Partial<OwnerQuoteView>) | null = null;
    try {
      json = (await res.json()) as Body & Partial<OwnerQuoteView>;
    } catch {
      /* not JSON */
    }
    if (json?.ok === true) {
      const { ok: _ok, ...view } = json;
      return view as OwnerQuoteView;
    }
    if (res.status === 403) throw new AuthError("session");
    if (res.status === 404) throw new NotFoundError("missing");
    const code = json?.error?.code;
    throw new QuoteApiError(
      CODES.includes(code as QuoteErrorCode) ? (code as QuoteErrorCode) : "invalid",
      typeof json?.error?.message === "string" ? json.error.message : "",
      Array.isArray(json?.error?.fields) ? json.error.fields.map(String) : [],
    );
  }
  const P = (id: string) => `/api/owner/inquiries/${encodeURIComponent(id)}/quote`;
  return {
    get: (id) => call("GET", P(id)),
    save: (id, draft) => call("PUT", P(id), draft),
    communicate: (id) => call("POST", `${P(id)}/communicate`, {}),
  };
}

/* ---------------------------------------------------------------------------------------- demo */

/**
 * In-memory twin. Fictional only; resets on reload. The website estimate is the demo inquiry's own snapshot
 * (sample records carry one), exactly like the Worker returns `inquiries.pricing_snapshot`.
 */
export function createDemoOwnerQuotes(): OwnerQuoteClient & { reset: () => void } {
  const store = new Map<string, OwnerQuoteDto>();
  const view = (id: string): OwnerQuoteView => {
    const q = store.get(id) ?? null;
    const inq = inquirySource.get(id);
    const website = inq?.kind === "quote" ? (inq.pricing ?? null) : null;
    return {
      quote: q,
      website,
      defaults: {
        serviceId: website?.serviceId ?? "",
        serviceName: website?.serviceName ?? "",
        serviceCents: website?.serviceCents ?? null,
        extras: (website?.extras ?? []).map((e) => ({ id: e.id, name: e.name, cents: e.cents })),
      },
      appointmentPriceCents: q?.status === "communicated" ? q.finalCents : null,
    };
  };
  const now = () => new Date().toISOString();
  return {
    reset: () => store.clear(),
    async get(id) {
      return view(id);
    },
    async save(id, draft) {
      const p = quoteDraftSchema.safeParse(draft);
      if (!p.success)
        throw new QuoteApiError("invalid", "", [
          ...new Set(p.error.issues.map((i) => String(i.path[0] ?? "request"))),
        ]);
      const cur = store.get(id);
      if (p.data.expectedRevision !== undefined && p.data.expectedRevision !== (cur?.revision ?? 0))
        throw new QuoteApiError("conflict", "This quote was changed elsewhere.");
      const r = prepareQuote(pricingConfig, p.data, null);
      if (!r.ok) throw new QuoteApiError("invalid", "", r.fields);
      const x = r.prepared;
      const d = p.data;
      const at = now();
      store.set(id, {
        inquiryId: id,
        status: "draft",
        revision: !cur ? 1 : cur.status === "communicated" ? cur.revision + 1 : cur.revision,
        service: { id: d.serviceId, name: x.serviceName, cents: d.serviceCents },
        extras: d.extras,
        additional: d.additional,
        travel: {
          cents: x.travelCents,
          override: x.travelOverride,
          waived: d.travel.waived === true,
          mileage: x.mileage,
        },
        computed: x.totals,
        finalCents: x.finalCents,
        finalExplicit: d.finalExplicit,
        customerNote: d.customerNote,
        communicatedAt: cur?.communicatedAt ?? null,
        history: cur?.history ?? [],
        createdAt: cur?.createdAt ?? at,
        updatedAt: at,
      });
      return view(id);
    },
    async communicate(id) {
      const cur = store.get(id);
      if (!cur) throw new QuoteApiError("not_found", "Save the quote first.");
      if (cur.status === "communicated") return view(id);
      if (cur.finalCents === null) throw new QuoteApiError("incomplete_quote", "");
      const at = now();
      // Same as the Worker: telling the customer moves a New/Contacted inquiry to "quoted".
      const st = inquirySource.get(id)?.status;
      if (st === "new" || st === "contacted") demoSetStatus(id, "quoted");
      store.set(id, {
        ...cur,
        status: "communicated",
        communicatedAt: at,
        updatedAt: at,
        history: [
          ...cur.history,
          { revision: cur.revision, finalCents: cur.finalCents, communicatedAt: at },
        ].slice(-10),
      });
      return view(id);
    },
  };
}

export const demoOwnerQuotes = createDemoOwnerQuotes();
export const liveOwnerQuotes = createLiveOwnerQuotes();
/** Demo mode uses the in-memory twin; staging and production use the Worker API. */
export const getOwnerQuotes = (): OwnerQuoteClient =>
  DEMO_MODE ? demoOwnerQuotes : liveOwnerQuotes;
