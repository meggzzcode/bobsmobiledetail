import { useState } from "react";
import { isApprovedImage } from "@/content";
import { SampleTag } from "./SampleTag";
import { imageManifest, tileLayout } from "@/lib/media";
import { REVIEW_PHOTOS } from "@/content/review-photos";

/** Responsive candidates for approved images that have pre-generated -<width>w.webp copies (480, 800,
 * 1280, 1600 ... as listed in src/lib/image-variants.json). Any other path (e.g. a new CMS upload the
 * processing step has not seen yet) is served as-is. */
export function imageSrcSet(src: string): string | undefined {
  const e = imageManifest[src] ?? REVIEW_PHOTOS?.sizes[src];
  if (!e || !(e.w > 0)) return undefined;
  const base = src.replace(/\.[a-z0-9]+$/i, "");
  const widths = [...new Set((e.v ?? []).filter((w) => w > 0 && w < e.w))].sort((a, b) => a - b);
  return [...widths.map((w) => `${base}-${w}w.webp ${w}w`), `${src} ${e.w}w`].join(", ");
}

interface Props {
  src: string;
  alt: string;
  ratio?: string; // CSS aspect-ratio; pass "" to size with classes instead (e.g. responsive aspect-*)
  priority?: boolean;
  /** Rendered width hint for the browser, e.g. "(min-width:1024px) 50vw, 100vw". */
  sizes?: string;
  /**
   * "cover" (default): fill the frame with the subject centred, cropping the edges (hero, About, service,
   * partnership: fixed frames). "natural": the photo keeps its own proportions (clamped to 2:3 .. 16:9,
   * see tileLayout), never cropped, never wider than its own pixels; used by gallery tiles. "contain":
   * the whole photo inside the given frame (the larger viewer).
   */
  fit?: "cover" | "natural" | "contain";
  sample?: boolean | undefined;
  /** Separate crops for one big picture: `narrow` for phones and tablets, `wide` from 1024px. */
  crops?: { narrow: string; wide: string } | undefined;
  className?: string;
  imgClassName?: string;
  tagClassName?: string;
}

/** Photo that never stretches: fixed frames crop with object-cover, natural tiles keep their shape. */
export function Photo({
  src,
  alt,
  ratio = "3 / 2",
  priority = false,
  sizes = "(min-width: 1024px) 45vw, 100vw",
  fit = "cover",
  sample,
  crops,
  className = "",
  imgClassName = "",
  tagClassName = "",
}: Props) {
  const [broken, setBroken] = useState(false);
  // Review photos (src/content/review-photos.ts) get a fainter label; they never reach the live site.
  const review = (src ?? "").startsWith("/review-photos/");
  const isSample = sample ?? (review || (src ?? "").startsWith("/demo-assets/"));
  const shown = !!src && !broken && isApprovedImage(src);
  const entry = imageManifest[src];
  const srcSet = crops?.narrow ?? imageSrcSet(src);
  const layout = fit === "natural" ? tileLayout(entry) : undefined;
  const common = {
    src,
    srcSet,
    sizes: srcSet ? sizes : undefined,
    decoding: "async" as const,
    loading: priority ? ("eager" as const) : ("lazy" as const),
    fetchPriority: priority ? ("high" as const) : ("auto" as const),
    onError: () => setBroken(true),
  };
  const placeholder = (
    <div className="absolute inset-0 grid place-items-center text-mist">
      <span className="font-display text-2xl font-bold tracking-wide text-teal/60">BOB'S</span>
    </div>
  );

  if (layout) {
    // Natural tile: a neutral stone backing, the photo centred at its own shape and never past its own width.
    return (
      <figure
        className={`relative overflow-hidden bg-stone ${className}`}
        data-fit={layout.framed ? "framed" : layout.known ? "natural" : "cover"}
      >
        <div
          className="relative mx-auto"
          style={{
            aspectRatio: String(layout.ratio),
            maxWidth: layout.maxWidth ? `${layout.maxWidth}px` : undefined,
          }}
        >
          {shown ? (
            <img
              {...common}
              alt={alt}
              className={`photo-grade absolute inset-0 size-full ${layout.framed ? "object-contain" : "object-cover"} ${imgClassName}`}
            />
          ) : (
            placeholder
          )}
        </div>
        {shown && <SampleTag show={isSample} subtle={review} className={tagClassName} />}
      </figure>
    );
  }

  const contain = fit === "contain";
  return (
    <figure
      className={`relative overflow-hidden ${contain ? "bg-stone" : "bg-surface"} ${className}`}
      style={ratio ? { aspectRatio: ratio } : undefined}
      data-fit={contain ? "contain" : undefined}
    >
      {shown && contain ? (
        // Never wider than the photo's own pixels, so a small photo is not blown up.
        <div
          className="absolute inset-0 mx-auto"
          style={entry?.w ? { maxWidth: `${entry.w}px` } : undefined}
        >
          <img
            {...common}
            alt={alt}
            className={`photo-grade absolute inset-0 size-full object-contain ${imgClassName}`}
          />
        </div>
      ) : shown && crops ? (
        <picture>
          <source media="(min-width: 1024px)" srcSet={crops.wide} sizes={sizes} />
          <img
            {...common}
            alt={alt}
            className={`photo-grade absolute inset-0 size-full object-cover ${imgClassName}`}
          />
        </picture>
      ) : shown ? (
        <img
          {...common}
          alt={alt}
          className={`photo-grade absolute inset-0 size-full object-cover ${imgClassName}`}
        />
      ) : (
        placeholder
      )}
      {shown && <SampleTag show={isSample} subtle={review} className={tagClassName} />}
    </figure>
  );
}
