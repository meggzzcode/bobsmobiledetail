import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { Star } from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { business, reviews, type Service } from "@/content";
import { btn } from "./btn";
import { Arrow } from "./Arrow";
import { ContactAction } from "./contact";
import { Photo } from "./Photo";
import { Reveal } from "./motion";
import { PriceLine } from "./service-catalogue";

export function FinalCTA({
  title = "Your car deserves a fresh start.",
  body = "Tell Bob a little about your vehicle and he will follow up to discuss pricing and availability.",
  cta = "Get a quote",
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
          {business.rating.show && business.rating.value && (
            <p className="mt-5 text-sm text-white/90">
              {business.rating.value} / 5 on {business.rating.source}, {business.rating.count}{" "}
              reviews. {business.rating.note}
            </p>
          )}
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

export function ServicePanel({ s }: { s: Service }) {
  // Catalogue entry, no card box: photo, focus, name, plain outcome, best fit, price, and one quote action
  // that carries the chosen service into the quote form. On phones the entry is a compact photo-left row.
  const inclusions = s.inclusions.filter((i) => i.trim()).slice(0, 3);
  return (
    <article className="group/tile grid min-w-0 grid-cols-[5.5rem_minmax(0,1fr)] gap-x-4 md:flex md:flex-col">
      <Link
        to="/services"
        hash={s.id}
        className="photo-lift paint-sweep block overflow-hidden rounded-sm max-md:self-start"
        tabIndex={-1}
        aria-hidden="true"
      >
        <Photo
          src={s.image}
          alt=""
          ratio=""
          sizes="(min-width: 768px) 33vw, 88px"
          className="aspect-square md:aspect-[4/5]"
        />
      </Link>
      <div className="flex min-w-0 grow flex-col md:pt-5">
        <p className="eyebrow text-teal-deep">{s.focus}</p>
        <h3 className="h-sub mt-1 text-ink md:mt-2">{s.name}</h3>
        <p className="mt-1.5 text-base leading-snug text-ink md:mt-2">{s.tagline}</p>
        <p className="mt-1.5 text-sm text-muted-ink">
          <span className="font-semibold text-ink">Best for:</span> {s.bestFor}
        </p>
        {inclusions.length > 0 && (
          <p className="mt-1.5 text-sm text-muted-ink">
            <span className="font-semibold text-ink">Includes:</span> {inclusions.join(", ")}
          </p>
        )}
        <PriceLine s={s} className="mt-2 text-sm font-semibold text-ink md:mt-3" />
        <div className="mt-auto flex flex-col items-start pt-1 md:pt-3">
          {s.unavailable ? (
            <p className="inline-flex min-h-11 items-center text-sm font-semibold text-muted-ink">
              Temporarily not available
            </p>
          ) : (
            <Link
              to="/request-quote"
              search={{ service: s.id }}
              className="group inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-teal-deep underline decoration-teal-deep/40 decoration-1 underline-offset-4 hover:decoration-teal-deep"
            >
              Get a quote for {s.name} <Arrow />
            </Link>
          )}
          <Link
            to="/services"
            hash={s.id}
            className="inline-flex min-h-11 items-center text-sm font-medium text-muted-ink underline decoration-line-light decoration-1 underline-offset-4 hover:text-ink hover:decoration-teal-deep"
          >
            Details<span className="sr-only"> for {s.name}</span>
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
              <p className="mt-1 text-sm text-muted-ink">{r.note}</p>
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
          <figure className="rounded-sm border-l-4 border-teal-deep bg-warm py-5 pr-5 pl-5 sm:py-7 sm:pr-8 sm:pl-7">
            <blockquote className="font-display text-[clamp(1.6rem,1.1rem+2vw,2.6rem)] leading-[1.1] font-bold text-ink">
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
