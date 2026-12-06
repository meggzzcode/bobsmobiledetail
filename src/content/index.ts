import { APP_ENV, PRIVATE_PREVIEW, STAGING_SHOW_PRICES, type AppEnv } from "@/config/demo";
import { resolvePricePolicy } from "../../scripts/app-env.mjs";
import { todayInGeorgia } from "@/shared/inquiry";
import businessRaw from "./business.json";
import photosRaw from "./photos.json";
import { normalizePhone } from "../../scripts/phone.mjs";
import { fillFile } from "../../scripts/content-shapes.mjs";
import servicesRaw from "./services.json";
import galleryRaw from "./gallery.json";
import comparisonsRaw from "./comparisons.json";
import reviewsRaw from "./reviews.json";
import announcementsRaw from "./announcements.json";
import faqRaw from "./faq.json";
import partnershipsRaw from "./partnerships.json";
import mediaRaw from "./media.json";
import quoteRaw from "./quote.json";
import homeRaw from "./home.json";

/**
 * Pages CMS omits empty values on save, so every file is laid over its safe defaults
 * (scripts/content-shapes.mjs) before use: a missing text is "", a missing switch is off/hidden,
 * a missing list is empty. Nothing below can crash on an absent optional field.
 */
const businessJson = fillFile("business", businessRaw);
const photosJson = fillFile("photos", photosRaw);
const servicesJson = fillFile("services", servicesRaw);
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
  priceMode: string;
  price: string;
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

/** Phone: one editable field; display text and tel:/sms: number are derived (invalid numbers fail the build check). */
const phone = normalizePhone(businessJson.phone);
/**
 * Business details (Pages CMS: "Business Information") merged with photo settings (Pages CMS: "Photos & Logo",
 * photos.json). They live in separate files so editing one can never overwrite the other.
 */
export const business = {
  ...businessJson,
  ...photosJson,
  phoneDisplay: phone?.display ?? businessJson.phone,
  phoneE164: phone?.e164 ?? "",
  meetBob: { ...businessJson.meetBob, image: photosJson.meetBobImage },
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

/** URL-safe link name from a service name ("Interior Deep Clean" → "interior-deep-clean"). */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/**
 * Gives every service a stable id. Owners never have to type one: a service saved without an id
 * gets one derived from its name (and de-duplicated), so a newly added service is never silently
 * dropped. Ids that are already stored are never changed by renaming (run scripts/ensure-service-ids.mjs
 * to write derived ids back into the file permanently).
 */
export function withServiceIds(list: Service[]): Service[] {
  const used = new Set(list.map((s) => s.id?.trim()).filter(Boolean));
  return list.map((s) => {
    const existing = s.id?.trim();
    if (existing) return { ...s, id: existing };
    const base = slugify(s.name) || "service";
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    return { ...s, id };
  });
}

export function filterServices(list: Service[]): Service[] {
  return withServiceIds(list)
    .filter((s) => s.visible && s.name.trim())
    .sort((a, b) => a.order - b.order);
}

export const services: Service[] = filterServices(servicesJson.services as Service[]);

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
export const QUOTE_PRICE_LABEL = "Request a personalized quote";

/** Human price text. Never returns a placeholder; falls back to quote wording. */
export function priceLabel(
  s: Pick<Service, "priceMode" | "price">,
  show: boolean = pricesVisible(),
): string {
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
export function isApprovedImage(
  src: string,
  demo: boolean = PRIVATE_PREVIEW,
  approved: string[] = approvedUploads,
  demoShow: boolean = demoShowUploads,
): boolean {
  if (!src) return false;
  if (!src.startsWith("/uploads/")) return true;
  if (approved.includes(src)) return true; // production publication approval
  return demo && demoShow; // private-demo approval: separate, demo builds only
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
