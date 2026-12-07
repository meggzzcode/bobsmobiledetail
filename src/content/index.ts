import { APP_ENV, PRIVATE_PREVIEW, STAGING_SHOW_PRICES, type AppEnv } from "@/config/demo";
import { resolvePricePolicy } from "../../scripts/app-env.mjs";
import { todayInGeorgia } from "@/shared/inquiry";
import { slugify, withServiceIds } from "@/shared/service-ids";
import {
  QUOTE_LABEL,
  pricingVersionOf,
  startingPriceDisplay,
  type PricingConfig,
  type PricingService,
} from "@/shared/pricing";
import { buildPricingConfig, type PricingIssue } from "@/shared/pricing-content";
import businessRaw from "./business.json";
import photosRaw from "./photos.json";
import { normalizePhone } from "../../scripts/phone.mjs";
import { fillFile } from "../../scripts/content-shapes.mjs";
import servicesRaw from "./services.json";
import extrasRaw from "./extras.json";
import travelRaw from "./travel.json";
import galleryRaw from "./gallery.json";
import comparisonsRaw from "./comparisons.json";
import reviewsRaw from "./reviews.json";
import announcementsRaw from "./announcements.json";
import faqRaw from "./faq.json";
import partnershipsRaw from "./partnerships.json";
import mediaRaw from "./media.json";
import quoteRaw from "./quote.json";
import homeRaw from "./home.json";
import { imageManifest, photoLastGood, type LastGood } from "@/lib/media";

/**
 * Pages CMS omits empty values on save, so every file is laid over its safe defaults
 * (scripts/content-shapes.mjs) before use: a missing text is "", a missing switch is off/hidden,
 * a missing list is empty. Nothing below can crash on an absent optional field.
 */
const businessJson = fillFile("business", businessRaw);
const photosJson = fillFile("photos", photosRaw);
const servicesJson = fillFile("services", servicesRaw);
const extrasJson = fillFile("extras", extrasRaw);
const travelJson = fillFile("travel", travelRaw);
const galleryJson = fillFile("gallery", galleryRaw);
const comparisonsJson = fillFile("comparisons", comparisonsRaw);
const reviewsJson = fillFile("reviews", reviewsRaw);
const announcementsJson = fillFile("announcements", announcementsRaw);
const faqJson = fillFile("faq", faqRaw);
const partnershipsJson = fillFile("partnerships", partnershipsRaw);
const mediaJson = fillFile("media", mediaRaw);
const quoteJson = fillFile("quote", quoteRaw);
const homeJson = fillFile("home", homeRaw);

export type PriceMode = "quote" | "starting" | "fixed";

export interface Service {
  id: string;
  name: string;
  visible: boolean;
  order: number;
  tagline: string;
  description: string;
  bestFor: string;
  focus: string;
  image: string;
  imageAlt: string;
  inclusions: string[];
  /** LEGACY single display price text ("$75"). Display only: never a vehicle price (see src/shared/pricing.ts). */
  priceMode: string;
  price: string;
  /** Per-vehicle prices as the owner typed them (text dollars). The site reads the derived `pricingConfig`. */
  prices?: unknown;
  upgradeTo?: string;
  customQuote?: boolean;
  unavailable?: boolean;
  hidePrice?: boolean;
}

export interface GalleryItem {
  image: string;
  alt: string;
  caption: string;
  category: string;
  service: string;
  featured: boolean;
  visible: boolean;
  illustrative: boolean;
  /** Owner's permission box: "I took this photo, or I have permission to share it ...". */
  ownerConfirmed?: boolean;
  /** Optional short clip (an /uploads/ path). Plays only on tap, and only once it is in the video manifest. */
  video?: string;
}

export interface Comparison {
  title: string;
  before: string;
  beforeAlt: string;
  after: string;
  afterAlt: string;
  service: string;
  visible: boolean;
  illustrative: boolean;
  /** Owner-verified pair (same vehicle, same angle, unedited). Required for the slider. */
  verified?: boolean;
  /** Owner's permission box for both photos of the pair. */
  ownerConfirmed?: boolean;
}

export type PlacementField = "heroImage" | "aboutImage" | "partnershipImage" | "meetBobImage";

