/**
 * Vehicle-specific pricing core. PURE (no I/O, no clock, no randomness), shared by the public site, the demo
 * and the Cloudflare Worker, so the browser and the server can never disagree about how a number is made.
 * Contract and rules: docs/QUOTE-PRICING.md.
 *
 * Non-negotiable rules encoded here:
 *  - Money is INTEGER CENTS everywhere. No floats, no rounding of money, no multiplication of prices.
 *  - A missing, invalid or unpriced value is UNKNOWN. It is never 0, never a neighbour's price, never a
 *    "starting at" value standing in for a vehicle price, and never multiplied for a bigger vehicle.
 *  - "other" vehicles never get an invented price: "Personalized quote".
 *  - A subtotal is not a total. `totalCents` is null until every component is known.
 *  - Travel defaults to "confirm" (never assumed free, never assumed charged).
 */

/* ------------------------------------------------------------------------------------------ types */

export const PRICE_CATEGORIES = ["car", "suv", "truck", "large-suv"] as const;
export type PriceCategory = (typeof PRICE_CATEGORIES)[number];
/** Any vehicle id the form can send. "other" is never priced. */
export type VehicleKey = PriceCategory | "other";

/** `serviceId` the customer sends when they have not chosen a package. */
export const HELP_ME_CHOOSE = "help-me-choose";
export const QUOTE_LABEL = "Request a personalized quote";

export type PriceStatus = "priced" | "unpriced" | "unavailable";
export interface CategoryPrice {
  status: PriceStatus;
  /** Present only when status is "priced"; a positive integer. */
  cents?: number;
}
export type ServicePrices = Partial<Record<PriceCategory, CategoryPrice>>;

export type ServiceScope = "interior" | "exterior" | "both" | "unknown";

/**
 * The area a service is focused on, read from the owner's "Focus" text (for example "Interior", "Exterior",
 * "Interior with extra attention", "Inside and outside"). Anything that names neither area is "unknown".
 */
export function scopeFromFocus(focus: unknown): ServiceScope {
  const t = typeof focus === "string" ? focus.toLowerCase() : "";
  const inner = /\b(interior|inside|cabin)\b/.test(t);
  const outer = /\b(exterior|outside)\b/.test(t);
  if (inner && outer) return "both";
  if (inner) return "interior";
  if (outer) return "exterior";
  return "unknown";
}

export interface PricingService {
  /** Stable id (never changes when the service is renamed). */
  id: string;
  name: string;
  visible: boolean;
  /** False = shown (if visible) but cannot be requested right now. */
  available: boolean;
  /** True = a customer may request this service while its price for their vehicle is not set. */
  customQuote: boolean;
  /** Owner hides this service's prices even when prices are confirmed site-wide. */
  hidePrice: boolean;
  order: number;
  /** Stable id of the next package up ("" = none). Never implies what is included. */
  upgradeTo: string;
  /**
   * What area the owner says this service is focused on (derived from the editable "Focus" text; "unknown" or
   * absent when it says nothing usable). Recommendations and upgrades use ONLY this: unknown scope never
   * produces a claim.
   */
  scope?: ServiceScope;
  /** Per vehicle category. An empty object means "not configured": the legacy display text may apply. */
  prices: ServicePrices;
  /** Old single "$75" text. DISPLAY ONLY: never a vehicle price, never used in an estimate. */
  legacy?: { mode: string; price: string };
}

export interface PricingExtra {
  id: string;
  name: string;
  description: string;
  active: boolean;
  /** Base price in cents, or null when missing/invalid (unknown, never 0). */
  cents: number | null;
  /** Optional per-vehicle overrides (positive integer cents). */
  byVehicle: Partial<Record<PriceCategory, number>>;
  /** Service ids this extra can be added to. Empty = offered with no service. */
  appliesTo: string[];
  /** Service ids that already include it: never offered, never charged twice. */
  includedIn: string[];
}

export interface TravelZone {
  name: string;
  /** 5-digit ZIP codes. No ZIP may appear in two zones. */
  zips: string[];
  /** Positive cents, "included" (no fee), or null when missing/invalid (unknown). */
  fee: number | "included" | null;
}
export type MileageBasis = "one-way" | "round-trip";
export interface MileagePolicy {
  perMileCents: number;
  includedMiles: number;
  basis: MileageBasis;
  /** ZIP code -> one-way miles from Hiram (src/content/zip-miles.json). Absent or missing ZIP = unknown. */
  zipMiles?: Record<string, number>;
}
/** Exactly one travel policy applies. */
export type TravelPolicy =
  | { kind: "included" }
  | { kind: "flat"; cents: number | null }
  | { kind: "zip"; zones: TravelZone[] }
  | ({ kind: "mileage" } & MileagePolicy)
  | { kind: "confirm" };
export const DEFAULT_TRAVEL: TravelPolicy = { kind: "confirm" };

