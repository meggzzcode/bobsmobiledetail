import imageVariants from "./image-variants.json";
import videoManifestRaw from "./video-manifest.json";
import mediaReportRaw from "./media-report.json";
import lastGoodRaw from "./photo-lastgood.json";

/**
 * Runtime view of the media manifests written by the photo/video processing step
 * (see docs/MEDIA-WORKFLOW.md). Every manifest may be empty or missing entries: all helpers
 * tolerate that and fall back to safe behaviour.
 */
export interface ImageEntry {
  w: number;
  h?: number;
  v?: number[];
}
export type ImageManifest = Record<string, ImageEntry>;
export interface VideoEntry {
  poster: string;
  w?: number;
  h?: number;
  bytes?: number;
  seconds?: number;
}
export type VideoManifest = Record<string, VideoEntry>;
export interface RejectedMedia {
  path: string;
  reason: string;
}
export type LastGood = Partial<Record<string, string>>;

export const imageManifest = imageVariants as ImageManifest;
export const videoManifest = videoManifestRaw as VideoManifest;
const report = mediaReportRaw as { rejected?: unknown };
export const rejectedMedia: RejectedMedia[] = Array.isArray(report.rejected)
  ? (report.rejected as RejectedMedia[]).filter(
      (r) => r && typeof r.path === "string" && typeof r.reason === "string",
    )
  : [];
export const photoLastGood = lastGoodRaw as LastGood;

/** A frame ratio string ("4 / 5", "16/10", "1.5") as width / height, or undefined when unreadable. */
export function parseRatio(r: string | undefined): number | undefined {
  if (!r) return undefined;
  const m = r.trim().match(/^(\d+(?:\.\d+)?)\s*(?:\/\s*(\d+(?:\.\d+)?))?$/);
  if (!m) return undefined;
  const a = Number(m[1]);
  const b = m[2] === undefined ? 1 : Number(m[2]);
  return a > 0 && b > 0 ? a / b : undefined;
}

/** How far a photo's shape may differ from its frame before the whole photo is shown instead of a crop. */
export const SMART_FIT_TOLERANCE = 0.25;

export type FitMode = "cover" | "contain";

/**
 * "smart" framing decision. Photo and frame shapes within ~25% of each other: cover (a gentle crop).
 * Further apart: contain (the whole photo, on a blurred copy of itself). Unknown photo size or an
 * unreadable frame ratio: cover, the long-standing behaviour. The literal frames "contain"/"cover" force a mode.
 */
export function smartFitMode(
  entry: Pick<ImageEntry, "w" | "h"> | undefined,
  frame: string | undefined,
): FitMode {
  if (frame === "contain" || frame === "cover") return frame;
  const fa = parseRatio(frame);
  if (!entry || !entry.w || !entry.h || !fa) return "cover";
  const pa = entry.w / entry.h;
  return Math.max(pa, fa) / Math.min(pa, fa) - 1 > SMART_FIT_TOLERANCE ? "contain" : "cover";
}
