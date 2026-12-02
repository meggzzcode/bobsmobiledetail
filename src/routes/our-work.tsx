import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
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
  const current = open !== null ? items[open] : undefined;
  const svc = current ? getService(current.service) : undefined;
  const step = (d: number) =>
    setOpen((i) => (i === null ? i : (i + d + items.length) % items.length));

  return (
    <>
      <section className="bg-ink text-white">
        <div className="wrap py-14 lg:py-20">
          <p className="eyebrow text-teal">Our work</p>
          <h1 className="h-display mt-4">See the difference.</h1>
          <p className="mt-5 max-w-xl text-lg text-mist">{galleryIntro}</p>
          {PRIVATE_PREVIEW && (
            <p className="mt-3 text-sm text-pink">
              Photos marked "{SAMPLE_LABEL}" are illustrative; the rest are Bob's real work.
            </p>
          )}
        </div>
      </section>

      <section className="bg-paper section-y" aria-labelledby="gallery-h">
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
                <div role="group" aria-label="Filter gallery" className="flex flex-wrap gap-2">
                  {[{ id: undefined, label: "All" }, ...cats].map((c) => (
                    <Link
                      key={c.label}
                      to="/our-work"
                      search={c.id ? { category: c.id } : {}}
                      replace
                      resetScroll={false}
                      aria-current={active === c.id ? "true" : undefined}
                      className={`inline-flex min-h-11 items-center rounded-full border px-5 text-sm font-semibold transition-colors ${active === c.id ? "border-ink bg-ink text-white" : "border-ink/20 text-ink hover:border-ink"}`}
                    >
                      {c.label}
                    </Link>
                  ))}
                </div>
              )}
              <ul className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((g, i) => (
                  <li
                    key={g.image}
                    className={i === 0 && !active ? "sm:col-span-2 lg:row-span-2" : ""}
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
                        sample={g.illustrative}
                        ratio={i === 0 && !active ? "4 / 3" : "3 / 2"}
                        className="h-full"
                        imgClassName="transition-transform duration-500 group-hover:scale-[1.03]"
                        tagClassName="top-2 left-2"
                      />
                      <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-ink/85 to-transparent p-4 pt-10 font-medium text-white">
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
          className="max-w-5xl border-line-dark bg-ink p-3 text-white sm:p-4 [&>button]:text-white"
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") step(1);
            if (e.key === "ArrowLeft") step(-1);
          }}
        >
          {current && (
            <>
              <DialogTitle className="sr-only">{current.caption}</DialogTitle>
              <DialogDescription className="sr-only">{current.alt}</DialogDescription>
              <Photo
                src={current.image}
                alt={current.alt}
                sample={current.illustrative}
                ratio="3 / 2"
                className="rounded-md"
              />
              <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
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
                    className="grid size-12 place-items-center rounded-md border border-line-dark hover:border-teal"
                    aria-label="Previous photo"
                  >
                    <ChevronLeft aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => step(1)}
                    className="grid size-12 place-items-center rounded-md border border-line-dark hover:border-teal"
                    aria-label="Next photo"
                  >
                    <ChevronRight aria-hidden="true" />
                  </button>
                  {svc && (
                    <Link
                      to="/request-quote"
                      search={{ service: svc.id }}
                      className={btn({ variant: "teal", size: "sm", className: "min-h-12" })}
                    >
                      Quote for {svc.name} <Arrow />
                    </Link>
                  )}
                </div>
              </div>
            </>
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
            <div className="mt-10 grid gap-12 lg:grid-cols-2">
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
