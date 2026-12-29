/**
 * Turns the owner-edited content files (services.json, extras.json, travel.json, as Pages CMS saves them) into
 * the typed integer-cents PricingConfig. Used by the site (src/content/index.ts) AND the Worker
 * (worker/src/pricing.ts) so both build the SAME config from the SAME files.
 *
 * Content stores money as TEXT dollars ("125", "$125.50") because a CMS number field is a float; this module
 * parses it to integer cents without floating point. Anything that does not parse is UNKNOWN (and reported in
 * `issues`), never 0.
 *
 * Legacy compatibility: `price` / `priceMode` remain in services.json and keep rendering until a service has
 * per-vehicle prices. They are carried as `legacy` (display only) and are NEVER turned into a vehicle price.
 */
import {
  DEFAULT_TRAVEL,
  PRICE_CATEGORIES,
  dollarsToCents,
  scopeFromFocus,
  zoneConflicts,
  type CategoryPrice,
  type MileageBasis,
  type PriceCategory,
  type PricingConfig,
  type PricingExtra,
  type PricingService,
  type ServicePrices,
  type TravelPolicy,
  type TravelZone,
} from "./pricing";
import { SAMPLE_EXTRAS, SAMPLE_PRICES, SAMPLE_UPGRADES } from "./pricing-sample";
import { slugify, withServiceIds } from "./service-ids";

export interface PricingIssue {
  /** Where, in plain words ("services.interior-refresh.suv"). */
  where: string;
  message: string;
}

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {};
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const strList = (v: unknown): string[] =>
  Array.isArray(v)
    ? v
        .filter((x): x is string => typeof x === "string")
        .map((x) => x.trim())
        .filter(Boolean)
    : [];

/* -------------------------------------------------------------------------------------- services */

/** Per-vehicle prices from the CMS shape. {} = not configured at all (legacy display may apply). */
export function normalizeServicePrices(
  raw: unknown,
  where: string,
  issues: PricingIssue[],
): ServicePrices {
  const r = rec(raw);
  const same = str(r["samePrice"]);
  const cats = PRICE_CATEGORIES.map((c) => [c, rec(r[c])] as const);
  const configured = !!same || cats.some(([, e]) => !!str(e["status"]) || !!str(e["amount"]));
  if (!configured) return {};
  const out: ServicePrices = {};
  for (const [c, e] of cats) {
    const status = str(e["status"]);
    const here = `${where}.${c}`;
    let p: CategoryPrice;
    if (status === "unavailable") p = { status: "unavailable" };
    else if (status === "unpriced") p = { status: "unpriced" };
    else {
      const amount = str(e["amount"]) || same;
      if (!amount) p = { status: "unpriced" };
      else {
        const cents = dollarsToCents(amount);
        if (cents === null) {
          issues.push({
            where: here,
            message: `"${amount}" is not a valid price; treated as not priced yet.`,
          });
          p = { status: "unpriced" };
        } else p = { status: "priced", cents };
      }
    }
    out[c] = p;
  }
  return out;
}

export function normalizeServices(
  rawServices: unknown,
  issues: PricingIssue[],
  sample: boolean,
): PricingService[] {
  const list = (Array.isArray(rawServices) ? rawServices : [])
    .map(rec)
    .map((s) => ({ ...s, id: str(s["id"]), name: str(s["name"]) }))
    .filter((s) => s.name)
    .map((s, i) => ({ ...s, order: i + 1 }));
  // Display order = the owner's list position. An item without a (unique) permanent id is not priced or
  // requestable until the publish helper has written one (scripts/ensure-service-ids.mjs).
  const resolved = withServiceIds(list as { id: string; name: string }[]);
  for (const s of resolved)
    if (!s.id)
      issues.push({
        where: `services.${s.name}`,
        message:
          "No permanent id yet (or a duplicate): not offered for booking until one is saved.",
      });
  return resolved
    .filter((s) => s.id)
    .map((s0) => {
      const s = s0 as unknown as Rec & { id: string; name: string };
      let prices = normalizeServicePrices(s["prices"], `services.${s.id}`, issues);
      let upgradeTo = str(s["upgradeTo"]);
      if (sample && !Object.keys(prices).length && SAMPLE_PRICES[s.id]) {
        const m = SAMPLE_PRICES[s.id]!;
        prices = Object.fromEntries(
          PRICE_CATEGORIES.map((c) => [c, { status: "priced", cents: m[c] } as CategoryPrice]),
        ) as ServicePrices;
      }
      if (sample && !upgradeTo) upgradeTo = SAMPLE_UPGRADES[s.id] ?? "";
      return {
        id: s.id,
        name: s.name,
        visible: s["visible"] === true,
        available: s["unavailable"] !== true,
        customQuote: s["customQuote"] === true,
        hidePrice: s["hidePrice"] === true,
        order: s["order"] as number,
        upgradeTo,
        scope: scopeFromFocus(s["focus"]),
        prices,
        legacy: { mode: str(s["priceMode"]), price: str(s["price"]) },
      };
    });
}

