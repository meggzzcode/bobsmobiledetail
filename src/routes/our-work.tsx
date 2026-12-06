import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { comparisons, gallery, galleryIntro, getService, GALLERY_CATEGORIES } from "@/content";
import { PRIVATE_PREVIEW, SAMPLE_LABEL } from "@/config/demo";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { Photo } from "@/components/site/Photo";
import { SectionHead } from "@/components/site/Section";
import { BeforeAfter, FinalCTA } from "@/components/site/blocks";
import { pageHead } from "@/components/site/seo";
import { useHydrated } from "@/hooks/use-hydrated";

export const Route = createFileRoute("/our-work")({
  validateSearch: (search: Record<string, unknown>): { category?: string } => {
    const c = search["category"];
    return typeof c === "string" && c ? { category: c } : {};
  },
  head: () =>
    pageHead(
      "Our Work",
      "Interior and exterior detailing photography and before-and-after examples.",
      "/our-work",
    ),
  component: WorkPage,
});

function WorkPage() {
  const { category: requested } = Route.useSearch();
  const hydrated = useHydrated();
  const category = hydrated ? requested : undefined; // static HTML is the unfiltered gallery
  const cats = GALLERY_CATEGORIES.filter((c) => gallery.some((g) => g.category === c.id));
  const active = cats.some((c) => c.id === category) ? category : undefined;
  const items = active ? gallery.filter((g) => g.category === active) : gallery;
  const [open, setOpen] = useState<number | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const current = open !== null ? items[open] : undefined;
  const svc = current ? getService(current.service) : undefined;
  const step = (d: number) =>
    setOpen((i) => (i === null ? i : (i + d + items.length) % items.length));

  return (
    <>
      <section className="bg-ink text-white">
        <div className="wrap py-8 sm:py-14 lg:py-20">
          <p className="eyebrow text-teal">Our work</p>
          <h1 className="h-display mt-2 sm:mt-4">See the difference.</h1>
          <p className="mt-3 max-w-xl text-base text-mist sm:mt-5 sm:text-lg">{galleryIntro}</p>
          {PRIVATE_PREVIEW && (
            <p className="mt-2 text-xs text-pink sm:mt-3 sm:text-sm">
              Photos marked "{SAMPLE_LABEL}" are illustrative; the rest are Bob's real work.
            </p>
          )}
        </div>
      </section>

      <section className="bg-paper pb-8 sm:section-y" aria-labelledby="gallery-h">
        <div className="wrap">
          <h2 id="gallery-h" className="sr-only">
            Gallery
          </h2>
          {gallery.length === 0 ? (
            <p className="text-lg text-slate/80">
              New photos are on the way. In the meantime, request a quote and Bob can share
              examples.
            </p>
          ) : (
            <>
              {cats.length > 1 && (
                <div
                  role="group"
                  aria-label="Filter gallery"
                  className="sticky top-14 z-20 bleed flex gap-2 overflow-x-auto bg-paper py-2.5 sm:static sm:mx-0 sm:flex-wrap sm:overflow-visible sm:bg-transparent sm:px-0 sm:py-0"
                >
                  {[{ id: undefined, label: "All" }, ...cats].map((c) => (
                    <Link
                      key={c.label}
                      to="/our-work"
                      search={c.id ? { category: c.id } : {}}
                      replace
                      resetScroll={false}
                      aria-current={active === c.id ? "true" : undefined}
                      className={`inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-semibold whitespace-nowrap transition-colors sm:px-5 ${active === c.id ? "border-ink bg-ink text-white" : "border-ink/20 text-ink hover:border-ink"}`}
                    >
                      {c.label}
                    </Link>
                  ))}
                </div>
              )}
              <ul className="mt-2 grid grid-cols-2 gap-1.5 sm:mt-8 sm:gap-3 lg:grid-cols-3">
                {items.map((g, i) => (
                  <li
                    key={g.image}
                    className={i === 0 && !active ? "col-span-2 lg:row-span-2" : ""}
                  >
                    <button
                      type="button"
                      onClick={() => setOpen(i)}
                      className="group relative block size-full overflow-hidden rounded-lg text-left"
                      aria-label={`View larger: ${g.caption}`}
                    >
                      <Photo
                        src={g.image}
                        alt={g.alt}
                        sample={g.illustrative || undefined}
                        ratio=""
                        sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 50vw"
                        className={`h-full sm:h-auto ${i === 0 && !active ? "aspect-[16/10] sm:aspect-[4/3]" : "aspect-[4/5] sm:aspect-[3/2]"}`}
                        imgClassName="transition-transform duration-500 group-hover:scale-[1.03]"
                        tagClassName="top-2 left-2"
                      />
                      <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-ink/85 to-transparent p-2.5 pt-8 text-xs leading-tight font-medium text-white sm:p-4 sm:pt-10 sm:text-base">
                        {g.caption}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>

      <Dialog open={current !== undefined} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent
          className="max-w-5xl border-line-dark bg-ink p-3 text-white max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0 max-sm:p-0 sm:p-4 [&>button]:text-white max-sm:[&>button]:top-3 max-sm:[&>button]:right-3 max-sm:[&>button]:z-20 max-sm:[&>button]:grid max-sm:[&>button]:size-11 max-sm:[&>button]:place-items-center max-sm:[&>button]:rounded-full max-sm:[&>button]:bg-ink/70 max-sm:[&>button]:opacity-100"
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
              <DialogDescription className="sr-only">{current.alt}</DialogDescription>
              <div className="relative min-h-0 flex-1 sm:flex-none">
                <Photo
                  src={current.image}
                  alt={current.alt}
                  sample={current.illustrative || undefined}
                  ratio=""
                  priority
                  sizes="(min-width: 1024px) 1000px, 100vw"
                  className="h-full touch-pan-y bg-ink sm:aspect-[3/2] sm:h-auto sm:rounded-md"
                  imgClassName="object-contain sm:object-cover"
                  tagClassName="top-3 left-3"
                />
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
                className="flex flex-col gap-3 p-4 pt-3 sm:flex-row sm:items-center sm:justify-between sm:p-0 sm:pt-2"
                style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
              >
                <div className="min-w-0">
                  <p className="font-display text-2xl font-bold">{current.caption}</p>
                  <p className="text-sm text-mist">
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
                  {svc && (
                    <Link
                      to="/request-quote"
                      search={{ service: svc.id }}
                      className={btn({
                        variant: "teal",
                        size: "sm",
                        className: "min-h-12 max-sm:flex-1",
                      })}
                    >
                      Quote for {svc.name} <Arrow />
                    </Link>
                  )}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {comparisons.length > 0 && (
        <section className="border-t border-line-light bg-white section-y" aria-labelledby="ba-h">
          <div className="wrap">
            <SectionHead
              id="ba-h"
              eyebrow="Before & after"
              title="From everyday mess to a fresh start."
            />
            <div className="mt-6 grid gap-8 sm:mt-10 sm:gap-12 lg:grid-cols-2">
              {comparisons.map((c) => (
                <BeforeAfter key={c.title} c={c} />
              ))}
            </div>
          </div>
        </section>
      )}

      <FinalCTA
        title="Want this kind of attention for your vehicle?"
        body="Get a personalized quote."
      />
    </>
  );
}
