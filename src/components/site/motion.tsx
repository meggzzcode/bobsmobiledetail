import { useEffect, useRef, type CSSProperties, type ElementType, type ReactNode } from "react";

/**
 * Motion primitives (see docs/DESIGN-SYSTEM.md, "Motion inventory").
 *
 * Progressive enhancement: both components render their children fully visible on the server and
 * without JavaScript. `Reveal` only hides an element after hydration, and only if it is still below
 * the viewport, so nothing the visitor can already see ever flashes. Everything runs once.
 */

let observer: IntersectionObserver | null = null;

function reducedMotion() {
  return (
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Do not fade a photo in before it has loaded (an empty box fading in looks like a glitch). */
function whenImagesReady(el: HTMLElement, done: () => void) {
  const imgs = Array.from(el.querySelectorAll("img")).filter((i) => !i.complete);
  if (!imgs.length) return done();
  let left = imgs.length;
  const one = () => {
    left -= 1;
    if (left === 0) done();
  };
  imgs.forEach((i) => {
    i.addEventListener("load", one, { once: true });
    i.addEventListener("error", one, { once: true });
  });
  window.setTimeout(done, 1500); // never leave content hidden because of a slow image
}

/** One shared observer for every Reveal on the page. */
function shared(): IntersectionObserver {
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        observer?.unobserve(e.target);
        const el = e.target as HTMLElement;
        let shown = false;
        const show = () => {
          if (shown) return;
          shown = true;
          requestAnimationFrame(() => {
            el.setAttribute("data-reveal", "done");
          });
        };
        whenImagesReady(el, show);
      }
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
  );
  return observer;
}

/**
 * Settles its children in once (opacity plus a 6 to 10px rise, 400 to 600ms) when they first scroll
 * into view. `delay` (ms) staggers siblings, sparingly. Does nothing under reduced motion.
 */
export function Reveal({
  children,
  as,
  className = "",
  delay = 0,
}: {
  children: ReactNode;
  as?: ElementType;
  className?: string;
  delay?: number;
}) {
  const Tag: ElementType = as ?? "div";
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined" || reducedMotion()) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return; // already on screen
    el.setAttribute("data-reveal", "pending");
    shared().observe(el);
    return () => {
      observer?.unobserve(el);
      el.removeAttribute("data-reveal");
    };
  }, []);
  return (
    <Tag
      ref={ref}
      className={`reveal ${className}`}
      style={delay ? ({ "--reveal-delay": `${delay}ms` } as CSSProperties) : undefined}
    >
      {children}
    </Tag>
  );
}

/** Hero photo: eases from 1.015 to 1 once (CSS animation, 700ms). Never hides or delays the image. */
export function HeroSettle({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  // The clip box keeps the 1.015 scale from ever causing horizontal overflow at the viewport edge.
  return (
    <div className={`hero-shine overflow-hidden ${className}`}>
      <div className="hero-settle h-full">{children}</div>
    </div>
  );
}
