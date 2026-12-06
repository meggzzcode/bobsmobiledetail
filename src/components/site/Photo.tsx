import { useState } from "react";
import { isApprovedImage } from "@/content";
import { SampleTag } from "./SampleTag";
import { imageManifest, smartFitMode, type FitMode } from "@/lib/media";

/** Responsive candidates for approved images that have pre-generated -<width>w.webp copies (480, 800,
 * 1280, 1600 ... as listed in src/lib/image-variants.json). Any other path (e.g. a new CMS upload the
 * processing step has not seen yet) is served as-is. */
export function imageSrcSet(src: string): string | undefined {
  const e = imageManifest[src];
  if (!e || !(e.w > 0)) return undefined;
  const base = src.replace(/\.[a-z0-9]+$/i, "");
  const widths = [...new Set((e.v ?? []).filter((w) => w > 0 && w < e.w))].sort((a, b) => a - b);
  return [...widths.map((w) => `${base}-${w}w.webp ${w}w`), `${src} ${e.w}w`].join(", ");
}

/** The frame shape(s) "smart" fit decides against: one ratio, or one per breakpoint (base, then from sm). */
export type FitFrame = string | { base: string; sm?: string };

const IMG_CLASS: Record<FitMode, string> = { cover: "object-cover", contain: "object-contain" };
const IMG_SM_CLASS: Record<FitMode, string> = {
  cover: "sm:object-cover",
  contain: "sm:object-contain",
};

interface Props {
  src: string;
  alt: string;
  ratio?: string; // CSS aspect-ratio; pass "" to size with classes instead (e.g. responsive aspect-*)
  priority?: boolean;
  /** Rendered width hint for the browser, e.g. "(min-width:1024px) 50vw, 100vw". */
  sizes?: string;
  /**
   * "cover" (default): fill the frame, cropping the edges.
   * "smart": when the photo's shape (from the media manifest) is far from the frame's, show the whole photo
   * over a blurred copy of itself instead of cropping hard; otherwise (or when its size is unknown) cover.
   */
  fit?: "cover" | "smart";
  /** For fit="smart" with class-sized frames (`ratio=""`): the frame shape(s) to decide against. */
  fitFrame?: FitFrame;
  sample?: boolean | undefined;
  className?: string;
  imgClassName?: string;
  tagClassName?: string;
}

/** Fixed-ratio photo with object-cover so portrait or landscape replacements never distort. */
export function Photo({
  src,
  alt,
  ratio = "3 / 2",
  priority = false,
  sizes = "(min-width: 1024px) 45vw, 100vw",
  fit = "cover",
  fitFrame,
  sample,
  className = "",
  imgClassName = "",
  tagClassName = "",
}: Props) {
  const [broken, setBroken] = useState(false);
  const isSample = sample ?? (src ?? "").startsWith("/demo-assets/");
  const shown = !!src && !broken && isApprovedImage(src);
  const entry = imageManifest[src];
  const srcSet = imageSrcSet(src);
  const frame: FitFrame | undefined = fitFrame ?? (ratio || undefined);
  const baseFrame = typeof frame === "object" ? frame.base : frame;
  const smFrame = typeof frame === "object" ? (frame.sm ?? frame.base) : frame;
  const base: FitMode = fit === "smart" ? smartFitMode(entry, baseFrame) : "cover";
  const sm: FitMode = fit === "smart" ? smartFitMode(entry, smFrame) : "cover";
  const contained = base === "contain" || sm === "contain";
  const common = {
    src,
    srcSet,
    sizes: srcSet ? sizes : undefined,
    decoding: "async" as const,
    loading: priority ? ("eager" as const) : ("lazy" as const),
    fetchPriority: priority ? ("high" as const) : ("auto" as const),
  };
  return (
    <figure
      className={`relative overflow-hidden ${contained ? "bg-stone" : "bg-surface"} ${className}`}
      style={ratio ? { aspectRatio: ratio } : undefined}
      data-fit={fit === "smart" ? (base === sm ? base : `${base}-${sm}`) : undefined}
    >
      {shown && contained ? (
        <>
          {/* Decorative, same URL as the photo (one download): a soft blurred copy fills the spare space. */}
          <img
            {...common}
            alt=""
            aria-hidden="true"
            onError={() => setBroken(true)}
            className={`absolute inset-0 size-full scale-125 object-cover opacity-70 blur-2xl ${base === "contain" ? "" : "max-sm:hidden"} ${sm === "contain" ? "" : "sm:hidden"}`}
          />
          {/* Never wider than the photo's own pixels, so a small photo is not blown up. */}
          <div
            className="absolute inset-0 mx-auto"
            style={base === sm && entry?.w ? { maxWidth: `${entry.w}px` } : undefined}
          >
            <img
              {...common}
              alt={alt}
              onError={() => setBroken(true)}
              className={`absolute inset-0 size-full ${IMG_CLASS[base]} ${IMG_SM_CLASS[sm]} ${imgClassName}`}
            />
          </div>
        </>
      ) : shown ? (
        <img
          {...common}
          alt={alt}
          onError={() => setBroken(true)}
          className={`absolute inset-0 size-full object-cover ${imgClassName}`}
        />
      ) : (
        <div className="absolute inset-0 grid place-items-center text-mist">
          <span className="font-display text-2xl font-bold tracking-wide text-teal/60">BOB'S</span>
        </div>
      )}
      {shown && <SampleTag show={isSample} className={tagClassName} />}
    </figure>
  );
}
