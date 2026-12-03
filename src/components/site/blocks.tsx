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
import { Photo } from "./Photo";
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
            className={btn({ variant: "outlineDark", size: "lg", className: "w-full sm:w-auto" })}
          >
            Contact Bob
          </ContactAction>
        </div>
        <p className="mx-auto mt-5 w-fit max-w-full text-sm text-mist">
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
            className={`py-5 text-left font-display text-xl font-semibold hover:no-underline sm:text-2xl ${tone === "dark" ? "text-white" : "text-ink"}`}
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
  if (layout === "row") {
    const flip = index % 2 === 1;
    return (
      <article id={s.id} className="grid scroll-mt-28 items-center gap-8 lg:grid-cols-2 lg:gap-14">
        <div className={flip ? "lg:order-2" : ""}>
          <Photo src={s.image} alt={s.imageAlt} ratio="4 / 3" className="rounded-lg" />
        </div>
        <div className="min-w-0">
          <p className="eyebrow text-teal-deep">
            {String(index + 1).padStart(2, "0")} · {s.focus}
          </p>
          <h2 className="mt-3 h-section text-ink">{s.name}</h2>
          <p className="mt-3 text-xl font-medium text-ink">{s.tagline}</p>
          <p className="mt-4 text-slate/80">{s.description}</p>
          <dl className="mt-6 grid gap-4 border-y border-line-light py-5 sm:grid-cols-2">
            <div>
              <dt className="eyebrow text-slate/75">Best for</dt>
              <dd className="mt-1 text-ink">{s.bestFor}</dd>
            </div>
            <div>
              <dt className="eyebrow text-slate/75">Pricing</dt>
              <dd className="mt-1 font-semibold text-ink">{priceLabel(s)}</dd>
              {priceNote && priceLabel(s) !== QUOTE_PRICE_LABEL && (
                <dd className="mt-1 text-sm text-slate/70">{priceNote}</dd>
              )}
            </div>
          </dl>
          {s.inclusions.length > 0 && (
            <ul className="mt-5 grid gap-2 sm:grid-cols-2">
              {s.inclusions.map((inc) => (
                <li key={inc} className="flex gap-2 text-slate">
                  <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-teal-deep" />
                  {inc}
                </li>
              ))}
            </ul>
          )}
          <Link
            to="/request-quote"
            search={{ service: s.id }}
            className={btn({
              variant: "ink",
              className: "mt-7 h-auto max-w-full py-3 whitespace-normal",
            })}
          >
            Get a quote for {s.name} <Arrow />
          </Link>
        </div>
      </article>
    );
  }
  return (
    <article className="group/tile flex min-w-0 flex-col">
      <Link
        to="/services"
        hash={s.id}
        className="block overflow-hidden rounded-lg"
        tabIndex={-1}
        aria-hidden="true"
      >
        <Photo
          src={s.image}
          alt=""
          ratio="4 / 3"
          className="transition-transform duration-500 group-hover/tile:scale-[1.02] lg:aspect-[4/5]!"
        />
      </Link>
      <div className="flex grow flex-col pt-5">
        <p className="eyebrow text-teal-deep">
          {String(index + 1).padStart(2, "0")} · {s.focus}
        </p>
        <h3 className="mt-2 text-[2rem] font-bold text-ink">{s.name}</h3>
        <p className="mt-2 text-slate/80">{s.tagline}</p>
        <p className="mt-3 text-sm font-semibold text-ink">
          {priceLabel(s)}
          {provisionalPriceLabels() && priceLabel(s) !== QUOTE_PRICE_LABEL && (
            <span className="font-normal text-slate/70"> · estimate</span>
          )}
        </p>
        <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-2 pt-5">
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
            Explore service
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
      <div className="wrap grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <SectionHead
            id="reviews-h"
            eyebrow="Customer feedback"
            title={reviews.heading}
            tone={tone}
          />
          {r.show && r.value && (
            <div className={`mt-8 border-l-2 border-teal pl-5`}>
              <p className="font-display text-6xl font-extrabold text-teal">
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
        <ul className="grid gap-px overflow-hidden rounded-lg bg-line-dark sm:grid-cols-3 lg:grid-cols-1">
          {reviews.items.map((q) => (
            <li key={q.quote} className={`${dark ? "bg-surface" : "bg-white"} p-6 sm:p-7`}>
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
            alt={c.afterAlt}
            loading="lazy"
            className="absolute inset-0 size-full object-cover"
          />
          <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
            <img
              src={c.before}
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
