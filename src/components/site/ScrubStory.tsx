import { SAMPLE_LABEL } from "@/config/demo";
import { isApprovedImage } from "@/content";
import { imageSrcSet } from "./Photo";

export interface Beat {
  image: string;
  alt: string;
  caption: string;
}

/**
 * "From foam to finish": three real-looking beats that crossfade with a slow push-in as the visitor scrolls past
 * a sticky stage. Pure CSS (a view timeline on the track, see styles.css `.scrub*`): no scroll JavaScript, the
 * content is all in the document, and without `animation-timeline` support or with reduced motion it is simply a
 * row of captioned photos. The page's first screen and LCP image are untouched.
 *
 * Only renders when every photograph is approved for display, and always carries the sample label when the
 * images are samples (so illustrative imagery is never passed off as the owner's own work).
 */
export function ScrubStory({ beats, sample }: { beats: Beat[]; sample: boolean }) {
  if (beats.length < 2 || !beats.every((b) => isApprovedImage(b.image))) return null;
  return (
    <div className="scrub" style={{ ["--n" as string]: beats.length }}>
      <div className="scrub-track">
        <div className="scrub-stage">
          {beats.map((b, i) => (
            <figure className="scrub-beat" style={{ ["--i" as string]: i }} key={b.image}>
              <div className="scrub-frame">
                <img
                  className="scrub-img"
                  src={b.image}
                  srcSet={imageSrcSet(b.image)}
                  sizes="(min-width: 1024px) 832px, 100vw"
                  alt={b.alt}
                  width={1536}
                  height={1024}
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                />
              </div>
              <figcaption className="scrub-cap">{b.caption}</figcaption>
            </figure>
          ))}
          {sample && <span className="scrub-sample">{SAMPLE_LABEL}</span>}
        </div>
      </div>
    </div>
  );
}
