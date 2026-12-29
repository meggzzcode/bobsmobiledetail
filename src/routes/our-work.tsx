import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  business,
  comparisons,
  gallery,
  galleryIntro,
  getService,
  GALLERY_CATEGORIES,
} from "@/content";
import { PRIVATE_PREVIEW, SAMPLE_LABEL } from "@/config/demo";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { Photo } from "@/components/site/Photo";
import { ClickToPlayVideo, PlayBadge, usableVideo } from "@/components/site/ClickToPlayVideo";
import { PageHero, SectionHead } from "@/components/site/Section";
import { FinalCTA } from "@/components/site/blocks";
import { BeforeAfter, canShowComparison, isVerifiedPair } from "@/components/site/BeforeAfter";
import { Reveal } from "@/components/site/motion";
import { pageHead } from "@/components/site/seo";
import { useHydrated } from "@/hooks/use-hydrated";
import { REVIEW_PHOTOS } from "@/content/review-photos";
import { Instagram } from "lucide-react";
import { SEARCH_TOWN } from "@/content/search-town";

export const Route = createFileRoute("/our-work")({
  validateSearch: (search: Record<string, unknown>): { category?: string } => {
    const c = search["category"];
    return typeof c === "string" && c ? { category: c } : {};
  },
  head: () =>
    pageHead(
      `Car Detailing Photos, ${SEARCH_TOWN} GA`,
      "Photos of interior and exterior car detailing on local vehicles.",
      "/our-work",
    ),
  component: WorkPage,
});