/** Minimum photo width (px) for the large, prominent spots. Smaller photos fall back (see resolvePlacement). */
export const PLACEMENT_MIN: Record<PlacementField, number> = {
  heroImage: 1200,
  aboutImage: 800,
  partnershipImage: 800,
  meetBobImage: 600,
};
/** Site sample used when neither the owner's photo nor the last good photo is big enough ("" = leave the spot out). */
export const PLACEMENT_DEFAULTS: Record<PlacementField, string> = {
  heroImage: "/demo-assets/hero-foam-suv.webp",
  aboutImage: "/uploads/work/wagoneer-white.webp",
  partnershipImage: "/demo-assets/community-driveways.webp",
  meetBobImage: "",
};
export const PLACEMENT_FIELDS = Object.keys(PLACEMENT_MIN) as PlacementField[];
export const PLACEMENT_LABELS: Record<PlacementField, string> = {
  heroImage: "Homepage photo",
  aboutImage: "About page photo",
  partnershipImage: "Partnerships page photo",
  meetBobImage: "Meet Bob photo",
};

type WidthManifest = Record<string, { w: number }>;

/** True when `value` is usable for `field`: not an owner upload, unknown to the manifest, or wide enough. */
function isBigEnough(field: PlacementField, value: string, manifest: WidthManifest): boolean {
  if (!value.startsWith("/uploads/")) return true;
  const e = manifest[value];
  return !e || !(e.w > 0) || e.w >= PLACEMENT_MIN[field];
}

/**
 * Quality protection for the big spots. An /uploads photo whose recorded width is below the minimum
 * is not used: the last good photo is shown instead (if it is itself suitable), otherwise the site
 * sample. Anything else (empty, sample images, photos the manifest does not know) passes through.
 */
export function resolvePlacement(
  field: PlacementField,
  value: string,
  manifest: WidthManifest,
  lastGood: LastGood,
  defaults: Record<PlacementField, string>,
): string {
  const v = (value ?? "").trim();
  if (!v || isBigEnough(field, v, manifest)) return v;
  const lg = (lastGood[field] ?? "").trim();
  if (lg && isBigEnough(field, lg, manifest)) return lg;
  return defaults[field];
}

export interface PlacementStatus {
  field: PlacementField;
  label: string;
  /** What the owner chose. */
  chosen: string;
  /** What visitors see. */
  shown: string;
  tooSmall: boolean;
}

export function placementStatuses(
  photos: Partial<Record<PlacementField, string>>,
  manifest: WidthManifest = imageManifest,
  lastGood: LastGood = photoLastGood,
  defaults: Record<PlacementField, string> = PLACEMENT_DEFAULTS,
): PlacementStatus[] {
  return PLACEMENT_FIELDS.map((field) => {
    const chosen = (photos[field] ?? "").trim();
    return {
      field,
      label: PLACEMENT_LABELS[field],
      chosen,
      shown: resolvePlacement(field, chosen, manifest, lastGood, defaults),
      tooSmall: !!chosen && !isBigEnough(field, chosen, manifest),
    };
  });
}

/** What the Manager "Photo check" shows: the four placement photos as chosen and as visitors see them. */
export const photoChecks: PlacementStatus[] = placementStatuses(photosJson);
const resolvedPlacements = Object.fromEntries(photoChecks.map((p) => [p.field, p.shown])) as Record<
  PlacementField,
  string
>;

/** Phone: one editable field; display text and tel:/sms: number are derived (invalid numbers fail the build check). */
const phone = normalizePhone(businessJson.phone);
/**
 * Business details (Pages CMS: "Business Information") merged with photo settings (Pages CMS: "Photos & Logo",
 * photos.json). They live in separate files so editing one can never overwrite the other.
 */
export const business = {
  ...businessJson,
  ...photosJson,
  ...resolvedPlacements,
  phoneDisplay: phone?.display ?? businessJson.phone,
  phoneE164: phone?.e164 ?? "",
  meetBob: { ...businessJson.meetBob, image: resolvedPlacements.meetBobImage },
};
/** Quote form wording and customer appointment-preference windows (Pages CMS: "Quote Form"). */
export const quoteContent = quoteJson;
export const faq = faqJson.items;
/** Homepage section wording (Pages CMS: "Homepage"). */
export const home = homeJson;
export const partnerships = partnershipsJson;
export const reviews = {
  ...reviewsJson,
  items: reviewsJson.items.filter((r) => r.visible && r.quote.trim()),
};
export const capabilities = servicesJson.capabilities;
/** The provisional-price disclaimer is only shown while prices are provisional (demo, unconfirmed). */
export const galleryIntro = galleryJson.intro;

export { slugify, withServiceIds };

export function filterServices(list: Service[]): Service[] {
  // Display order is the owner's list order (drag to reorder in Pages CMS); a new service is appended at the end.
  // The legacy numeric `order` is ignored so a stale number can never fight the list.
  return withServiceIds(list)
    .map((s, i) => ({ ...s, order: i + 1 }))
    .filter((s) => s.visible && s.name.trim());
}