export interface PricingConfig {
  services: PricingService[];
  extras: PricingExtra[];
  travel: TravelPolicy;
  /** Whether this build may SHOW prices (price policy: scripts/app-env.mjs). False = every price is hidden. */
  showPrices: boolean;
  /** True when the illustrative sample matrix is in use (demo/staging only, never production). */
  sample: boolean;
}

/** What the customer picked. Everything here is untrusted input until checked. */
export interface PricingSelection {
  vehicle: string;
  /** Stable service id, or HELP_ME_CHOOSE / "" for "not chosen". */
  serviceId: string;
  extraIds: string[];
  zip?: string | undefined;
  /** Owner-side only (distance computed by the owner); the public form never has it. */
  oneWayMiles?: number | undefined;
}

export type LineStatus = "priced" | "included" | "to-confirm" | "personalized";
export interface EstimateLine {
  kind: "service" | "extra" | "travel";
  /** service id / extra id / travel policy kind. */
  id: string;
  label: string;
  /** Cents when known; null when unknown OR included (see status). */
  cents: number | null;
  status: LineStatus;
}
export interface TravelResult {
  status: "included" | "fee" | "to-confirm";
  cents?: number;
  label: string;
}
export interface Estimate {
  lines: EstimateLine[];
  serviceCents: number | null;
  extrasCents: number;
  travel: TravelResult;
  /** Sum of the KNOWN components. Never present this as the total unless `complete`. */
  subtotalCents: number;
  /** Null until every component is known. */
  totalCents: number | null;
  complete: boolean;
  /** "service", "extra:<id>", "travel". Unknown components are never treated as zero. */
  unknown: string[];
  /** Whether this estimate may be shown to customers (price policy). */
  pricesShown: boolean;
}

/* ------------------------------------------------------------------------------------------ money */

/** Largest single price accepted (USD 100,000). A guard against typos, not a business rule. */
export const MAX_PRICE_CENTS = 10_000_000;
const isCents = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n > 0 && n <= MAX_PRICE_CENTS;

/**
 * Parses what an owner types ("125", "$125", "125.5", "125.50") into integer cents WITHOUT floating point.
 * Anything else (blank, "0", negative, 3 decimals, text, "1,250") is invalid → null (unknown, never 0).
 */
export function dollarsToCents(input: unknown): number | null {
  if (typeof input === "number") {
    if (!Number.isInteger(input) || input <= 0) return null; // whole dollars only as a number
    return isCents(input * 100) ? input * 100 : null;
  }
  if (typeof input !== "string") return null;
  const m = /^\$?\s*(\d{1,6})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!m) return null;
  const cents = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || "0");
  return isCents(cents) ? cents : null;
}

/** "$125" or "$125.50" (whole dollars without decimals). */
export function formatCents(cents: number): string {
  const d = Math.floor(cents / 100);
  const c = cents % 100;
  const grouped = String(d).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return c === 0 ? `$${grouped}` : `$${grouped}.${String(c).padStart(2, "0")}`;
}

/* ------------------------------------------------------------------------------------ categories */

export function isPriceCategory(v: unknown): v is PriceCategory {
  return typeof v === "string" && (PRICE_CATEGORIES as readonly string[]).includes(v);
}

/** The price entry for a vehicle category, with `cents` re-validated. Never throws, never invents. */
export function categoryPrice(
  service: Pick<PricingService, "prices">,
  vehicle: string,
): CategoryPrice | null {
  if (!isPriceCategory(vehicle)) return null; // "other" and unknown vehicles have no price entry
  const p = service.prices[vehicle];
  if (!p) return null;
  if (p.status === "priced")
    return isCents(p.cents) ? { status: "priced", cents: p.cents } : { status: "unpriced" };
  return { status: p.status === "unavailable" ? "unavailable" : "unpriced" };
}

/** True when the owner has configured per-vehicle prices for this service (even "not offered"). */
export function hasConfiguredPrices(service: Pick<PricingService, "prices">): boolean {
  return PRICE_CATEGORIES.some((c) => service.prices[c] !== undefined);
}

export type VehiclePrice =
  | { state: "priced"; cents: number }
  | { state: "unpriced" } // not set yet (or invalid, or hidden): "Price to be confirmed"
  | { state: "unavailable" } // this service is not offered for this vehicle
  | { state: "personalized" }; // "other" vehicle: always a personalized quote

/**
 * Price of `service` for `vehicle`. Hidden prices (price policy, or the service's own hide switch) come
 * back as "unpriced" so no caller can leak or compute with them.
 */
export function priceFor(
  service: PricingService,
  vehicle: string,
  opts: { showPrices?: boolean } = {},
): VehiclePrice {
  if (!isPriceCategory(vehicle)) return { state: "personalized" };
  const p = categoryPrice(service, vehicle);
  if (!p) return { state: "unpriced" };
  if (p.status === "unavailable") return { state: "unavailable" };
  if (p.status !== "priced" || p.cents === undefined) return { state: "unpriced" };
  if (opts.showPrices === false || service.hidePrice) return { state: "unpriced" };
  return { state: "priced", cents: p.cents };
}

