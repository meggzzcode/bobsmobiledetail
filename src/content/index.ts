import { APP_ENV, PRIVATE_PREVIEW, STAGING_SHOW_PRICES, type AppEnv } from "@/config/demo";
import { resolvePricePolicy } from "../../scripts/app-env.mjs";
import { todayInGeorgia } from "@/shared/georgia-date";
import { pendingNames, slugify, withServiceIds } from "@/shared/service-ids";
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
import zipMiles from "./zip-miles.json";
import galleryRaw from "./gallery.json";
import comparisonsRaw from "./comparisons.json";
import reviewsRaw from "./reviews.json";
import announcementsRaw from "./announcements.json";
import faqRaw from "./faq.json";
import partnershipsRaw from "./partnerships.json";
import mediaRaw from "./media.json";
import quoteRaw from "./quote.json";
import homeRaw from "./home.json";
import {
  FEATURED_CAP,
  GALLERY_PHOTO_CAP,
  GALLERY_VIDEO_CAP,
  allRejected,
  imageManifest,
  photoLastGood,
  publishGate,
  rejectedMedia,
  videoManifest,
  type LastGood,
  type PublishGate,
  type RejectedMedia,
  type VideoEntry,
  type VideoManifest,
} from "@/lib/media";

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
}

/**
 * Two kinds of /uploads files:
 *  - HELD legacy files (`heldUploads` in media.json): the logo and the early work photos whose rights are
 *    unresolved. They stay hidden on the live site until the owner or agency lists them in
 *    `approvedUploads`. Nothing ever releases them as a side effect.
 *  - Everything else Bob uploads is a routine upload: no checkbox, no approval step. It shows once the
 *    build's publish gate (src/lib/media-publishable.generated.json, when present) says it is processed.
 */
export const approvedUploads: string[] = mediaJson.approvedUploads;
export const heldUploads: string[] = mediaJson.heldUploads;
/** Demonstration-only switch for HELD files. Never consulted in a production build. */
export const demoShowUploads: boolean =
  (mediaJson as { demoShowUploads?: boolean }).demoShowUploads === true;

/**
 * True when `src` may be shown. Non-/uploads paths (site samples) always; a held /uploads file only if it
 * is in `approved` (or, in private-demo builds, the demo switch is on); any other /uploads file is a routine
 * owner upload and shows, provided that when the publish gate is active it lists the file as publishable.
 */
export function isApprovedImage(
  src: string,
  demo: boolean = PRIVATE_PREVIEW,
  approved: readonly string[] = approvedUploads,
  demoShow: boolean = demoShowUploads,
  held: readonly string[] = heldUploads,
  gate: PublishGate = publishGate,
): boolean {
  if (!src) return false;
  if (!src.startsWith("/uploads/")) return true;
  if (held.includes(src)) return approved.includes(src) || (demo && demoShow);
  return gate.publishable === null || gate.publishable.includes(src);
}

