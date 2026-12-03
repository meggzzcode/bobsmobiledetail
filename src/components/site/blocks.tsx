import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { Star } from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  business,
  priceLabel,
  priceNote,
  provisionalPriceLabels,
  QUOTE_PRICE_LABEL,
  reviews,
  type Comparison,
  type Service,
} from "@/content";
import { ILLUSTRATIVE_LABEL, PRIVATE_PREVIEW, SAMPLE_LABEL } from "@/config/demo";
import { btn } from "./btn";
import { Arrow } from "./Arrow";
import { ContactAction } from "./contact";
import { Photo, imageSrcSet } from "./Photo";
import { SectionHead } from "./Section";

export function FinalCTA({
  title = "Ready for a cleaner ride?",
  body = "Tell us a little about your vehicle and take the first step toward your next detail.",
  cta = "Get my quote",
  search,
}: {
  title?: string;
  body?: string;
  cta?: string;
  search?: Record<string, string>;
}) {
  return (
    <section className="relative overflow-hidden bg-ink section-y text-white">
      <div className="wrap relative text-center">
        <h2 className="h-section mx-auto max-w-3xl">{title}</h2>
        <p className="mx-auto mt-4 max-w-xl text-lg text-mist">{body}</p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            to="/request-quote"
            search={search ?? {}}
            className={btn({ variant: "teal", size: "lg", className: "w-full sm:w-auto" })}
          >
            {cta} <Arrow />
          </Link>
          <ContactAction
            kind="text"
            className={btn({
              variant: "outlineDark",
              size: "lg",
              className: "hidden w-full sm:inline-flex sm:w-auto",
            })}
          >
            Contact Bob
          </ContactAction>
        </div>
        <p className="mx-auto mt-4 w-fit max-w-full text-sm text-mist sm:mt-5">
          Prefer to talk? Call or text {business.phoneDisplay}.
        </p>
      </div>
    </section>
  );
}