/* ---------------------------------------------------------------------------------------- extras */

export function normalizeExtras(rawExtras: unknown, issues: PricingIssue[]): PricingExtra[] {
  const seen = new Set<string>();
  const out: PricingExtra[] = [];
  for (const e of (Array.isArray(rawExtras) ? rawExtras : []).map(rec)) {
    const id = str(e["id"]);
    const name = str(e["name"]);
    if (!id || !name) continue;
    if (seen.has(id)) {
      issues.push({
        where: `extras.${id}`,
        message: "Duplicate extra id; the later one is ignored.",
      });
      continue;
    }
    seen.add(id);
    const baseText = str(e["amount"]);
    const base = baseText ? dollarsToCents(baseText) : null;
    if (baseText && base === null)
      issues.push({
        where: `extras.${id}`,
        message: `"${baseText}" is not a valid price; treated as not priced.`,
      });
    const byVehicle: Partial<Record<PriceCategory, number>> = {};
    const vr = rec(e["vehicleAmounts"]);
    for (const c of PRICE_CATEGORIES) {
      const t = str(vr[c]);
      if (!t) continue;
      const cents = dollarsToCents(t);
      if (cents === null)
        issues.push({
          where: `extras.${id}.${c}`,
          message: `"${t}" is not a valid price; ignored.`,
        });
      else byVehicle[c] = cents;
    }
    out.push({
      id,
      name,
      description: str(e["description"]),
      active: e["active"] === true,
      cents: base,
      byVehicle,
      appliesTo: strList(e["appliesTo"]),
      includedIn: strList(e["includedIn"]),
    });
  }
  return out;
}

/* ---------------------------------------------------------------------------------------- travel */

const splitZips = (list: unknown): string[] =>
  strList(list).flatMap((s) => s.split(/[\s,;]+/).filter(Boolean));

/** Exactly one travel policy. Unset/unknown/invalid → "confirm" (never assumed free, never assumed charged). */
export function normalizeTravel(raw: unknown, issues: PricingIssue[]): TravelPolicy {
  const r = rec(raw);
  const kind = str(r["policy"]);
  switch (kind) {
    case "included":
      return { kind: "included" };
    case "flat": {
      const t = str(r["flatAmount"]);
      const cents = t ? dollarsToCents(t) : null;
      if (cents === null)
        issues.push({
          where: "travel.flat",
          message:
            "The flat travel fee is missing or invalid; travel will be confirmed individually.",
        });
      return { kind: "flat", cents };
    }
    case "zip": {
      const zones: TravelZone[] = (Array.isArray(r["zones"]) ? r["zones"] : [])
        .map(rec)
        .map((z) => {
          const name = str(z["name"]);
          const t = str(z["amount"]);
          const fee: TravelZone["fee"] =
            z["included"] === true ? "included" : t ? dollarsToCents(t) : null;
          if (z["included"] !== true && fee === null)
            issues.push({
              where: `travel.zones.${name || "?"}`,
              message:
                "This zone has no valid fee; its customers will be told travel is confirmed individually.",
            });
          return { name, zips: splitZips(z["zips"]), fee };
        });
      const problems = zoneConflicts(zones);
      if (problems.length || !zones.length) {
        for (const p of problems) issues.push({ where: "travel.zones", message: p });
        if (!zones.length)
          issues.push({
            where: "travel.zones",
            message: "Add at least one zone, or choose another travel policy.",
          });
        return DEFAULT_TRAVEL; // an invalid ZIP table never guesses
      }
      return { kind: "zip", zones };
    }
    case "mileage": {
      const per = dollarsToCents(str(r["perMileAmount"]));
      const inc = r["includedMiles"];
      const basis = str(r["basis"]);
      const okBasis = basis === "one-way" || basis === "round-trip";
      if (
        per === null ||
        !okBasis ||
        typeof inc !== "number" ||
        !Number.isSafeInteger(inc) ||
        inc < 0
      ) {
        issues.push({
          where: "travel.mileage",
          message:
            "Mileage needs a per-mile rate, included miles (a whole number, 0 or more) and a basis; travel will be confirmed individually until it is complete.",
        });
        return DEFAULT_TRAVEL;
      }
      return {
        kind: "mileage",
        perMileCents: per,
        includedMiles: inc,
        basis: basis as MileageBasis,
      };
    }
    case "confirm":
    case "":
      return DEFAULT_TRAVEL;
    default:
      issues.push({
        where: "travel.policy",
        message: `"${kind}" is not a travel policy; travel will be confirmed individually.`,
      });
      return DEFAULT_TRAVEL;
  }
}