export const services: Service[] = filterServices(servicesJson.services as unknown as Service[]);

/**
 * Finds a visible service by its id. Also accepts a service name or its slug ("Exterior Shine"),
 * so a hand-typed reference in the CMS keeps working. Hidden, deleted or unknown references return
 * undefined and callers fall back gracefully.
 */
export function getService(
  ref: string | undefined | null,
  list: Service[] = services,
): Service | undefined {
  const r = ref?.trim();
  if (!r) return undefined;
  const slug = slugify(r);
  return (
    list.find((s) => s.id === r) ?? list.find((s) => s.id === slug || slugify(s.name) === slug)
  );
}

/** Owner switch: only true once Bob has confirmed his real prices. Provisional prices never reach production. */
export const pricesConfirmed: boolean = servicesJson.pricesConfirmed === true;

/**
 * True when prices may be shown at all in this build. Production needs the owner's approval
 * (`pricesConfirmed`); staging has its own display flag (VITE_STAGING_SHOW_PRICES, resolved in
 * scripts/app-env.mjs) that is ignored in production; demo shows the sample prices.
 */
export function pricesVisible(
  env: AppEnv = APP_ENV,
  confirmed: boolean = pricesConfirmed,
  stagingShowPrices: boolean = STAGING_SHOW_PRICES,
): boolean {
  return resolvePricePolicy(env, { pricesConfirmed: confirmed, stagingShowPrices }).show;
}

/** True only where unapproved prices carry provisional wording (the private demo). Never staging/production. */
export function provisionalPriceLabels(
  env: AppEnv = APP_ENV,
  confirmed: boolean = pricesConfirmed,
  stagingShowPrices: boolean = STAGING_SHOW_PRICES,
): boolean {
  return resolvePricePolicy(env, { pricesConfirmed: confirmed, stagingShowPrices })
    .provisionalLabels;
}

/** The owner's provisional-price note: shown only where provisional wording applies (unconfirmed demo). */
export const priceNote = provisionalPriceLabels() ? servicesJson.priceNote : "";

/** What every non-price (or hidden-price) service shows. */
export const QUOTE_PRICE_LABEL = QUOTE_LABEL;

/**
 * THE pricing canon for this build: per-vehicle prices, extras and travel as integer cents, with the price
 * policy applied (`showPrices`) and the illustrative sample matrix only outside production. The Worker builds
 * the same config from the same files (worker/src/pricing.ts). Contract: docs/QUOTE-PRICING.md.
 */
const builtPricing = buildPricingConfig({
  services: servicesJson,
  extras: extrasJson,
  travel: travelJson,
  showPrices: pricesVisible(),
  sample: APP_ENV !== "production",
});
export const pricingConfig: PricingConfig = builtPricing.config;
/** Problems the owner should fix (invalid amounts, overlapping ZIP codes, ...). Checked by the build tests. */
export const pricingIssues: PricingIssue[] = builtPricing.issues;
/** Deterministic version of the PUBLIC pricing config; sent with every quote request. */
export const pricingVersion: string = pricingVersionOf(pricingConfig);
export const pricingService = (id: string): PricingService | undefined =>
  pricingConfig.services.find((s) => s.id === id);

/**
 * Human price text for a service card. A service with per-vehicle prices shows the DERIVED lowest published
 * price ("Starting at $75"); there is no separately entered starting price. Until per-vehicle prices exist,
 * the old `price`/`priceMode` text still renders (display only). Never returns a placeholder.
 */
export function priceLabel(
  s: Pick<Service, "priceMode" | "price"> & { id?: string },
  show: boolean = pricesVisible(),
): string {
  const cfg = s.id ? pricingService(s.id) : undefined;
  if (cfg) return startingPriceDisplay({ showPrices: show }, cfg).text;
  if (!show) return QUOTE_PRICE_LABEL;
  const p = s.price.trim();
  if (s.priceMode === "fixed" && p) return p;
  if (s.priceMode === "starting" && p) return `Starting at ${p}`;
  return QUOTE_PRICE_LABEL;
}

/**
 * Owner-provided photos (/uploads/...) are only treated as publishable once the owner lists them in
 * "Photos I have permission to publish" (media.json). In demo mode everything shows; in production an
 * unlisted upload renders as a neutral placeholder. Illustrative /demo-assets/ images stay labelled.
 */
export const approvedUploads: string[] = mediaJson.approvedUploads;
/** Demonstration-only switch. Never consulted in a production build. */
export const demoShowUploads: boolean =
  (mediaJson as { demoShowUploads?: boolean }).demoShowUploads === true;
