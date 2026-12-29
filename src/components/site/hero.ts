import { REVIEW_PHOTOS } from "@/content/review-photos";

/** Lighter, better-fitted crops of the sample hero. An owner's own photo is served as uploaded. */
const CROPS: Record<string, { narrow: string; wide: string }> = {
  "/demo-assets/hero-foam-suv.webp": {
    narrow:
      "/demo-assets/hero-foam-suv-narrow-640w.webp 640w, /demo-assets/hero-foam-suv-narrow.webp 1000w",
    wide: "/demo-assets/hero-foam-suv-wide-800w.webp 800w, /demo-assets/hero-foam-suv-wide.webp 1152w",
  },
};

/** The home page photograph: the review picture on preview builds, else the owner's choice. */
export function heroPhoto(src: string, alt: string) {
  const review = REVIEW_PHOTOS?.hero;
  if (review) return { src: review.src, alt: review.alt, crops: review };
  return { src, alt, crops: CROPS[src] };
}