/**
 * Lowest valid published price over the categories this service is offered in (excludes unavailable,
 * unpriced and invalid). Null → "Request a personalized quote". This is the ONLY source of a
 * "Starting at" amount; there is no separately typed starting price.
 */
export function deriveStartingPrice(
  service: Pick<PricingService, "prices">,
): { cents: number; category: PriceCategory } | null {
  let best: { cents: number; category: PriceCategory } | null = null;
  for (const c of PRICE_CATEGORIES) {
    const p = categoryPrice(service, c);
    if (p?.status === "priced" && p.cents !== undefined && (!best || p.cents < best.cents))
      best = { cents: p.cents, category: c };
  }
  return best;
}

export interface StartingPriceDisplay {
  kind: "derived" | "legacy" | "quote";
  cents?: number;
  /** "Starting at $75", the legacy text, or the quote wording. */
  text: string;
}

/**
 * What a card/list shows as the service's price. Order: prices hidden → quote wording; per-vehicle prices
 * configured → derived "Starting at" (or quote wording when none is valid; the legacy text is NOT used once
 * the owner has configured per-vehicle prices); not configured → the legacy text (display only).
 */
export function startingPriceDisplay(
  config: Pick<PricingConfig, "showPrices">,
  service: PricingService,
): StartingPriceDisplay {
  const quote: StartingPriceDisplay = { kind: "quote", text: QUOTE_LABEL };
  if (!config.showPrices || service.hidePrice) return quote;
  if (hasConfiguredPrices(service)) {
    const d = deriveStartingPrice(service);
    return d
      ? { kind: "derived", cents: d.cents, text: `Starting at ${formatCents(d.cents)}` }
      : quote;
  }
  const l = service.legacy;
  const p = l?.price.trim() ?? "";
  if (l && p && l.mode === "fixed") return { kind: "legacy", text: p };
  if (l && p && l.mode === "starting") return { kind: "legacy", text: `Starting at ${p}` };
  return quote;
}

/* ------------------------------------------------------------------------------------- selection */

export type SelectionProblemCode =
  | "vehicle_invalid"
  | "service_unknown"
  | "service_hidden"
  | "service_unavailable"
  | "vehicle_not_offered"
  | "service_needs_price"
  | "extra_invalid"
  | "zip_invalid";
export interface SelectionProblem {
  code: SelectionProblemCode;
  /** Service/extra id the problem is about, when there is one. */
  id?: string;
}

const ZIP_RE = /^\d{5}$/;
export const isZip = (v: unknown): v is string => typeof v === "string" && ZIP_RE.test(v);
const VEHICLES: readonly string[] = [...PRICE_CATEGORIES, "other"];
export const isVehicleKey = (v: unknown): v is VehicleKey =>
  typeof v === "string" && VEHICLES.includes(v);
export const isServiceChosen = (serviceId: string) => !!serviceId && serviceId !== HELP_ME_CHOOSE;

export const findService = (config: Pick<PricingConfig, "services">, id: string) =>
  config.services.find((s) => s.id === id);

export type ExtraRemovalReason =
  "unknown" | "inactive" | "not_for_service" | "included_in_service" | "duplicate";
export interface RemovedExtra {
  id: string;
  reason: ExtraRemovalReason;
}

/** Why `extra` can or cannot be added to `serviceId` (null = it can). */
function extraProblem(
  extra: PricingExtra | undefined,
  serviceId: string,
): ExtraRemovalReason | null {
  if (!extra) return "unknown";
  if (!extra.active) return "inactive";
  if (isServiceChosen(serviceId) && extra.includedIn.includes(serviceId))
    return "included_in_service";
  if (
    isServiceChosen(serviceId) ? !extra.appliesTo.includes(serviceId) : extra.appliesTo.length > 0
  )
    return "not_for_service";
  return null;
}

/**
 * Extras that may be offered with this service. Inactive, already-included and non-applicable extras are
 * not offered. With no package chosen yet, only extras that are not tied to specific services are offered.
 */
export function applicableExtras(
  config: Pick<PricingConfig, "extras">,
  service: Pick<PricingService, "id"> | string | null | undefined,
): PricingExtra[] {
  const id = typeof service === "string" ? service : (service?.id ?? "");
  return config.extras.filter((e) => extraProblem(e, id) === null);
}

/**
 * Extras worth advertising: switched on, and (when tied to services) at least one of those services can still be
 * requested. Hiding or pausing every such service takes the add-on off the site too.
 */
export function advertisedExtras(
  config: Pick<PricingConfig, "extras" | "services">,
): PricingExtra[] {
  const open = config.services.filter((s) => s.visible && s.available);
  return config.extras.filter(
    (e) => e.active && (!e.appliesTo.length || open.some((s) => extraProblem(e, s.id) === null)),
  );
}