/** A clip that may be shown: in the video manifest with a poster, not rejected, and approved. */
export function usableVideo(
  src: string | undefined,
  manifest: VideoManifest = videoManifest,
  rejected: RejectedMedia[] = rejectedMedia,
  approved: (s: string) => boolean = (s) => isApprovedImage(s),
): VideoEntry | undefined {
  const s = src?.trim();
  if (!s) return undefined;
  const e = manifest[s];
  if (!e || !e.poster) return undefined;
  if (rejected.some((r) => r.path === s)) return undefined;
  return approved(s) ? e : undefined;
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
 * sample. A photo that is not yet publishable (still being processed, see the publish gate) is treated
 * the same way, so the page never shows a broken or unprocessed image. Anything else (empty, sample
 * images, photos the manifest does not know) passes through.
 */
export function resolvePlacement(
  field: PlacementField,
  value: string,
  manifest: WidthManifest,
  lastGood: LastGood,
  defaults: Record<PlacementField, string>,
  usable: (src: string) => boolean = (s) => isApprovedImage(s),
): string {
  const v = (value ?? "").trim();
  if (!v) return v;
  if (isBigEnough(field, v, manifest) && usable(v)) return v;
  const lg = (lastGood[field] ?? "").trim();
  if (lg && isBigEnough(field, lg, manifest) && usable(lg)) return lg;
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
  /** The chosen photo is still being prepared by the build (publish gate lists it as pending). */
  pending: boolean;
}

export function placementStatuses(
  photos: Partial<Record<PlacementField, string>>,
  manifest: WidthManifest = imageManifest,
  lastGood: LastGood = photoLastGood,
  defaults: Record<PlacementField, string> = PLACEMENT_DEFAULTS,
  gate: PublishGate = publishGate,
): PlacementStatus[] {
  return PLACEMENT_FIELDS.map((field) => {
    const chosen = (photos[field] ?? "").trim();
    return {
      field,
      label: PLACEMENT_LABELS[field],
      chosen,
      shown: resolvePlacement(field, chosen, manifest, lastGood, defaults, (p) =>
        isApprovedImage(p, PRIVATE_PREVIEW, approvedUploads, demoShowUploads, heldUploads, gate),
      ),
      tooSmall: !!chosen && !isBigEnough(field, chosen, manifest),
      pending: !!chosen && gate.pending.includes(chosen),
    };
  });
}

/** The four placement photos as chosen and as visitors see them (used by the Manager media notices). */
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
/**
 * Services and extras saved in this build's content that have no permanent id yet. The id helper adds one shortly
 * after a save and the next build drops them from this list; until then they are listed but cannot be priced or
 * requested. Shown in Manager > My website as "being finished".
 */
export const pendingItems: { services: string[]; extras: string[] } = {
  services: pendingNames(servicesJson.services as { id?: unknown; name?: unknown }[]),
  extras: pendingNames(
    (extrasJson as { extras?: { id?: unknown; name?: unknown }[] }).extras ?? [],
  ),
};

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
  zipMiles,
  showPrices: pricesVisible(),
  sample: APP_ENV !== "production",
});
export const pricingConfig: PricingConfig = builtPricing.config;
/** Problems the owner should fix (invalid amounts, overlapping ZIP codes, ...). Checked by the build tests. */
export const pricingIssues: PricingIssue[] = builtPricing.issues;
// Build log only (prerender runs this module on the server; the branch is removed from the browser bundle): an
// invalid price/travel setting never fails the build (it becomes "not priced" / "confirm travel", never $0), but
// the owner's helper must see it. The same issues are logged once by the Worker (worker/src/pricing.ts).
if (import.meta.env.SSR && builtPricing.issues.length)
  console.warn(
    `[pricing] ${builtPricing.issues.length} configuration issue(s); affected prices are treated as not set:\n` +
      builtPricing.issues.map((i) => `  - ${i.where}: ${i.message}`).join("\n"),
  );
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

/** Pairs that can actually be shown: verified real pairs, or labelled samples in the private preview. */
export function isDisplayablePair(c: Comparison, preview: boolean = PRIVATE_PREVIEW): boolean {
  if (!c.before?.trim() || !c.after?.trim() || c.before === c.after) return false;
  if (!isApprovedImage(c.before) || !isApprovedImage(c.after)) return false;
  return (c.verified === true && !c.illustrative) || (c.illustrative && preview);
}

/**
 * Visible, distinct, approved gallery photos, in order. Limits are enforced here, not only in the CMS:
 * at most `cap` photos (extras are withheld, never deleted) and at most GALLERY_VIDEO_CAP clips (a
 * further clip is dropped from its item, the photo stays).
 */