export function FAQList({
  items,
  tone = "light",
}: {
  items: { q: string; a: string }[];
  tone?: "light" | "dark";
}) {
  return (
    <Accordion
      type="single"
      collapsible
      className={`border-t ${tone === "dark" ? "border-line-dark" : "border-line-light"}`}
    >
      {items.map((f, i) => (
        <AccordionItem
          key={f.q}
          value={`f${i}`}
          className={tone === "dark" ? "border-line-dark" : "border-line-light"}
        >
          <AccordionTrigger
            className={`py-4 text-left font-display text-lg leading-tight font-semibold hover:no-underline sm:py-5 sm:text-2xl ${tone === "dark" ? "text-white" : "text-ink"}`}
          >
            {f.q}
          </AccordionTrigger>
          <AccordionContent
            className={`pb-5 text-base ${tone === "dark" ? "text-mist" : "text-slate/80"}`}
          >
            {f.a}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

export function RatingBadge({ tone = "dark" }: { tone?: "dark" | "light" }) {
  const r = business.rating;
  if (!r.show || !r.value) return null;
  return (
    <div className="flex items-center gap-3">
      <div className="flex" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <Star key={i} className="size-4 fill-teal text-teal" />
        ))}
      </div>
      <p className={`text-sm ${tone === "dark" ? "text-white" : "text-ink"}`}>
        <strong className="font-semibold">{r.value} / 5</strong> {r.source} rating · {r.count}{" "}
        historical reviews
      </p>
    </div>
  );
}

export function ServicePanel({
  s,
  index,
  layout = "tile",
}: {
  s: Service;
  index: number;
  layout?: "tile" | "row";
}) {
  if (layout === "row") return <ServiceRow s={s} index={index} />;
  return (
    <article className="group/tile grid min-w-0 grid-cols-[6.5rem_minmax(0,1fr)] gap-x-4 sm:flex sm:flex-col">
      <Link
        to="/services"
        hash={s.id}
        className="block overflow-hidden rounded-md max-sm:self-start sm:rounded-lg"
        tabIndex={-1}
        aria-hidden="true"
      >
        <Photo
          src={s.image}
          alt=""
          ratio=""
          sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 104px"
          className="aspect-square transition-transform duration-500 group-hover/tile:scale-[1.02] sm:aspect-[4/3] lg:aspect-[4/5]"
        />
      </Link>
      <div className="flex min-w-0 grow flex-col sm:pt-5">
        <p className="eyebrow text-[0.68rem] text-teal-deep sm:text-xs">
          {String(index + 1).padStart(2, "0")} · {s.focus}
        </p>
        <h3 className="mt-1 text-[1.65rem] max-sm:leading-none font-bold text-ink sm:mt-2 sm:text-[2rem]">
          {s.name}
        </h3>
        <p className="mt-1.5 line-clamp-2 text-sm text-slate/80 sm:mt-2 sm:line-clamp-none sm:text-base">
          {s.tagline}
        </p>
        <p className="mt-2 text-sm font-semibold text-ink sm:mt-3">
          {priceLabel(s)}
          {provisionalPriceLabels() && priceLabel(s) !== QUOTE_PRICE_LABEL && (
            <span className="font-normal text-slate/70"> · estimate</span>
          )}
        </p>
        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 pt-3 sm:gap-x-5 sm:gap-y-2 sm:pt-5">
          <Link
            to="/request-quote"
            search={{ service: s.id }}
            className={btn({ variant: "ink", size: "sm" })}
          >
            Get a quote <Arrow />
          </Link>
          <Link
            to="/services"
            hash={s.id}
            className="inline-flex min-h-10 items-center text-sm font-semibold text-ink underline decoration-teal-deep decoration-2 underline-offset-4 hover:decoration-ink"
          >
            <span className="sm:hidden">Details</span>
            <span className="hidden sm:inline">Explore service</span>
          </Link>
        </div>
      </div>
    </article>
  );
}

function ServiceRow({ s, index }: { s: Service; index: number }) {
  // Phones: a compact image-led card (photo, name, one line, price, quote) with the full details
  // behind a toggle. From md up this is the original large row. One DOM, so no duplicate images or ids.
  const [open, setOpen] = useState(false);
  const flip = index % 2 === 1;
  const detailId = useId();
  return (
    <article
      id={s.id}
      className="grid scroll-mt-20 grid-cols-[6.5rem_minmax(0,1fr)] items-start gap-x-4 gap-y-3 md:scroll-mt-28 md:grid-cols-1 md:items-center md:gap-8 lg:grid-cols-2 lg:gap-14"
    >
      <div className={flip ? "lg:order-2" : ""}>
        <Photo
          src={s.image}
          alt={s.imageAlt}
          ratio=""
          sizes="(min-width: 1024px) 50vw, (min-width: 768px) 100vw, 104px"
          className="aspect-square rounded-md md:aspect-[4/3] md:rounded-lg"
        />
      </div>
      <div className="min-w-0 max-md:contents">
        <div className="max-md:col-start-2 max-md:row-start-1 max-md:self-center">
          <p className="eyebrow text-[0.68rem] text-teal-deep md:text-xs">
            {String(index + 1).padStart(2, "0")} · {s.focus}
          </p>
          <h2 className="mt-1 h-section text-ink max-md:text-[1.7rem] max-md:leading-none md:mt-3">
            {s.name}
          </h2>
          <p className="mt-1.5 text-sm font-medium text-ink md:mt-3 md:text-xl">{s.tagline}</p>
        </div>
        <div className="flex items-center justify-between gap-3 max-md:col-span-2 md:hidden">
          <p className="text-sm font-semibold text-ink">
            {priceLabel(s)}
            {provisionalPriceLabels() && priceLabel(s) !== QUOTE_PRICE_LABEL && (
              <span className="font-normal text-slate/70"> · estimate</span>
            )}
          </p>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls={detailId}
            className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-ink underline decoration-teal-deep decoration-2 underline-offset-4"
          >
            {open ? "Hide details" : "Details"}
          </button>
        </div>
        <div id={detailId} className={`max-md:col-span-2 ${open ? "" : "max-md:hidden"}`}>
          <p className="mt-1 text-slate/80 md:mt-4">{s.description}</p>
          <dl className="mt-4 grid gap-4 border-y border-line-light py-4 sm:grid-cols-2 md:mt-6 md:py-5">
            <div>
              <dt className="eyebrow text-slate/75">Best for</dt>
              <dd className="mt-1 text-ink">{s.bestFor}</dd>
            </div>
            <div className="max-md:hidden">
              <dt className="eyebrow text-slate/75">Pricing</dt>
              <dd className="mt-1 font-semibold text-ink">{priceLabel(s)}</dd>
              {s.priceMode !== "quote" && priceNote && (
                <dd className="mt-1 text-sm text-slate/70">{priceNote}</dd>
              )}
            </div>
            {s.priceMode !== "quote" && priceNote && (
              <div className="md:hidden">
                <dt className="eyebrow text-slate/75">Pricing note</dt>
                <dd className="mt-1 text-sm text-slate/70">{priceNote}</dd>
              </div>
            )}
          </dl>
          {s.inclusions.length > 0 && (
            <ul className="mt-4 grid gap-2 sm:grid-cols-2 md:mt-5">
              {s.inclusions.map((inc) => (
                <li key={inc} className="flex gap-2 text-slate">
                  <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-teal-deep" />
                  {inc}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="max-md:col-span-2">
          <Link
            to="/request-quote"
            search={{ service: s.id }}
            className={btn({
              variant: "ink",
              className: "h-auto w-full max-w-full py-3 whitespace-normal md:mt-7 md:w-auto",
            })}
          >
            <span className="md:hidden">Get a quote</span>
            <span className="hidden md:inline">Get a quote for {s.name}</span> <Arrow />
          </Link>
        </div>
      </div>
    </article>
  );
}

export function Reviews({ tone = "dark" }: { tone?: "dark" | "light" }) {
  const r = business.rating;
  const dark = tone === "dark";
  return (
    <section
      className={`${dark ? "bg-surface text-white" : "bg-paper"} section-y`}
      aria-labelledby="reviews-h"
    >
      <div className="wrap grid gap-8 sm:gap-12 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <SectionHead
            id="reviews-h"
            eyebrow="Customer feedback"
            title={reviews.heading}
            tone={tone}
          />
          {r.show && r.value && (
            <div className={`mt-5 border-l-2 border-teal pl-4 sm:mt-8 sm:pl-5`}>
              <p className="font-display text-5xl font-extrabold text-teal sm:text-6xl">
                {r.value}
                <span className="text-3xl text-mist"> / 5</span>
              </p>
              <p className={dark ? "text-white" : "text-ink"}>
                {r.source} rating from {r.count} reviews
              </p>
              <p className={`mt-2 text-sm ${dark ? "text-mist" : "text-slate/70"}`}>
                Observed {r.observed}. {r.note}
              </p>
              <a
                href={reviews.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-block text-sm font-semibold text-teal underline underline-offset-4"
              >
                View on Google (opens in a new tab)
              </a>
            </div>
          )}
        </div>
        <ul
          tabIndex={0}
          aria-label="Customer feedback. Scroll sideways to read more."
          className="bleed flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-px sm:overflow-hidden sm:rounded-lg sm:bg-line-dark sm:px-0 sm:pb-0 lg:grid-cols-1"
        >
          {reviews.items.map((q) => (
            <li
              key={q.quote}
              className={`${dark ? "bg-surface" : "bg-white"} w-[82%] shrink-0 snap-center rounded-lg border border-line-dark p-5 sm:w-auto sm:rounded-none sm:border-0 sm:p-7`}
            >
              <p className="eyebrow text-pink">{q.theme}</p>
              <blockquote
                className={`mt-3 font-display text-2xl font-semibold leading-tight sm:text-[1.7rem] ${dark ? "text-white" : "text-ink"}`}
              >
                “{q.quote}”
              </blockquote>
              <p className={`mt-3 text-sm ${dark ? "text-mist" : "text-slate/70"}`}>
                — {q.attribution}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const BA_SIZES = "(min-width: 1024px) 50vw, 100vw";

export function BeforeAfter({ c }: { c: Comparison }) {
  const [pos, setPos] = useState(50);
  const [sideBySide, setSideBySide] = useState(false);
  const id = useId();
  return (
    <figure className="min-w-0">
      <div className="mb-3 flex items-center justify-between gap-3">
        <figcaption className="min-w-0 font-display text-2xl font-bold text-ink">
          {c.title}
        </figcaption>
        <button
          type="button"
          onClick={() => setSideBySide((v) => !v)}
          className="shrink-0 rounded-md border border-ink/20 px-3 py-2 text-sm font-medium text-ink hover:border-ink"
          aria-pressed={sideBySide}
        >
          {sideBySide ? "Slider view" : "Side by side"}
        </button>
      </div>
      {sideBySide ? (
        <div className="grid grid-cols-2 gap-2">
          {[
            ["Before", c.before, c.beforeAlt],
            ["After", c.after, c.afterAlt],
          ].map(([l, src, alt]) => (
            <div key={l} className="relative overflow-hidden rounded-lg">
              <Photo src={src ?? ""} alt={alt ?? ""} ratio="3 / 2" sample={false} />
              <span className="absolute left-2 top-2 rounded-sm bg-ink px-2 py-1 text-xs font-semibold text-white">
                {l}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div
          className="relative select-none overflow-hidden rounded-lg bg-surface has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-teal"
          style={{ aspectRatio: "3 / 2" }}
        >
          <img
            src={c.after}
            srcSet={imageSrcSet(c.after)}
            sizes={BA_SIZES}
            alt={c.afterAlt}
            loading="lazy"
            className="absolute inset-0 size-full object-cover"
          />
          <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
            <img
              src={c.before}
              srcSet={imageSrcSet(c.before)}
              sizes={BA_SIZES}
              alt={c.beforeAlt}
              loading="lazy"
              className="absolute inset-0 size-full object-cover"
            />
          </div>
          <div
            className="pointer-events-none absolute inset-y-0 w-0.5 bg-white"
            style={{ left: `${pos}%` }}
          >
            <span className="absolute top-1/2 left-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white bg-ink text-white shadow-lg">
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
            </span>
          </div>
          <span className="pointer-events-none absolute left-3 top-3 rounded-sm bg-ink px-2 py-1 text-xs font-semibold text-white">
            Before
          </span>
          <span className="pointer-events-none absolute right-3 top-3 rounded-sm bg-teal px-2 py-1 text-xs font-semibold text-ink">
            After
          </span>
          <label htmlFor={id} className="sr-only">
            {c.title}: comparison slider. Drag or use the arrow keys to reveal before and after.
          </label>
          <input
            id={id}
            type="range"
            min={0}
            max={100}
            value={pos}
            step={5}
            aria-valuetext={`${pos}% before, ${100 - pos}% after`}
            onChange={(e) => setPos(Number(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === "Home") setPos(0);
              if (e.key === "End") setPos(100);
            }}
            className="absolute inset-0 size-full cursor-ew-resize touch-pan-y opacity-0"
          />
        </div>
      )}
      {c.illustrative && (
        <p className="mt-2 text-xs text-slate/70">
          {PRIVATE_PREVIEW ? SAMPLE_LABEL : ILLUSTRATIVE_LABEL}. Illustrative pair — not Bob's
          completed work.
        </p>
      )}
    </figure>
  );
}