/**
 * Drops every selected extra that is no longer valid (unknown/inactive, not for this service, already
 * included in it, or listed twice). Returns the cleaned selection AND what was removed so the UI can say so.
 */
export function removeInvalidExtras<T extends { serviceId: string; extraIds: string[] }>(
  selection: T,
  config: Pick<PricingConfig, "extras">,
): { selection: T; removed: RemovedExtra[] } {
  const removed: RemovedExtra[] = [];
  const keep: string[] = [];
  for (const id of selection.extraIds) {
    if (keep.includes(id)) {
      removed.push({ id, reason: "duplicate" });
      continue;
    }
    const reason = extraProblem(
      config.extras.find((e) => e.id === id),
      selection.serviceId,
    );
    if (reason) removed.push({ id, reason });
    else keep.push(id);
  }
  return { selection: { ...selection, extraIds: keep }, removed };
}

/** Everything wrong with a selection against the canonical config (empty = acceptable). */
export function validateSelection(config: PricingConfig, s: PricingSelection): SelectionProblem[] {
  const out: SelectionProblem[] = [];
  if (!isVehicleKey(s.vehicle)) out.push({ code: "vehicle_invalid" });
  if (s.zip !== undefined && s.zip !== "" && !isZip(s.zip)) out.push({ code: "zip_invalid" });
  if (isServiceChosen(s.serviceId)) {
    const svc = findService(config, s.serviceId);
    if (!svc) out.push({ code: "service_unknown", id: s.serviceId });
    else if (!svc.visible) out.push({ code: "service_hidden", id: s.serviceId });
    else if (!svc.available) out.push({ code: "service_unavailable", id: s.serviceId });
    else if (isPriceCategory(s.vehicle)) {
      const p = categoryPrice(svc, s.vehicle);
      if (p?.status === "unavailable") out.push({ code: "vehicle_not_offered", id: s.serviceId });
      else if (p?.status !== "priced" && !svc.customQuote)
        out.push({ code: "service_needs_price", id: s.serviceId });
    }
  }
  const { removed } = removeInvalidExtras({ serviceId: s.serviceId, extraIds: s.extraIds }, config);
  for (const r of removed) out.push({ code: "extra_invalid", id: r.id });
  return out;
}

/* ---------------------------------------------------------------------------------------- mileage */

export type MileageFee =
  | {
      ok: true;
      /** Miles the policy counts (one-way: rounded-up distance; round-trip: rounded-up 2x distance). */
      billableMiles: number;
      includedMiles: number;
      extraMiles: number;
      perMileCents: number;
      /** Fee before owner adjustments. */
      computedCents: number;
      /** The fee that applies: 0 when waived, the override when set, else computedCents. */
      feeCents: number;
      waived: boolean;
      overridden: boolean;
    }
  | { ok: false; reason: "invalid_miles" | "invalid_policy" | "invalid_override" };

/**
 * Mileage travel fee, in integer cents. Documented rounding: the distance the policy counts is ROUNDED UP to
 * a whole mile (12.1 → 13; round-trip counts 2 × the one-way distance, then rounds up, so 6.2 one-way is 13
 * round-trip). Only miles BEYOND `includedMiles` are charged (below or exactly at the allowance = no fee).
 * Precedence: `waive` (fee 0) > `override` (owner's exact cents) > computed. Never throws.
 */
export function computeMileageFee(o: {
  oneWayMiles: number;
  policy: MileagePolicy;
  override?: number | null | undefined;
  waive?: boolean | undefined;
}): MileageFee {
  const { oneWayMiles, policy } = o;
  if (
    typeof oneWayMiles !== "number" ||
    !Number.isFinite(oneWayMiles) ||
    oneWayMiles < 0 ||
    oneWayMiles > 5000
  )
    return { ok: false, reason: "invalid_miles" };
  if (
    !Number.isSafeInteger(policy.perMileCents) ||
    policy.perMileCents < 0 ||
    !Number.isSafeInteger(policy.includedMiles) ||
    policy.includedMiles < 0 ||
    (policy.basis !== "one-way" && policy.basis !== "round-trip")
  )
    return { ok: false, reason: "invalid_policy" };
  if (
    o.override !== undefined &&
    o.override !== null &&
    !(Number.isSafeInteger(o.override) && o.override >= 0)
  )
    return { ok: false, reason: "invalid_override" };
  const raw = policy.basis === "round-trip" ? oneWayMiles * 2 : oneWayMiles;
  const billableMiles = Math.max(0, Math.ceil(raw - 1e-9)) || 0; // 1e-9 absorbs binary representation noise (e.g. 6.1*2)
  const extraMiles = Math.max(0, billableMiles - policy.includedMiles);
  const computedCents = extraMiles * policy.perMileCents;
  const waived = o.waive === true;
  const overridden = !waived && o.override !== undefined && o.override !== null;
  return {
    ok: true,
    billableMiles,
    includedMiles: policy.includedMiles,
    extraMiles,
    perMileCents: policy.perMileCents,
    computedCents,
    feeCents: waived ? 0 : overridden ? (o.override as number) : computedCents,
    waived,
    overridden,
  };
}

