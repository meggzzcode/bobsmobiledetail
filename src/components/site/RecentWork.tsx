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
    "grid size-12 place-items-center rounded-full border border-white/40 text-white hover:bg-white/10";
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
          <li key={g.image} className="w-[78%] shrink-0 snap-start sm:w-[44%] lg:w-[30%]">
            <figure>
              <Photo
                src={g.image}
                alt={g.alt}
                ratio=""
                sizes="(min-width: 1024px) 30vw, (min-width: 640px) 44vw, 78vw"
                className="aspect-[4/3] w-full rounded-lg"
              />
              {g.caption && <figcaption className="mt-2 text-sm text-mist">{g.caption}</figcaption>}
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
