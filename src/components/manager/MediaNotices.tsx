import { TriangleAlert } from "lucide-react";
import { mediaSnapshot, type MediaSnapshot } from "@/content";
import { FEATURED_CAP, GALLERY_PHOTO_CAP, GALLERY_VIDEO_CAP } from "@/lib/media";

/** The file's own name: all the owner has to recognise a photo by. */
const fileName = (path: string): string => path.replace(/^.*\//, "") || "photo";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Where a too-small photo was meant to go, in the owner's words. */
const SPOT: Record<string, string> = {
  heroImage: "the large homepage image",
  aboutImage: "the About page photo",
  partnershipImage: "the Partnerships page photo",
  meetBobImage: "the Meet Bob photo",
};

/**
 * The plain-English lines the owner may need to act on. Empty when everything is fine: routine photos
 * and videos need no approval and produce no message at all.
 */
export function mediaNoticeLines(s: MediaSnapshot): string[] {
  const out: string[] = [];
  for (const r of s.rejected)
    out.push(`${r.path.replace(/^.*\//, "")}: ${r.reason} Choose a different photo or video.`);
  for (const p of s.placements)
    if (p.tooSmall)
      out.push(
        `The photo you chose for ${SPOT[p.field] ?? "this spot"} (${fileName(p.chosen)}) is too small. Choose another photo.`,
      );
  const hidden = s.withheldPhotos + s.withheldPairs * 2;
  if (hidden > 0)
    out.push(
      `Your gallery has more than ${s.cap} photos, so ${plural(hidden, "photo is", "photos are")} not showing. Remove or hide a photo to show another.`,
    );
  if (s.videosWithheld > 0)
    out.push(
      `Only ${GALLERY_VIDEO_CAP} videos can show on your website. ${plural(s.videosWithheld, "video is", "videos are")} hidden.`,
    );
  if (s.featuredExtra > 0)
    out.push(
      `Only ${FEATURED_CAP} photos can lead the homepage row. ${plural(s.featuredExtra, "other photo keeps", "other photos keep")} the usual order.`,
    );
  if (s.pending.length > 0)
    out.push(
      `${s.pending.length === 1 ? "A new photo is" : "New photos are"} still being prepared. ${s.pending.length === 1 ? "It" : "They"} will appear on your website when ready.`,
    );
  return out;
}

/** Renders nothing when all is well; otherwise one compact box of actionable lines. */
export function MediaNotices({ snapshot }: { snapshot?: MediaSnapshot }) {
  const lines = mediaNoticeLines(snapshot ?? mediaSnapshot());
  if (lines.length === 0) return null;
  return (
    <div
      role="status"
      aria-label="Photos that need attention"
      className="rounded-md border-l-4 border-pink-deep bg-white p-4 text-sm text-ink"
    >
      <ul className="space-y-2">
        {lines.map((l) => (
          <li key={l} className="flex gap-2">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-pink-deep" aria-hidden="true" />
            <span className="break-words">{l}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Small, always-visible gallery capacity line. Informational only. */
export function GalleryCapacity({
  used,
  cap = GALLERY_PHOTO_CAP,
}: {
  used?: number;
  cap?: number;
}) {
  const n = Math.min(used ?? mediaSnapshot().used, cap);
  // Photos over the limit are not "full": say how many there are and how many show, so this line and the
  // notice below it tell the same story.
  const snap = used === undefined ? mediaSnapshot() : null;
  const over = snap ? snap.withheldPhotos + snap.withheldPairs * 2 : 0;
  if (over > 0)
    return (
      <p className="text-sm text-slate" data-testid="gallery-capacity">
        <span className="font-semibold text-ink">
          {n + over} photos in your gallery, {n} showing on your website
        </span>
      </p>
    );
  return (
    <p className="text-sm text-slate" data-testid="gallery-capacity">
      <span className="font-semibold text-ink">
        {n} of {cap} photos
      </span>
      {n >= cap && <> Your gallery is full. Replace or remove a photo to add another.</>}
    </p>
  );
}