/**
 * Uploads the owner has confirmed with a permission box: gallery photos and videos (per item), both
 * photos of a before/after pair (per item), and the four placement photos (and the last good ones
 * they fall back to) when "photosConfirmed" is on. Existing content starts unconfirmed.
 */
export function confirmedPaths(
  galleryItems: { image?: string; video?: string; ownerConfirmed?: boolean }[],
  comparisonItems: { before?: string; after?: string; ownerConfirmed?: boolean }[],
  photos: Partial<Record<PlacementField, string>> & { photosConfirmed?: boolean },
  lastGood: LastGood = {},
): string[] {
  const out = new Set<string>();
  const add = (p?: string) => {
    if (p && p.trim()) out.add(p.trim());
  };
  for (const g of galleryItems)
    if (g.ownerConfirmed === true) {
      add(g.image);
      add(g.video);
    }
  for (const c of comparisonItems)
    if (c.ownerConfirmed === true) {
      add(c.before);
      add(c.after);
    }
  if (photos.photosConfirmed === true) {
    for (const f of PLACEMENT_FIELDS) {
      add(photos[f]);
      add(lastGood[f]);
    }
  }
  return [...out];
}
export const confirmedUploads: string[] = confirmedPaths(
  galleryJson.items,
  comparisonsJson.items,
  photosJson,
  photoLastGood,
);

/**
 * An /uploads image or video is publishable when the owner ticked its permission box (`confirmed`),
 * or listed it in the older "approved photos" list, or (private demo builds only) the demo switch is on.
 * Sample images outside /uploads are always fine. The first four parameters keep their old meaning.
 */
export function isApprovedImage(
  src: string,
  demo: boolean = PRIVATE_PREVIEW,
  approved: string[] = approvedUploads,
  demoShow: boolean = demoShowUploads,
  confirmed: readonly string[] = confirmedUploads,
): boolean {
  if (!src) return false;
  if (!src.startsWith("/uploads/")) return true;
  if (approved.includes(src)) return true; // older approval list, still honoured
  if (confirmed.includes(src)) return true; // owner's permission box
  return demo && demoShow; // private-demo approval: separate, demo builds only
}

/** Live-site gallery counts for the Manager "Photo check": what is published, and what still waits for the box. */
export function gallerySummary(
  items: { image: string; visible: boolean }[] = galleryJson.items,
  isLive: (src: string) => boolean = (s) => isApprovedImage(s, false),
) {
  const seen = new Set<string>();
  let published = 0;
  let waiting = 0;
  for (const g of items) {
    const img = g.image?.trim();
    if (!g.visible || !img || seen.has(img)) continue;
    seen.add(img);
    if (isLive(img)) published++;
    else waiting++;
  }
  return { published, waiting };
}
export function filterGallery(items: GalleryItem[]): GalleryItem[] {
  const seen = new Set<string>();
  return items.filter((g) => {
    const img = g.image?.trim();
    if (!g.visible || !img || seen.has(img) || !isApprovedImage(img)) return false;
    seen.add(img);
    return true;
  });
}

/** Only complete, distinct before/after pairs become comparisons; incomplete pairs are dropped. */
export function filterComparisons(items: Comparison[]): Comparison[] {
  return items.filter((c) => {
    const b = c.before?.trim();
    const a = c.after?.trim();
    return (
      c.visible &&
      !!b &&
      !!a &&
      isApprovedImage(b) &&
      isApprovedImage(a) &&
      b !== a &&
      !!c.beforeAlt?.trim() &&
      !!c.afterAlt?.trim()
    );
  });
}

export const gallery: GalleryItem[] = filterGallery(galleryJson.items);

export const comparisons: Comparison[] = filterComparisons(comparisonsJson.items);

export interface Announcement {
  title: string;
  description: string;
  visible: boolean;
  expires: string;
}

/**
 * An announcement is active through the END of its expiry date in Georgia (America/New_York),
 * whatever the visitor's or the build server's own time zone.
 */
export function isAnnouncementActive(a: Announcement, today: string): boolean {
  if (!a.visible || !a.title.trim()) return false;
  const e = a.expires?.trim();
  if (e && /^\d{4}-\d{2}-\d{2}$/.test(e) && e < today) return false;
  return true;
}

export function activeAnnouncement(now: Date = new Date()) {
  const today = todayInGeorgia(now);
  return (announcementsJson.items as Announcement[]).find((a) => isAnnouncementActive(a, today));
}

export const GALLERY_CATEGORIES = [
  { id: "interiors", label: "Interiors" },
  { id: "exteriors", label: "Exteriors" },
  { id: "trucks-suvs", label: "Trucks & SUVs" },
] as const;