/* ---------------------------------------------------------------------------------------- travel */

/** ZIP-code collisions between zones (a ZIP in two zones, a malformed ZIP, a duplicate within a zone). */
export function zoneConflicts(zones: TravelZone[]): string[] {
  const seen = new Map<string, string>();
  const out: string[] = [];
  for (const z of zones)
    for (const zip of z.zips) {
      if (!isZip(zip)) out.push(`${z.name || "zone"}: "${zip}" is not a 5-digit ZIP code`);
      else if (seen.has(zip))
        out.push(
          seen.get(zip) === z.name
            ? `${z.name || "zone"}: ${zip} is listed twice`
            : `${zip} is in both "${seen.get(zip)}" and "${z.name}"`,
        );
      else seen.set(zip, z.name);
    }
  return out;
}

const confirmTravel = (label = "Travel to be confirmed"): TravelResult => ({
  status: "to-confirm",
  label,
});

/** Travel for one selection under the configured policy. Unknown stays unknown: never assumed free. */
export function travelFor(
  policy: TravelPolicy,
  s: Pick<PricingSelection, "zip" | "oneWayMiles">,
): TravelResult {
  switch (policy.kind) {
    case "included":
      return { status: "included", label: "Travel included" };
    case "flat":
      return isCents(policy.cents)
        ? { status: "fee", cents: policy.cents, label: "Travel fee" }
        : confirmTravel();
    case "zip": {
      if (zoneConflicts(policy.zones).length) return confirmTravel(); // invalid config never guesses
      if (!isZip(s.zip)) return confirmTravel("Travel to be confirmed (add your ZIP code)");
      const zone = policy.zones.find((z) => z.zips.includes(s.zip as string));
      if (!zone) return confirmTravel("Travel to be confirmed (ZIP code outside our listed areas)");
      if (zone.fee === "included") return { status: "included", label: "Travel included" };
      return isCents(zone.fee)
        ? { status: "fee", cents: zone.fee, label: `Travel fee (${zone.name || "your area"})` }
        : confirmTravel();
    }
    case "mileage": {
      // The public form never knows a driving distance: without miles the fee is not guessed.
      const miles = s.oneWayMiles ?? (isZip(s.zip) ? policy.zipMiles?.[s.zip] : undefined);
      if (miles === undefined) return confirmTravel("Travel confirmed with your price");
      const f = computeMileageFee({ oneWayMiles: miles, policy });
      if (!f.ok) return confirmTravel();
      return f.feeCents > 0
        ? { status: "fee", cents: f.feeCents, label: "Travel fee" }
        : { status: "included", label: "Travel included" };
    }
    default:
      return confirmTravel();
  }
}

/* ------------------------------------------------------------------------------------- estimate */

/** Price of an extra for a vehicle: a valid override wins, else the base price, else unknown (null). */
export function extraPriceFor(extra: PricingExtra, vehicle: string): number | null {
  if (isPriceCategory(vehicle)) {
    const o = extra.byVehicle[vehicle];
    if (isCents(o)) return o;
  }
  return isCents(extra.cents) ? extra.cents : null;
}

/**
 * The estimate for a selection. NEVER throws and never treats an unknown component as zero. An invalid
 * selection (unknown service, bad vehicle) simply yields unknown components; use `validateSelection` /
 * `removeInvalidExtras` first when the selection must be rejected or repaired.
 */
