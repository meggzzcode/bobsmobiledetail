import { useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Photo } from "./Photo";

/**
 * One row of finished work. It moves only when the visitor moves it: swipe, scroll, the arrow keys or
 * the two buttons. No autoplay, and the page's own scrolling is left alone.
 */
export function RecentWork({
  items,
}: {
  items: { image: string; alt: string; caption: string }[];
}) {
  const row = useRef<HTMLUListElement>(null);
  const step = (dir: 1 | -1) => {
    const el = row.current;
    if (!el) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: reduced ? "auto" : "smooth" });
  };
  const arrow =
    "grid size-12 place-items-center rounded-full border border-white/25 text-white hover:border-teal hover:text-teal";
  return (
    <div>
      <ul
        ref={row}
        tabIndex={0}
        aria-label="Photos of Bob's work"
        data-testid="recent-work"
        className="mt-6 flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain pb-3"
      >
        {items.map((g) => (
          <li key={g.image} className="w-[66%] shrink-0 snap-start sm:w-[36%] lg:w-[23%]">
            <figure className="relative">
              <Photo
                src={g.image}
                alt={g.alt}
                // Bob's own pictures: no "Sample" chip (the preview note on Our Work covers permission).
                sample={g.image.startsWith("/review-photos/") ? false : undefined}
                ratio=""
                sizes="(min-width: 1024px) 23vw, (min-width: 640px) 36vw, 66vw"
                className="aspect-[4/5] w-full rounded-3xl"
                tagClassName="top-3 left-3"
              />
              {g.caption && (
                <figcaption className="absolute inset-x-0 bottom-0 rounded-b-3xl bg-gradient-to-t from-ink-2/90 to-transparent px-4 pt-10 pb-3.5 text-sm font-semibold text-white">
                  {g.caption}
                </figcaption>
              )}
            </figure>
          </li>
        ))}
      </ul>
      <div className="mt-2 hidden justify-end gap-2 sm:flex">
        <button
          type="button"
          className={arrow}
          onClick={() => step(-1)}
          aria-label="Earlier photos"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </button>
        <button type="button" className={arrow} onClick={() => step(1)} aria-label="More photos">
          <ChevronRight className="size-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
