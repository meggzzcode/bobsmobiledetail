import businessJson from "./business.json";
import servicesJson from "./services.json";
import galleryJson from "./gallery.json";
import comparisonsJson from "./comparisons.json";
import reviewsJson from "./reviews.json";
import announcementsJson from "./announcements.json";
import faqJson from "./faq.json";
import partnershipsJson from "./partnerships.json";
import quoteJson from "./quote.json";
import homeJson from "./home.json";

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
}

export const business = businessJson;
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
export const priceNote = servicesJson.priceNote;
export const galleryIntro = galleryJson.intro;

export function filterServices(list: Service[]): Service[] {
  return list
    .filter((s) => s.visible && s.id.trim() && s.name.trim())
    .sort((a, b) => a.order - b.order);
}

export const services: Service[] = filterServices(servicesJson.services);

export function getService(id: string | undefined | null): Service | undefined {
  if (!id) return undefined;
  return services.find((s) => s.id === id);
}

/** Human price text. Never returns a placeholder; falls back to quote wording. */
export function priceLabel(s: Pick<Service, "priceMode" | "price">): string {
  const p = s.price.trim();
  if (s.priceMode === "fixed" && p) return p;
  if (s.priceMode === "starting" && p) return `Starting at ${p}`;
  return "Request a personalized quote";
}

export const gallery: GalleryItem[] = galleryJson.items.filter((g) => g.visible && g.image.trim());

export const comparisons: Comparison[] = comparisonsJson.items.filter(
  (c) => c.visible && c.before.trim() && c.after.trim(),
);

export function activeAnnouncement(now: Date = new Date()) {
  return announcementsJson.items.find((a) => {
    if (!a.visible || !a.title.trim()) return false;
    if (a.expires) {
      const end = new Date(a.expires + "T23:59:59");
      if (!Number.isNaN(end.getTime()) && end < now) return false;
    }
    return true;
  });
}

export const GALLERY_CATEGORIES = [
  { id: "interiors", label: "Interiors" },
  { id: "exteriors", label: "Exteriors" },
  { id: "trucks-suvs", label: "Trucks & SUVs" },
] as const;