export function computeEstimate(config: PricingConfig, selection: PricingSelection): Estimate {
  const show = config.showPrices;
  const lines: EstimateLine[] = [];
  const unknown: string[] = [];
  let subtotal = 0;

  // service
  const chosen = isServiceChosen(selection.serviceId);
  const svc = chosen ? findService(config, selection.serviceId) : undefined;
  let serviceCents: number | null = null;
  if (!svc) {
    unknown.push("service");
    lines.push({
      kind: "service",
      id: chosen ? selection.serviceId : HELP_ME_CHOOSE,
      label: chosen ? "Service" : "Service to be chosen with you",
      cents: null,
      status: "to-confirm",
    });
  } else {
    const p = priceFor(svc, selection.vehicle, { showPrices: show });
    if (p.state === "priced") {
      serviceCents = p.cents;
      subtotal += p.cents;
      lines.push({
        kind: "service",
        id: svc.id,
        label: svc.name,
        cents: p.cents,
        status: "priced",
      });
    } else {
      unknown.push("service");
      lines.push({
        kind: "service",
        id: svc.id,
        label: svc.name,
        cents: null,
        status: p.state === "personalized" ? "personalized" : "to-confirm",
      });
    }
  }

  // extras (only valid ones; invalid ones are the caller's to reject or remove)
  let extrasCents = 0;
  const { selection: clean } = removeInvalidExtras(
    { serviceId: selection.serviceId, extraIds: selection.extraIds },
    config,
  );
  for (const id of clean.extraIds) {
    const e = config.extras.find((x) => x.id === id)!;
    const c = show ? extraPriceFor(e, selection.vehicle) : null;
    if (c === null) {
      unknown.push(`extra:${id}`);
      lines.push({ kind: "extra", id, label: e.name, cents: null, status: "to-confirm" });
    } else {
      extrasCents += c;
      subtotal += c;
      lines.push({ kind: "extra", id, label: e.name, cents: c, status: "priced" });
    }
  }

  // travel
  const travel: TravelResult = show ? travelFor(config.travel, selection) : confirmTravel();
  if (travel.status === "to-confirm") unknown.push("travel");
  if (travel.status === "fee") subtotal += travel.cents!;
  lines.push({
    kind: "travel",
    id: config.travel.kind,
    label: travel.label,
    cents: travel.status === "fee" ? travel.cents! : null,
    status:
      travel.status === "fee" ? "priced" : travel.status === "included" ? "included" : "to-confirm",
  });

  const complete = unknown.length === 0;
  return {
    lines,
    serviceCents,
    extrasCents,
    travel,
    subtotalCents: subtotal,
    totalCents: complete ? subtotal : null,
    complete,
    unknown,
    pricesShown: show,
  };
}

/* ---------------------------------------------------------------------------------- recommendation */

export const CONCERN_TO_AREA: Record<string, "interior" | "exterior" | "both" | "none" | "unsure"> =
  {
    interior: "interior",
    "pet-hair": "interior",
    stains: "interior",
    exterior: "exterior",
    both: "both",
    "inside-and-outside": "both",
    unsure: "unsure",
    everyday: "none", // everyday dirt carries no signal about where: it never forces a package
  };
export interface Recommendation {
  /** A stable service id that is visible and available, or HELP_ME_CHOOSE. */
  serviceId: string;
  /** The concern ids that decided it (for the UI's "because you told us ..."). */
  basis: string[];
  /**
   * Why there is no single service: "unsure" (the customer asked for advice), "combination" (they need the inside
   * AND the outside and no configured service is focused on both: Bob recommends the right combination), or
   * "none" (nothing conclusive, or the matching service is hidden, unavailable or has no stated focus).
   */
  reason?: "unsure" | "combination" | "none";
}

/** The areas a customer's concerns point at. "everyday" carries no signal about where. */
export function areasFromConcerns(concerns: readonly string[]): Set<"interior" | "exterior"> {
  const out = new Set<"interior" | "exterior">();
  for (const c of concerns) {
    const a = CONCERN_TO_AREA[c];
    if (a === "interior" || a === "both") out.add("interior");
    if (a === "exterior" || a === "both") out.add("exterior");
  }
  return out;
}

type Recommendable = Pick<PricingService, "id" | "visible" | "available"> &
  Partial<Pick<PricingService, "scope" | "order">>;

/**
 * Deterministic starting suggestion from the customer's concerns, driven by what each configured service says it
 * is focused on (`scope`). It only points at a service; it never says what the service includes.
 *  - exterior only: the first offered exterior-focused service; interior/pet-hair/stains only: the first
 *    interior-focused one.
 *  - the inside AND the outside (Inside and outside, or interior-type plus exterior): a service focused on both
 *    when one is configured; otherwise no single service is claimed to cover both: "combination" (Bob
 *    recommends the right combination).
 *  - Not sure, nothing conclusive, or no matching offered service: help-me-choose.
 * A service whose focus is unknown is never recommended.
 */
export function recommendService(
  concerns: readonly string[],
  services: readonly Recommendable[],
): Recommendation {
  const none: Recommendation = { serviceId: HELP_ME_CHOOSE, basis: [], reason: "none" };
  if (concerns.includes("unsure"))
    return { serviceId: HELP_ME_CHOOSE, basis: ["unsure"], reason: "unsure" };
  const areas = areasFromConcerns(concerns);
  if (areas.size === 0) return none;
  const basis = concerns.filter((c) => CONCERN_TO_AREA[c] !== "none");
  const offered = services
    .filter((s) => s.visible && s.available)
    .sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
  const want: ServiceScope =
    areas.size === 2 ? "both" : areas.has("interior") ? "interior" : "exterior";
  const hit = offered.find((s) => s.scope === want);
  if (hit) return { serviceId: hit.id, basis };
  return { serviceId: HELP_ME_CHOOSE, basis, reason: want === "both" ? "combination" : "none" };
}

