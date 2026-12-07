/**
 * Owner-prepared quote: request validation and response types shared by the Worker and the Manager clients.
 *
 * PRICE TYPES (kept apart in the data, never blended):
 *   1. published starting price   src/shared/pricing.ts deriveStartingPrice (public, derived)
 *   2. customer estimate          inquiries.pricing_snapshot (what the website showed; immutable)
 *   3. owner quote                quotes.final_cents (what the owner tells the customer; this module)
 *   4. agreed appointment amount  appointments.price_cents (agreed/published snapshot; NOT revenue)
 *   5. actual completed amount    inquiries.completed_amount_cents (the only revenue figure)
 * Money is integer cents; null means unknown (never 0).
 */
import { z } from "zod";
import { line, para } from "./inquiry";
import type { PricingSnapshot } from "./pricing";

export const QUOTE_STATUSES = ["draft", "communicated"] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

const cents = z.number().int().min(0).max(10_000_000);
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/, "Invalid id");

export const quoteMileageInputSchema = z
  .object({
    /** Driving distance one way, in miles (any number ≥ 0; the fee rounds UP to whole miles). */
    oneWayMiles: z.number().min(0).max(5000),
    /** Override the configured policy for this quote (all optional; fall back to the travel policy). */
    basis: z.enum(["one-way", "round-trip"]).optional(),
    includedMiles: z.number().int().min(0).max(5000).optional(),
    ratePerMileCents: cents.optional(),
  })
  .strict();

/** PUT body: the whole draft (idempotent). Omitted optional parts mean "none". */
export const quoteDraftSchema = z
  .object({
    serviceId: z.union([slug, z.literal("")]).default(""),
    serviceName: line(120).optional(),
    /** Owner's price for the service; null = not decided yet (an unknown component). */
    serviceCents: cents.nullable().default(null),
    extras: z
      .array(z.object({ id: slug, name: line(80).min(1), cents: cents.nullable() }).strict())
      .max(12)
      .default([]),
    additional: z
      .object({ label: line(120).min(1), cents: cents.nullable() })
      .strict()
      .nullable()
      .default(null),
    travel: z
      .object({
        /** Travel amount. With mileage inputs and `override` it replaces the computed fee. */
        cents: cents.nullable().optional(),
        override: z.boolean().optional(),
        waived: z.boolean().optional(),
        mileage: quoteMileageInputSchema.nullable().optional(),
      })
      .strict()
      .default({}),
    /** Owner-typed ALL-INCLUSIVE amount. Required when a mandatory component is unknown. */
    finalCents: cents.nullable().default(null),
    finalExplicit: z.boolean().default(false),
    customerNote: para(1000).default(""),
    /** Optimistic concurrency: the revision the owner was looking at (0 = no quote yet). */
    expectedRevision: z.number().int().min(0).optional(),
  })
  .strict();
export type QuoteDraftInput = z.infer<typeof quoteDraftSchema>;

export interface OwnerQuoteExtra {
  id: string;
  name: string;
  cents: number | null;
}
export interface OwnerQuoteHistoryEntry {
  revision: number;
  finalCents: number;
  communicatedAt: string;
}
export interface OwnerQuoteDto {
  inquiryId: string;
  status: QuoteStatus;
  /** Starts at 1; +1 each time a communicated quote is edited. */
  revision: number;
  service: { id: string; name: string; cents: number | null };
  extras: OwnerQuoteExtra[];
  additional: { label: string; cents: number | null } | null;
  travel: {
    cents: number | null;
    override: boolean;
    waived: boolean;
    mileage: {
      oneWayMiles: number;
      basis: "one-way" | "round-trip";
      includedMiles: number;
      extraMiles: number;
      ratePerMileCents: number;
    } | null;
  };
  /** Computed from the components above, server-side. `totalCents` is null while anything mandatory is unknown. */
  computed: {
    subtotalCents: number;
    totalCents: number | null;
    complete: boolean;
    unknown: string[];
  };
  /** The amount the owner quotes: the computed total, or the owner's explicit all-inclusive amount. */
  finalCents: number | null;
  finalExplicit: boolean;
  customerNote: string;
  communicatedAt: string | null;
  /** Communicated amounts, oldest first (last 10). The last entry is the amount currently communicated. */
  history: OwnerQuoteHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

/** GET /api/owner/inquiries/:id/quote */
export interface OwnerQuoteView {
  quote: OwnerQuoteDto | null;
  /** The immutable website estimate (null for requests made before vehicle pricing). */
  website: PricingSnapshot | null;
  /** Starting values for a new draft (from the website snapshot). Never saved until the owner saves. */
  defaults: {
    serviceId: string;
    serviceName: string;
    serviceCents: number | null;
    extras: OwnerQuoteExtra[];
  };
  /** Prefill for "arrange appointment": the communicated quote's amount, else null. NOT revenue. */
  appointmentPriceCents: number | null;
}

export type QuoteErrorCode =
  "invalid" | "incomplete_quote" | "conflict" | "not_found" | "bad_state";
