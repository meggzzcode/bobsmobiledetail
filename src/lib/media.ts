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

/** Section limits for the public site (enforced in src/content/index.ts, not only in the CMS). */
export const GALLERY_PHOTO_CAP = 12;
export const GALLERY_VIDEO_CAP = 2;
export const FEATURED_CAP = 3;

/**
 * The build's publish gate (written by the processing step; gitignored; see docs/MEDIA-WORKFLOW.md).
 * `publishable: null` or no file at all means the gate is inactive and nothing extra is filtered.
 */
export interface PublishGate {
  publishable: string[] | null;
  pending: string[];
  rejected: RejectedMedia[];
}
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

/** Reads the optional generated gate file tolerantly: anything unreadable counts as "no gate". */
export function readPublishGate(raw: unknown): PublishGate {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    publishable: Array.isArray(o["publishable"]) ? strings(o["publishable"]) : null,
    pending: strings(o["pending"]),
    rejected: Array.isArray(o["rejected"])
      ? (o["rejected"] as unknown[]).filter(
          (r): r is RejectedMedia =>
            !!r &&
            typeof (r as RejectedMedia).path === "string" &&
            typeof (r as RejectedMedia).reason === "string",
        )
      : [],
  };
}
const gateFiles = import.meta.glob("./media-publishable.generated.json", {
  eager: true,
  import: "default",
}) as Record<string, unknown>;
export const publishGate: PublishGate = readPublishGate(Object.values(gateFiles)[0]);

/** Everything the build could not use: the processing report plus the publish gate, one line per file. */
export function allRejected(
  a: RejectedMedia[] = rejectedMedia,
  b: RejectedMedia[] = publishGate.rejected,
): RejectedMedia[] {
  const seen = new Set<string>();
  return [...a, ...b].filter((r) => (seen.has(r.path) ? false : (seen.add(r.path), true)));
}

/** Gallery tiles keep the photo's own shape between these width/height ratios (2:3 to 16:9). */
export const TILE_MIN_RATIO = 2 / 3;
export const TILE_MAX_RATIO = 16 / 9;
/** Frame used when a photo's size is not in the manifest (cropped, as before). */
export const TILE_UNKNOWN_RATIO = 4 / 5;

export interface TileLayout {
  /** Width / height of the tile. */
  ratio: number;
  /** True when the photo is shown whole inside a neutral frame because it is beyond the clamp. */
  framed: boolean;
  /** Never display wider than the photo's own pixels. */
  maxWidth?: number;
  /** False when the size is unknown (the photo is covered into a default frame). */
  known: boolean;
}

/**
 * Natural-proportion decision for gallery tiles. An ordinary portrait (3:4) or landscape (4:3) photo
 * keeps its own shape, uncropped. Only extreme shapes beyond 2:3 .. 16:9 are contained in a clamped
 * frame. Unknown size: a 4:5 cover frame. Small photos are never shown wider than their native width.
 */
export function tileLayout(entry: Pick<ImageEntry, "w" | "h"> | undefined): TileLayout {
  if (!entry || !(entry.w > 0) || !(entry.h && entry.h > 0))
    return { ratio: TILE_UNKNOWN_RATIO, framed: false, known: false };
  const raw = entry.w / entry.h;
  const ratio = Math.min(TILE_MAX_RATIO, Math.max(TILE_MIN_RATIO, raw));
  return { ratio, framed: ratio !== raw, maxWidth: entry.w, known: true };
}