/** A part of the customer's request that the selected service is not focused on (no claim when unknown). */
export interface CoverageGap {
  /** The area the customer mentioned that the chosen service does not focus on. */
  missing: "interior" | "exterior";
  /** The service's own stated focus. */
  scope: "interior" | "exterior";
}

/**
 * Whether the selected service leaves out something the customer asked for. Only a service with a KNOWN focus
 * can leave something out; an unknown focus says nothing. Used to explain, never to change the selection.
 */
export function coverageGap(
  config: Pick<PricingConfig, "services">,
  serviceId: string,
  concerns: readonly string[],
): CoverageGap | null {
  const svc = findService(config, serviceId);
  if (!svc || (svc.scope !== "interior" && svc.scope !== "exterior")) return null;
  const areas = areasFromConcerns(concerns);
  const other = svc.scope === "interior" ? "exterior" : "interior";
  return areas.has(other) ? { missing: other, scope: svc.scope } : null;
}

/* ------------------------------------------------------------------------------------- upgrade */

export interface TierUpgrade {
  fromId: string;
  toId: string;
  toName: string;
  fromCents: number;
  toCents: number;
  /** toCents - fromCents, always positive. */
  differenceCents: number;
}

/**
 * An upgrade is only an upgrade when the next service keeps what the customer asked for: it must have the same
 * stated focus, or be focused on both areas. An unknown focus on either side proves nothing, so no upgrade is
 * offered. A service with a different focus is an alternative, never an upgrade.
 */
export function upgradePreservesScope(
  from: Pick<PricingService, "scope">,
  to: Pick<PricingService, "scope">,
): boolean {
  const f = from.scope;
  const t = to.scope;
  if (!f || !t || f === "unknown" || t === "unknown") return false;
  return t === f || t === "both";
}

/**
 * One relevant package upgrade for the selected service and vehicle, with the vehicle-specific price and the
 * honest price difference. Null unless the owner linked an upgrade, both services are visible and available,
 * and BOTH prices for this vehicle are known and the upgrade costs more. Never states what is included.
 */
export function nextTierUpgrade(
  config: PricingConfig,
  selectedServiceId: string,
  vehicle: string,
): TierUpgrade | null {
  const from = findService(config, selectedServiceId);
  if (!from || !from.upgradeTo || from.upgradeTo === from.id) return null;
  const to = findService(config, from.upgradeTo);
  if (!to || !to.visible || !to.available || !from.visible || !from.available) return null;
  if (!upgradePreservesScope(from, to)) return null;
  const a = priceFor(from, vehicle, { showPrices: config.showPrices });
  const b = priceFor(to, vehicle, { showPrices: config.showPrices });
  if (a.state !== "priced" || b.state !== "priced" || b.cents <= a.cents) return null;
  return {
    fromId: from.id,
    toId: to.id,
    toName: to.name,
    fromCents: a.cents,
    toCents: b.cents,
    differenceCents: b.cents - a.cents,
  };
}

/* ------------------------------------------------------------------------------- pricing version */

/** Canonical JSON: object keys sorted, arrays in given order. */
function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(v) ?? "null";
}