function WorkPage() {
  const { category: requested } = Route.useSearch();
  const hydrated = useHydrated();
  const category = hydrated ? requested : undefined; // static HTML is the unfiltered gallery
  const review = (REVIEW_PHOTOS?.work ?? []).map((w) => ({
    ...w,
    service: "",
    video: "",
    illustrative: false,
  }));
  const all = [...review, ...gallery];
  const cats = GALLERY_CATEGORIES.filter((c) => all.some((g) => g.category === c.id));
  const active = cats.some((c) => c.id === category) ? category : undefined;
  const items = active ? all.filter((g) => g.category === active) : all;
  const [open, setOpen] = useState<number | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const hasSamples = gallery.some((g) => g.illustrative);
  const current = open !== null ? items[open] : undefined;
  const svc = current ? getService(current.service) : undefined;
  const step = (d: number) =>
    setOpen((i) => (i === null ? i : (i + d + items.length) % items.length));
  const pairs = comparisons.filter(canShowComparison);
  const verified = pairs.some(isVerifiedPair);

  return (
    <>
      <PageHero eyebrow="Our work" title="Car detailing photos.">
        <p className="text-lead max-w-md">{galleryIntro}</p>
        {PRIVATE_PREVIEW && hasSamples && (
          <p className="mt-2 max-w-md text-sm">
            Photos marked "{SAMPLE_LABEL}" are illustrative samples, not Bob's completed work.
          </p>
        )}
      </PageHero>

      <section className="bg-paper pt-4 pb-10 sm:pt-8 sm:pb-16" aria-labelledby="gallery-h">
        <div className="wrap">
          <h2 id="gallery-h" className="sr-only">
            Gallery
          </h2>
          {all.length === 0 ? (
            <p className="text-lg text-muted-ink">
              New photos are on the way. In the meantime, book your detail and Bob can share
              examples.
            </p>
          ) : (
            <>
              {cats.length > 1 && (
                <div
                  role="group"
                  aria-label="Filter gallery"
                  className="sticky top-[var(--header-h)] z-20 bleed flex [@media(max-height:639px)]:static gap-5 overflow-x-auto border-b border-line-light bg-paper px-4 sm:static sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
                >
                  {[{ id: undefined, label: "All" }, ...cats].map((c) => (
                    <Link
                      key={c.label}
                      to="/our-work/"
                      search={c.id ? { category: c.id } : {}}
                      replace
                      resetScroll={false}
                      aria-current={active === c.id ? "true" : undefined}
                      className={`inline-flex min-h-12 min-w-11 shrink-0 items-center justify-center border-b-2 text-sm font-semibold whitespace-nowrap transition-colors ${active === c.id ? "border-teal-deep text-ink" : "border-transparent text-muted-ink hover:text-ink"}`}
                    >
                      {c.label}
                    </Link>
                  ))}
                </div>
              )}
              <p role="status" className="sr-only">
                {`Showing ${items.length} ${items.length === 1 ? "photo" : "photos"}${
                  active ? ` in ${cats.find((c) => c.id === active)?.label ?? active}` : ""
                }`}
              </p>
              <ul className="mt-5 grid grid-cols-2 gap-x-2.5 gap-y-5 sm:mt-8 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-8 lg:grid-cols-4 lg:gap-x-6">
                {items.map((g, i) => (
                  <li key={g.image} className="min-w-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        opener.current = e.currentTarget;
                        setOpen(i);
                      }}
                      className="group block w-full text-left"
                      aria-label={`View larger: ${g.caption}${getService(g.service) ? ` ${getService(g.service)?.name}` : ""}${usableVideo(g.video) ? " (video)" : ""}`}
                    >
                      <span className="relative block">
                        <Photo
                          src={g.image}
                          alt={g.alt}
                          sample={g.illustrative || undefined}
                          ratio=""
                          sizes="(min-width: 1024px) 296px, (min-width: 640px) 33vw, 50vw"
                          className="aspect-[4/3] w-full rounded-2xl"
                          imgClassName="transition-transform duration-700 ease-out motion-reduce:transition-none group-hover:scale-[1.02]"
                          tagClassName="top-2 left-2"
                        />
                        {usableVideo(g.video) && (
                          <PlayBadge className="absolute right-2 bottom-2 size-9" />
                        )}
                      </span>
                      <span className="mt-2 block text-sm leading-snug text-ink">
                        {g.caption}{" "}
                        {getService(g.service) && (
                          <span className="block text-muted-ink">
                            {getService(g.service)?.name}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-8 max-w-md text-sm text-muted-ink">Tap a photo to see it larger.</p>
              {review.length > 0 && (
                <p className="mt-1 max-w-md text-sm text-muted-ink">
                  "{SAMPLE_LABEL}" photos are for review only and need Bob's permission.
                </p>
              )}
            </>
          )}
        </div>
      </section>

      {business.instagram && (
        <div className="bg-paper pb-10">
          <div className="wrap">
            <a
              href={business.instagram}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="see-instagram"
              className={btn({ variant: "outlineLight", className: "max-sm:w-full" })}
            >
              <Instagram className="size-5" aria-hidden="true" /> See more on Instagram
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </div>
        </div>
      )}

      {REVIEW_PHOTOS && (
        <section className="bg-paper pb-12" aria-labelledby="stock-h">
          <div className="wrap">
            <h2 id="stock-h" className="h-sub text-ink">
              Sample photos
            </h2>
            <p className="mt-1 text-sm text-muted-ink">
              Stock pictures to show the look. Not Bob's work.
            </p>
            <ul className="mt-4 grid grid-cols-3 gap-2.5 sm:gap-4">
              {REVIEW_PHOTOS.stock.map((s) => (
                <li key={s.image}>
                  <Photo
                    src={s.image}
                    alt={s.alt}
                    ratio="4 / 5"
                    sizes="33vw"
                    className="rounded-2xl"
                    tagClassName="top-2 left-2"
                  />
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <Dialog open={current !== undefined} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent
          className="on-dark max-w-3xl sm:max-w-4xl border-line-dark bg-ink p-3 text-white max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0 max-sm:p-0 sm:p-5 [&>button]:text-white max-sm:[&>button]:top-3 max-sm:[&>button]:right-3 max-sm:[&>button]:z-20 max-sm:[&>button]:grid max-sm:[&>button]:size-11 max-sm:[&>button]:place-items-center max-sm:[&>button]:rounded-full max-sm:[&>button]:bg-ink/70 max-sm:[&>button]:opacity-100"
          ref={dialogRef}
          // Open: focus the dialog itself (its title is announced), not an arbitrary arrow button.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            dialogRef.current?.focus();
          }}
          // Close: return focus to the photo that opened it.
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            opener.current?.focus();
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") step(1);
            if (e.key === "ArrowLeft") step(-1);
          }}
        >
          {current && (
            <div
              className="flex h-full flex-col sm:block"
              onTouchStart={(e) => {
                const t = e.touches[0];
                touch.current = t ? { x: t.clientX, y: t.clientY } : null;
              }}
              onTouchEnd={(e) => {
                const t = e.changedTouches[0];
                const s0 = touch.current;
                touch.current = null;
                if (!t || !s0) return;
                const dx = t.clientX - s0.x;
                // A deliberate horizontal swipe (not a vertical scroll) moves to the next/previous photo.
                if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(t.clientY - s0.y) * 1.5)
                  step(dx < 0 ? 1 : -1);
              }}
            >
              <DialogTitle className="sr-only">{current.caption}</DialogTitle>
              <DialogDescription className="sr-only">
                {current.alt}. Use the left and right arrow keys or the previous and next buttons to
                move between photos. Press Escape to close.
              </DialogDescription>
              <div className="relative min-h-0 flex-1 sm:flex-none">
                {usableVideo(current.video) ? (
                  <ClickToPlayVideo
                    key={current.video}
                    src={current.video ?? ""}
                    label={current.caption}
                    className="mx-auto max-h-[68vh] w-full touch-pan-y sm:max-w-[40rem] sm:rounded-2xl"
                  />
                ) : (
                  <Photo
                    src={current.image}
                    alt={current.alt}
                    sample={current.illustrative || undefined}
                    ratio=""
                    fit="contain"
                    priority
                    sizes="(min-width: 1024px) 480px, 100vw"
                    className="mx-auto h-full touch-pan-y bg-ink sm:aspect-[4/3] sm:h-auto sm:max-h-[70vh] sm:max-w-[44rem] sm:rounded-2xl"
                    tagClassName="top-3 left-3"
                  />
                )}
                <button
                  type="button"
                  onClick={() => step(-1)}
                  className="absolute top-1/2 left-2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-ink/70 text-white sm:hidden"
                  aria-label="Previous photo"
                >
                  <ChevronLeft aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => step(1)}
                  className="absolute top-1/2 right-2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-ink/70 text-white sm:hidden"
                  aria-label="Next photo"
                >
                  <ChevronRight aria-hidden="true" />
                </button>
              </div>
              <div
                className="flex flex-col gap-3 p-4 pt-3 sm:flex-row sm:items-center sm:justify-between sm:p-0 sm:pt-4"
                style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
              >
                <div className="min-w-0">
                  <p className="font-display text-2xl font-bold">{current.caption}</p>
                  {svc && <p className="text-sm text-white">{svc.name}</p>}
                  <p className="text-sm text-mist" aria-live="polite">
                    {(open ?? 0) + 1} of {items.length}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => step(-1)}
                    className="hidden size-12 place-items-center rounded-md border border-line-dark hover:border-teal sm:grid"
                    aria-label="Previous photo"
                  >
                    <ChevronLeft aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => step(1)}
                    className="hidden size-12 place-items-center rounded-md border border-line-dark hover:border-teal sm:grid"
                    aria-label="Next photo"
                  >
                    <ChevronRight aria-hidden="true" />
                  </button>
                  {svc && !svc.unavailable && (
                    <Link
                      to="/request-quote/"
                      search={{ service: svc.id }}
                      className={btn({
                        variant: "teal",
                        size: "sm",
                        className: "min-h-12 max-sm:flex-1",
                      })}
                    >
                      Book {svc.name} <Arrow />
                    </Link>
                  )}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {pairs.length > 0 && (
        <section className="bg-stone section-y" aria-labelledby="ba-h">
          <div className="wrap">
            <Reveal>
              <SectionHead
                id="ba-h"
                eyebrow={verified ? "Before & after" : "Sample comparison"}
                title={
                  verified ? "From everyday mess to a fresh start." : "How a comparison looks."
                }
              >
                {!verified &&
                  "A demonstration pair so you can see how before-and-after photos will appear. These are not Bob's completed work."}
              </SectionHead>
            </Reveal>
            <div className="mt-6 grid gap-10 sm:mt-10 lg:grid-cols-2 lg:gap-16">
              {pairs.map((c) => (
                <BeforeAfter key={c.title} c={c} />
              ))}
            </div>
          </div>
        </section>
      )}

      <FinalCTA
        title="Want this kind of attention for your vehicle?"
        body="Book your detail. Bob confirms your price and time."
      />
    </>
  );
}
