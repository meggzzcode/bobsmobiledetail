import { useState } from "react";
import { isApprovedImage } from "@/content";
import { SampleTag } from "./SampleTag";
import variants from "@/lib/image-variants.json";

const VARIANTS = variants as Record<string, { w: number; v: number[] }>;

/** Responsive candidates for approved images that have pre-generated -480w/-800w copies (see
 * scripts/make-image-variants.py). Any other path (e.g. a new CMS upload) is served as-is. */
export function imageSrcSet(src: string): string | undefined {
  const e = VARIANTS[src];
  if (!e) return undefined;
  const base = src.replace(/\.webp$/, "");
  return [...e.v.map((w) => `${base}-${w}w.webp ${w}w`), `${src} ${e.w}w`].join(", ");
}

interface Props {
  src: string;
  alt: string;
  ratio?: string; // CSS aspect-ratio; pass "" to size with classes instead (e.g. responsive aspect-*)
  priority?: boolean;
  /** Rendered width hint for the browser, e.g. "(min-width:1024px) 50vw, 100vw". */
  sizes?: string;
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
  sample,
  className = "",
  imgClassName = "",
  tagClassName = "",
}: Props) {
  const [broken, setBroken] = useState(false);
  const isSample = sample ?? (src ?? "").startsWith("/demo-assets/");
  return (
    <figure
      className={`relative overflow-hidden bg-surface ${className}`}
      style={ratio ? { aspectRatio: ratio } : undefined}
    >
      {src && !broken && isApprovedImage(src) ? (
        <img
          src={src}
          srcSet={imageSrcSet(src)}
          sizes={imageSrcSet(src) ? sizes : undefined}
          alt={alt}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          decoding="async"
          onError={() => setBroken(true)}
          className={`absolute inset-0 size-full object-cover ${imgClassName}`}
        />
      ) : (
        <div className="absolute inset-0 grid place-items-center text-mist">
          <span className="font-display text-2xl font-bold tracking-wide text-teal/60">BOB'S</span>
        </div>
      )}
      {src && !broken && isApprovedImage(src) && (
        <SampleTag show={isSample} className={tagClassName} />
      )}
    </figure>
  );
}