/** 53-bit non-cryptographic string hash (cyrb53). A change detector, never a secret or an integrity proof. */
function hash53(str: string, seed = 0): number {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/**
 * The part of the config that customers can see and that decides a price: ids, flags, per-vehicle prices,
 * extras, travel, and whether prices are shown. Names, descriptions and photos are deliberately NOT in it
 * (a typo fix must not invalidate every open form). When prices are not shown, NO money is included, so
 * editing unpublished prices never changes the public version and never leaks through it.
 */
export function publicPricingView(config: PricingConfig): unknown {
  const money = config.showPrices;
  return {
    show: config.showPrices,
    sample: config.sample,
    services: [...config.services]
      .sort((a, b) => (a.id < b.id ? -1 : 1))
      .map((s) => ({
        id: s.id,
        visible: s.visible,
        available: s.available,
        customQuote: s.customQuote,
        hide: s.hidePrice,
        up: s.upgradeTo,
        prices: PRICE_CATEGORIES.map((c) => {
          const p = categoryPrice(s, c);
          if (!p) return [c];
          const shown = money && !s.hidePrice;
          // Unpublished prices are indistinguishable from "not priced yet" in the version (and on the wire).
          return [
            c,
            p.status === "priced" && !shown ? "unpriced" : p.status,
            shown ? (p.cents ?? null) : null,
          ];
        }),
      })),
    extras: [...config.extras]
      .sort((a, b) => (a.id < b.id ? -1 : 1))
      .map((e) => ({
        id: e.id,
        active: e.active,
        cents: money ? e.cents : null,
        by: money ? e.byVehicle : {},
        applies: [...e.appliesTo].sort(),
        incl: [...e.includedIn].sort(),
      })),
    travel: money ? config.travel : { kind: config.travel.kind },
  };
}

/** Deterministic version of the public pricing config ("p1-" + 14 hex digits). */
export function pricingVersionOf(config: PricingConfig): string {
  return `p1-${hash53(canon(publicPricingView(config)))
    .toString(16)
    .padStart(14, "0")}`;
}

/* ------------------------------------------------------------------------------------- snapshot */

export const SNAPSHOT_VERSION = 1;
/** What the customer was shown at submission. Stored once; never recomputed from a later config. */
export interface PricingSnapshot {
  v: typeof SNAPSHOT_VERSION;
  pricingVersion: string;
  /** True when the sample matrix produced it (demo/staging only). */
  sample: boolean;
  pricesShown: boolean;
  vehicle: string;
  /** "" when no package was chosen (help me choose). */
  serviceId: string;
  /** Name at the time of the request (renaming later does not change it). */
  serviceName: string;
  serviceCents: number | null;
  extras: { id: string; name: string; cents: number | null }[];
  travel: {
    policy: TravelPolicy["kind"];
    status: TravelResult["status"];
    cents: number | null;
    label: string;
    zip: string;
  };
  subtotalCents: number;
  totalCents: number | null;
  complete: boolean;
  unknown: string[];
  /** ISO time the snapshot was taken. */
  at: string;
}

export function buildSnapshot(
  config: PricingConfig,
  selection: PricingSelection,
  estimate: Estimate,
  at: string,
): PricingSnapshot {
  const svc = isServiceChosen(selection.serviceId)
    ? findService(config, selection.serviceId)
    : undefined;
  return {
    v: SNAPSHOT_VERSION,
    pricingVersion: pricingVersionOf(config),
    sample: config.sample,
    pricesShown: estimate.pricesShown,
    vehicle: selection.vehicle,
    serviceId: svc?.id ?? "",
    serviceName: svc?.name ?? "",
    serviceCents: estimate.serviceCents,
    extras: estimate.lines
      .filter((l) => l.kind === "extra")
      .map((l) => ({ id: l.id, name: l.label, cents: l.cents })),
    travel: {
      policy: config.travel.kind,
      status: estimate.travel.status,
      cents: estimate.travel.cents ?? null,
      label: estimate.travel.label,
      zip: isZip(selection.zip) ? selection.zip : "",
    },
    subtotalCents: estimate.subtotalCents,
    totalCents: estimate.totalCents,
    complete: estimate.complete,
    unknown: [...estimate.unknown],
    at,
  };
}

/** The numbers the browser displayed, sent only so the server can notice a mismatch. NEVER trusted. */
export interface EstimateSeen {
  subtotalCents: number;
  totalCents: number | null;
}

/** True when what the customer saw equals the server's recomputation. */
export function estimateMatches(seen: EstimateSeen, server: Estimate): boolean {
  return seen.subtotalCents === server.subtotalCents && seen.totalCents === server.totalCents;
}

/* ------------------------------------------------------------------------------ public projection */

/**
 * The config as it may be sent to a browser. When prices are not shown, EVERY amount is removed (prices, extras,
 * travel fees, legacy text) so an unpublished price can never leave the Worker. `pricingVersionOf` of the result
 * equals `pricingVersionOf(config)`, so a client may use either.
 */
export function publicPricingConfig(config: PricingConfig): PricingConfig {
  if (config.showPrices) return config;
  const strip = (s: PricingService): PricingService => ({
    ...s,
    prices: Object.fromEntries(
      PRICE_CATEGORIES.flatMap((c) => {
        const p = categoryPrice(s, c);
        return p ? [[c, { status: p.status === "priced" ? "unpriced" : p.status }]] : [];
      }),
    ) as ServicePrices,
    legacy: { mode: "", price: "" },
  });
  const travel: TravelPolicy =
    config.travel.kind === "zip"
      ? { kind: "zip", zones: config.travel.zones.map((z) => ({ ...z, fee: null })) }
      : config.travel.kind === "flat"
        ? { kind: "flat", cents: null }
        : config.travel.kind === "mileage"
          ? { kind: "mileage", perMileCents: 0, includedMiles: 0, basis: "one-way" }
          : config.travel;
  return {
    ...config,
    services: config.services.map(strip),
    extras: config.extras.map((e) => ({ ...e, cents: null, byVehicle: {} })),
    travel,
  };
}

/**
 * The one sentence every customer page uses for Bob's distance charge ("" when travel is not charged by mile).
 * The amount appears only where prices do.
 */
export function travelRuleText(config: PricingConfig): string {
  const t = config.travel;
  if (t.kind !== "mileage") return "";
  if (!config.showPrices || t.includedMiles <= 0)
    return "Farther out from Hiram, GA? There may be a travel charge.";
  const way = t.basis === "round-trip" ? "round trip" : "one way";
  return `Travel is free for ${t.includedMiles} miles around Hiram, GA. Farther than that is ${formatCents(t.perMileCents)} per extra mile, ${way}.`;
}
