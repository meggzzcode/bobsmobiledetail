import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ILLUSTRATIVE_LABEL, PRIVATE_PREVIEW, SAMPLE_LABEL } from "@/config/demo";
import { isApprovedImage, type Comparison } from "@/content";
import { imageSrcSet } from "./Photo";

/**
 * A comparison slider is a claim: "this is the same vehicle, before and after". So it only renders
 * for a pair the owner has verified, with both photos approved. Illustrative sample pairs are only
 * shown in private previews and are always labelled as not Bob's work. Anything else returns null
 * and the page keeps its plain gallery.
 */
export function isVerifiedPair(c: Comparison): boolean {
  return c.verified === true && !c.illustrative;
}
export function canShowComparison(c: Comparison): boolean {
  if (!c.before?.trim() || !c.after?.trim() || c.before === c.after) return false;
  if (!isApprovedImage(c.before) || !isApprovedImage(c.after)) return false;
  return isVerifiedPair(c) || (c.illustrative && PRIVATE_PREVIEW);
}

const STEP = 5;
const clamp = (n: number) => Math.min(100, Math.max(0, n));

/**
 * One quiet cue that the slider moves: when it first scrolls into view the handle sweeps out and back once
 * (about 1.6 s). Never with reduced motion, never after the visitor has touched it, never repeated.
 */
function useSweepOnce(
  enabled: boolean,
  box: React.RefObject<HTMLDivElement | null>,
  setPos: (n: number) => void,
  touched: React.RefObject<boolean>,
) {
  useEffect(() => {
    const el = box.current;
    if (!enabled || !el || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        const start = performance.now();
        const dur = 1600;
        const tick = (now: number) => {
          if (touched.current) return;
          const t = Math.min(1, (now - start) / dur);
          // 50 -> 12 -> 88 -> 50, eased
          const wave =
            t < 0.35 ? -t / 0.35 : t < 0.8 ? -1 + ((t - 0.35) / 0.45) * 2 : 1 - (t - 0.8) / 0.2;
          setPos(Math.round(50 + 38 * wave));
          if (t < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [enabled, box, setPos, touched]);
}

export function BeforeAfter({
  c,
  sizes = "(min-width: 1024px) 40vw, 100vw",
  sweep = false,
}: {
  c: Comparison;
  sizes?: string;
  sweep?: boolean;
}) {
  const [pos, setPos] = useState(50);
  const [broken, setBroken] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const touched = useRef(false);
  const labelId = useId();
  useSweepOnce(sweep, box, setPos, touched);
  if (broken || !canShowComparison(c)) return null;

  const fromPointer = (e: PointerEvent) => {
    touched.current = true;
    const r = box.current?.getBoundingClientRect();
    if (!r || r.width === 0) return;
    setPos(clamp(Math.round(((e.clientX - r.left) / r.width) * 100)));
  };
  const onKey = (e: KeyboardEvent) => {
    touched.current = true;
    const big = e.shiftKey ? 4 : 1;
    const k = e.key;
    if (k === "ArrowLeft" || k === "ArrowDown") setPos((p) => clamp(p - STEP * big));
    else if (k === "ArrowRight" || k === "ArrowUp") setPos((p) => clamp(p + STEP * big));
    else if (k === "PageDown") setPos((p) => clamp(p - 20));
    else if (k === "PageUp") setPos((p) => clamp(p + 20));
    else if (k === "Home") setPos(0);
    else if (k === "End") setPos(100);
    else return;
    e.preventDefault();
  };
  const img = (src: string, alt: string) => (
    <img
      src={src}
      srcSet={imageSrcSet(src)}
      sizes={sizes}
      alt={alt}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setBroken(true)}
      className="absolute inset-0 size-full object-cover"
    />
  );

  return (
    <figure className="min-w-0 max-w-xl">
      <figcaption id={labelId} className="mb-3 font-display text-2xl font-bold text-ink">
        {c.title}
      </figcaption>
      <div
        ref={box}
        className="relative aspect-[4/3] touch-pan-y overflow-hidden rounded-sm bg-surface select-none"
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          fromPointer(e);
        }}
        onPointerMove={(e) => dragging.current && fromPointer(e)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        {img(c.after, c.afterAlt)}
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
          {img(c.before, c.beforeAlt)}
        </div>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white"
          style={{ left: `${pos}%` }}
        />
        <div
          role="slider"
          tabIndex={0}
          aria-labelledby={labelId}
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pos}
          aria-valuetext={`${pos}% before, ${100 - pos}% after`}
          onKeyDown={onKey}
          className="absolute top-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize place-items-center rounded-full border-2 border-white bg-ink text-white"
          style={{ left: `${pos}%` }}
        >
          <svg
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M9 6l-6 6 6 6M15 6l6 6-6 6" />
          </svg>
        </div>
        <span className="pointer-events-none absolute bottom-2 left-2 rounded-sm bg-ink px-2 py-1 text-xs font-semibold text-white">
          Before
        </span>
        <span className="pointer-events-none absolute right-2 bottom-2 rounded-sm bg-paper px-2 py-1 text-xs font-semibold text-ink">
          After
        </span>
      </div>
      <p className="mt-2 text-sm text-muted-ink">
        Drag the handle, or focus it and use the arrow keys.
        {c.illustrative && (
          <>
            {" "}
            <strong className="font-semibold text-ink">
              {PRIVATE_PREVIEW ? SAMPLE_LABEL : ILLUSTRATIVE_LABEL}. Illustrative pair, not Bob's
              completed work.
            </strong>
          </>
        )}
      </p>
    </figure>
  );
}