/** Adds the usable ZIP distances to a mileage policy; an empty or invalid table adds nothing. */
function withZipMiles(travel: TravelPolicy, raw: unknown): TravelPolicy {
  if (travel.kind !== "mileage") return travel;
  const entries = Object.entries(rec(raw)).filter(
    ([zip, mi]) => /^\d{5}$/.test(zip) && typeof mi === "number" && mi >= 0 && mi <= 5000,
  ) as [string, number][];
  return entries.length ? { ...travel, zipMiles: Object.fromEntries(entries) } : travel;
}

/* ----------------------------------------------------------------------------------------- build */

export interface PricingContentInput {
  /** services.json after fillFile("services", ...). */
  services: unknown;
  /** extras.json after fillFile("extras", ...). */
  extras: unknown;
  /** travel.json after fillFile("travel", ...). */
  travel: unknown;
  /** zip-miles.json: ZIP -> one-way miles from Hiram. Only used by the mileage policy. */
  zipMiles?: unknown;
  /** The price policy's `show` (scripts/app-env.mjs resolvePricePolicy). */
  showPrices: boolean;
  /** Demo/staging sample matrix. MUST be false for production. */
  sample: boolean;
}

/**
 * The owner never sees permanent ids (they are hidden in the editor), so a service reference typed into an extra
 * ("Offered with these services") or a suggested upgrade is the service NAME as written in Services & Prices, as the
 * gallery already does. It is resolved here, once, to the permanent id; everything downstream (prices, snapshots,
 * the Worker) uses ids only. An id typed exactly still works. A name that matches no service, or more than one,
 * is left as typed and reported as an unknown service, so the extra is not offered: it fails closed.
 */
export function resolveServiceRef(ref: string, services: { id: string; name: string }[]): string {
  if (services.some((s) => s.id === ref)) return ref;
  const key = slugify(ref);
  if (!key) return ref;
  const hits = services.filter((s) => slugify(s.name) === key);
  return hits.length === 1 ? hits[0]!.id : ref;
}

export function buildPricingConfig(i: PricingContentInput): {
  config: PricingConfig;
  issues: PricingIssue[];
} {
  const issues: PricingIssue[] = [];
  const services = normalizeServices(rec(i.services)["services"], issues, i.sample);
  let extras = normalizeExtras(rec(i.extras)["extras"], issues);
  if (i.sample && !extras.length) extras = SAMPLE_EXTRAS.map((e) => structuredClone(e));
  const travel = withZipMiles(normalizeTravel(i.travel, issues), i.zipMiles);
  // references typed as service names become permanent ids (see resolveServiceRef)
  for (const e of extras) {
    e.appliesTo = e.appliesTo.map((r) => resolveServiceRef(r, services));
    e.includedIn = e.includedIn.map((r) => resolveServiceRef(r, services));
  }
  for (const s of services) if (s.upgradeTo) s.upgradeTo = resolveServiceRef(s.upgradeTo, services);
  // referential checks (reported, never fatal)
  const ids = new Set(services.map((s) => s.id));
  for (const e of extras) {
    for (const sid of [...e.appliesTo, ...e.includedIn])
      if (!ids.has(sid))
        issues.push({ where: `extras.${e.id}`, message: `refers to unknown service "${sid}".` });
    for (const sid of e.includedIn)
      if (e.appliesTo.includes(sid))
        issues.push({
          where: `extras.${e.id}`,
          message: `"${sid}" is both "applies to" and "already included in"; it will not be offered with it.`,
        });
  }
  for (const s of services)
    if (s.upgradeTo && !ids.has(s.upgradeTo))
      issues.push({
        where: `services.${s.id}`,
        message: `upgrade target "${s.upgradeTo}" is not a service.`,
      });
  return {
    config: {
      services,
      extras,
      travel,
      showPrices: i.showPrices === true,
      sample: i.sample === true,
    },
    issues,
  };
}