export function filterGallery(
  items: GalleryItem[],
  cap: number = GALLERY_PHOTO_CAP,
  videoOk: (src: string) => boolean = (s) => !!usableVideo(s),
): GalleryItem[] {
  const seen = new Set<string>();
  const out: GalleryItem[] = [];
  let videos = 0;
  for (const g of items) {
    const img = g.image?.trim();
    if (!g.visible || !img || seen.has(img) || !isApprovedImage(img)) continue;
    seen.add(img);
    if (out.length >= cap) continue;
    const v = g.video?.trim();
    if (v && videoOk(v)) {
      if (videos < GALLERY_VIDEO_CAP) videos++;
      else {
        out.push({ ...g, video: "" });
        continue;
      }
    }
    out.push(g);
  }
  return out;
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

/**
 * Applies the shared 12-photo budget: a before/after pair counts as 2. Gallery photos come first, then
 * pairs that can actually be shown, each only if both photos still fit. Returns what stays and what is
 * withheld so the Manager can say so.
 */
export function applyPhotoBudget(
  galleryItems: GalleryItem[],
  comparisonItems: Comparison[],
  cap: number = GALLERY_PHOTO_CAP,
  displayable: (c: Comparison) => boolean = isDisplayablePair,
) {
  const keptGallery = filterGallery(galleryItems, cap);
  let used = keptGallery.length;
  const keptComparisons: Comparison[] = [];
  let withheldPairs = 0;
  for (const c of filterComparisons(comparisonItems)) {
    if (!displayable(c)) {
      keptComparisons.push(c); // never shown anyway; costs nothing
      continue;
    }
    if (used + 2 <= cap) {
      used += 2;
      keptComparisons.push(c);
    } else withheldPairs++;
  }
  const eligible = filterGallery(galleryItems, Infinity);
  return {
    gallery: keptGallery,
    comparisons: keptComparisons,
    used,
    cap,
    withheldPhotos: eligible.length - keptGallery.length,
    withheldPairs,
  };
}

const budget = applyPhotoBudget(galleryJson.items, comparisonsJson.items);
export const gallery: GalleryItem[] = budget.gallery;
export const comparisons: Comparison[] = budget.comparisons;

/** Homepage preview: the "Show on homepage" photos, at most FEATURED_CAP. */
export function featuredPhotos(items: GalleryItem[] = gallery): GalleryItem[] {
  return items.filter((g) => g.featured).slice(0, FEATURED_CAP);
}

/** What the Manager "Photos on my website" notices read (a plain snapshot of this build). */
export interface MediaSnapshot {
  placements: PlacementStatus[];
  cap: number;
  used: number;
  withheldPhotos: number;
  withheldPairs: number;
  videosWithheld: number;
  featuredExtra: number;
  /** Photos or videos in use that the build is still preparing. */
  pending: string[];
  rejected: RejectedMedia[];
}

export function mediaSnapshot(
  g: GalleryItem[] = galleryJson.items,
  c: Comparison[] = comparisonsJson.items,
  placements: PlacementStatus[] = photoChecks,
  gate: PublishGate = publishGate,
  rejected: RejectedMedia[] = allRejected(),
): MediaSnapshot {
  const b = applyPhotoBudget(g, c);
  const visible = g.filter((x) => x.visible && x.image?.trim());
  const refs = new Set<string>();
  for (const x of visible) {
    refs.add(x.image.trim());
    if (x.video?.trim()) refs.add(x.video.trim());
  }
  for (const x of c.filter((y) => y.visible)) {
    refs.add(x.before?.trim());
    refs.add(x.after?.trim());
  }
  for (const p of placements) if (p.chosen) refs.add(p.chosen);
  const eligibleVideos = filterGallery(g, Infinity).filter((x) => x.video?.trim());
  const shownVideos = b.gallery.filter((x) => x.video?.trim());
  return {
    placements,
    cap: b.cap,
    used: b.used,
    withheldPhotos: b.withheldPhotos,
    withheldPairs: b.withheldPairs,
    videosWithheld: Math.max(0, eligibleVideos.length - shownVideos.length),
    featuredExtra: Math.max(0, b.gallery.filter((x) => x.featured).length - FEATURED_CAP),
    pending: gate.pending.filter((p) => refs.has(p)),
    rejected,
  };
}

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

/** The add-on's name for an id stored on a request (the id itself if it is no longer listed). */
export const extraName = (id: string): string =>
  pricingConfig.extras.find((e) => e.id === id)?.name ?? id.replace(/-/g, " ");
