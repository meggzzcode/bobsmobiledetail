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
  type Service,
} from "@/content";
import { btn } from "./btn";
import { Arrow } from "./Arrow";
import { ContactAction } from "./contact";
import { Photo } from "./Photo";
import { Reveal } from "./motion";

export function FinalCTA({
  title = "Your car deserves a fresh start.",
  body = "Tell us a little about your vehicle and Bob will follow up to discuss pricing and availability.",
  cta = "Request a quote",
  search,
}: {
  title?: string;
  body?: string;
  cta?: string;
  search?: Record<string, string>;
}) {
  // Deep-teal brand band: a clear break from the charcoal footer that follows.
  return (
    <section className="on-brand bg-teal-deep section-y text-white">
      <div className="wrap grid gap-6 lg:grid-cols-[1.1fr_1fr] lg:items-center lg:gap-16">
        <Reveal>
          <h2 className="h-section max-w-xl">{title}</h2>
        </Reveal>
        <Reveal delay={80}>
          <p className="text-lead max-w-lg text-white/90">{body}</p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link
              to="/request-quote"
              search={search ?? {}}
              className={btn({ variant: "light", size: "lg", className: "w-full sm:w-auto" })}
            >
              {cta} <Arrow />
            </Link>
            <p className="text-sm text-white/90 sm:ml-2">
              Prefer to talk?{" "}
              <ContactAction
                kind="call"
                className="inline-flex min-h-11 items-center font-semibold text-white underline decoration-white/60 underline-offset-4 hover:decoration-white"
              >
                {business.phoneDisplay}
              </ContactAction>
            </p>
          </div>
        </Reveal>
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
          <Star
            key={i}
            className={`size-4 ${tone === "dark" ? "fill-teal text-teal" : "fill-teal-deep text-teal-deep"}`}
          />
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
  // Catalogue entry: no card box. A tall photograph, a numeral, the name, one line, price and two
  // plain links. On phones the same entry becomes a compact photo-left row.
  return (
    <article className="group/tile grid min-w-0 grid-cols-[6.5rem_minmax(0,1fr)] gap-x-4 md:flex md:flex-col">
      <Link
        to="/services"
        hash={s.id}
        className="photo-lift block overflow-hidden rounded-sm max-md:self-start"
        tabIndex={-1}
        aria-hidden="true"
      >
        <Photo
          src={s.image}
          alt=""
          ratio=""
          sizes="(min-width: 768px) 33vw, 104px"
          className="aspect-square md:aspect-[4/5]"
        />
      </Link>
      <div className="flex min-w-0 grow flex-col md:pt-5">
        <p className="eyebrow text-[0.68rem] text-teal-deep md:text-xs">
          {String(index + 1).padStart(2, "0")} · {s.focus}
        </p>
        <h3 className="h-sub mt-1 text-ink md:mt-2">{s.name}</h3>
        <p className="mt-1.5 line-clamp-2 text-sm text-muted-ink md:mt-2 md:line-clamp-none md:text-base">
          {s.tagline}
        </p>
        <p className="mt-2 text-sm font-semibold text-ink md:mt-3">
          {priceLabel(s)}
          {provisionalPriceLabels() && priceLabel(s) !== QUOTE_PRICE_LABEL && (
            <span className="font-normal text-muted-ink"> · estimate</span>
          )}
        </p>
        <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-0 pt-2 md:pt-4">
          <Link
            to="/request-quote"
            search={{ service: s.id }}
            className="group inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-teal-deep underline decoration-teal-deep/40 decoration-1 underline-offset-4 hover:decoration-teal-deep"
          >
            Request a quote <Arrow />
          </Link>
          <Link
            to="/services"
            hash={s.id}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-muted-ink underline decoration-line-light decoration-1 underline-offset-4 hover:text-ink hover:decoration-ink"
          >
            <span className="md:hidden">Details</span>
            <span className="hidden md:inline">Explore service</span>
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

export function Reviews() {
  const r = business.rating;
  const [lead, ...rest] = reviews.items;
  if (!lead) return null;
  // Editorial pull-quote: one featured line, then at most two quieter ones. No carousel.
  return (
    <section className="bg-paper section-y" aria-labelledby="reviews-h">
      <div className="wrap grid gap-8 sm:gap-10 lg:grid-cols-[4fr_8fr] lg:gap-16">
        <Reveal>
          <p className="eyebrow mb-3 text-teal-deep">Customer feedback</p>
          <h2 id="reviews-h" className="h-section text-ink">
            {reviews.heading}
          </h2>
          {r.show && r.value && (
            <div className="mt-5 sm:mt-7">
              <p className="font-display text-[2.5rem] leading-none font-bold text-ink">
                {r.value}
                <span className="text-2xl text-muted-ink"> / 5</span>
              </p>
              <p className="mt-1 text-sm text-ink">
                {r.source} rating from {r.count} reviews
              </p>
              <p className="mt-1 text-sm text-muted-ink">
                Observed {r.observed}. {r.note}
              </p>
              <a
                href={reviews.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-teal-deep underline underline-offset-4"
              >
                View on Google (opens in a new tab)
              </a>
            </div>
          )}
        </Reveal>
        <Reveal delay={80}>
          <figure className="border-l-2 border-teal-deep pl-5 sm:pl-7">
            <blockquote className="font-display text-[clamp(1.6rem,1.1rem+2vw,2.6rem)] leading-[1.08] font-bold text-ink">
              “{lead.quote}”
            </blockquote>
            <figcaption className="mt-3 text-sm text-muted-ink">
              <span className="eyebrow mr-2 text-teal-deep">{lead.theme}</span> {lead.attribution}
            </figcaption>
          </figure>
          {rest.length > 0 && (
            <ul className="mt-8 grid gap-6 border-t border-line-light pt-6 sm:grid-cols-2 sm:gap-10 sm:pt-8">
              {rest.slice(0, 2).map((q) => (
                <li key={q.quote}>
                  <blockquote className="font-display text-[1.3rem] leading-[1.15] font-bold text-ink sm:text-[1.5rem]">
                    “{q.quote}”
                  </blockquote>
                  <p className="mt-2 text-sm text-muted-ink">
                    <span className="eyebrow mr-2 text-teal-deep">{q.theme}</span> {q.attribution}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Reveal>
      </div>
    </section>
  );
}

export { BeforeAfter } from "./BeforeAfter";
