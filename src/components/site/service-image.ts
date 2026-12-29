import { REVIEW_PHOTOS } from "@/content/review-photos";

/** A service card's picture: the review photo on preview builds, else the owner's. */
export function serviceImage(s: { id: string; image: string; imageAlt: string }) {
  return REVIEW_PHOTOS?.serviceImages[s.id] ?? { image: s.image, alt: s.imageAlt };
}
