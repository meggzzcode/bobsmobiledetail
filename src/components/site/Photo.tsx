import { useState } from "react";
import { isApprovedImage } from "@/content";
import { SampleTag } from "./SampleTag";

interface Props {
  src: string;
  alt: string;
  ratio?: string; // CSS aspect-ratio; pass "" to size with classes instead (e.g. responsive aspect-*)
  priority?: boolean;
  sample?: boolean;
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
