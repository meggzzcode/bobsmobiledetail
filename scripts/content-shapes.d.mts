export type ContentFiles = {
  business: typeof import("../src/content/business.json");
  photos: typeof import("../src/content/photos.json");
  services: typeof import("../src/content/services.json");
  gallery: typeof import("../src/content/gallery.json");
  comparisons: typeof import("../src/content/comparisons.json");
  reviews: typeof import("../src/content/reviews.json");
  faq: typeof import("../src/content/faq.json");
  partnerships: typeof import("../src/content/partnerships.json");
  announcements: typeof import("../src/content/announcements.json");
  media: typeof import("../src/content/media.json");
  quote: typeof import("../src/content/quote.json");
  home: typeof import("../src/content/home.json");
};
export const SHAPES: ContentFiles;
export function list<T>(item: T): T[];
export function listItemShape(shape: unknown): Record<string, unknown> | undefined;
export function fill<T>(raw: unknown, shape: T): T;
export function fillFile<K extends keyof ContentFiles>(name: K, raw: unknown): ContentFiles[K];
