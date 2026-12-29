import { serviceImage } from "./service-image";
import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { Check, Star } from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { business, reviews, type Service } from "@/content";
import { EXAMPLE_INCLUSIONS } from "@/content/example-inclusions";
import { APP_ENV } from "@/config/demo";
import { btn } from "./btn";
import { Arrow } from "./Arrow";
import { ContactAction } from "./contact";
import { Photo } from "./Photo";
import { Reveal } from "./motion";
import { PriceLine } from "./service-catalogue";

export function FinalCTA({
  title = "Your car deserves a fresh start.",
  body = "Tell Bob a little about your vehicle and he will follow up to discuss pricing and availability.",
  cta = "Book your detail",
  search,
}: {
  title?: string;
  body?: string;
  cta?: string;
  search?: Record<string, string>;
}) {
  // Deep-teal brand panel: a clear break before the charcoal footer that follows.
  return (
    <section className="bg-paper px-2 pb-2 sm:px-4 sm:pb-4">
      <div className="on-brand section-y rounded-[2rem] bg-teal-deep bg-[radial-gradient(80%_120%_at_100%_0%,rgb(22_203_205_/_0.35),transparent_60%)] text-white">
        <div className="wrap grid gap-6 lg:grid-cols-[1.1fr_1fr] lg:items-center lg:gap-16">
          <Reveal>
            <h2 className="h-display max-w-2xl text-[clamp(2.5rem,1.4rem+4vw,5rem)]">{title}</h2>
          </Reveal>
          <Reveal delay={80}>
            <p className="text-lead max-w-lg text-white/90">{body}</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                to="/request-quote/"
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
          {/* Kept in the page while closed, so the answers are in the prerendered HTML. */}
          <AccordionContent
            forceMount
            className={`[[data-state=closed]>&]:hidden pb-5 text-base ${tone === "dark" ? "text-mist" : "text-slate/80"}`}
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

/** What the service includes, exactly as listed in the content. Nothing shows when nothing is listed. */
export function Included({ s, limit }: { s: Service; limit?: number }) {
  const listed = s.inclusions.filter((i) => i.trim());
  const example = !listed.length && APP_ENV !== "production";
  const all = example ? (EXAMPLE_INCLUSIONS[s.id] ?? []) : listed;
  if (!all.length) return null;
  const shown = all.slice(0, limit ?? all.length);
  return (
    <div className="mt-3">
      {example && <p className="mb-1 text-[0.7rem] text-muted-ink">Example</p>}
      <ul aria-label={`${s.name} includes`} className="grid gap-1.5 text-sm">
        {shown.map((inc) => (
          <li key={inc} className="flex gap-2 text-slate">
            <Check className="mt-0.5 size-4 shrink-0 text-teal-deep" aria-hidden="true" />
            {inc}
          </li>
        ))}
      </ul>
      {all.length > shown.length && (
        <Link
          to="/services/"
          hash={s.id}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-deep underline underline-offset-4"
        >
          See all {all.length} included
        </Link>
      )}
    </div>
  );
}

export function ServicePanel({ s }: { s: Service }) {
  // One card: the photograph carries the name, then one line, price and one quote button for this service.
  return (
    <article className="group/tile card-lift flex h-full min-w-0 flex-col overflow-hidden rounded-3xl bg-white shadow-soft">
      <div className="relative">
        <Link
          to="/services/"
          hash={s.id}
          className="photo-lift block overflow-hidden"
          tabIndex={-1}
          aria-hidden="true"
        >
          <Photo
            src={serviceImage(s).image}
            alt=""
            tagClassName="top-3 left-3"
            ratio=""
            sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
            className="aspect-[4/3] lg:aspect-[4/5]"
          />
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-ink-2/90 via-ink-2/15 to-transparent"
          />
        </Link>
        <h3 className="on-dark absolute inset-x-5 bottom-4 z-10 font-display text-3xl leading-[0.95] font-extrabold text-white uppercase">
          <Link to="/services/" hash={s.id} className="rounded-sm hover:text-teal">
            {s.name}
          </Link>
        </h3>
      </div>
      <div className="flex min-w-0 grow flex-col p-5">
        <p className="text-base leading-snug text-muted-ink">{s.tagline}</p>
        <Included s={s} limit={3} />
        <div className="mt-auto pt-5">
          <PriceLine s={s} className="font-display text-2xl font-bold text-ink" />
          {s.unavailable ? (
            <p className="mt-3 flex min-h-12 items-center font-semibold text-muted-ink">
              Temporarily not available
            </p>
          ) : (
            <Link
              to="/request-quote/"
              search={{ service: s.id }}
              className={btn({
                variant: "primary",
                className: "mt-3 w-full px-3 py-2 text-center whitespace-normal",
              })}
            >
              Book {s.name}
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

export function Reviews() {
  const r = business.rating;
  const items = reviews.items.slice(0, 3);
  if (!items.length) return null;
  // Rating beside the heading, then up to three equal quote cards. No carousel.
  return (
    <section className="bg-paper section-y" aria-labelledby="reviews-h">
      <div className="wrap">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="eyebrow mb-3 text-teal-deep">Customer feedback</p>
            <h2 id="reviews-h" className="h-section text-ink">
              {reviews.heading}
            </h2>
          </div>
          {r.show && r.value && (
            <div className="text-sm text-ink">
              <p>
                <strong className="font-display text-3xl font-bold">{r.value} / 5</strong>{" "}
                {r.source} rating from {r.count} reviews
              </p>
              {r.note && <p className="mt-1 text-muted-ink">{r.note}</p>}
              <a
                href={reviews.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
              >
                View on Google (opens in a new tab)
              </a>
            </div>
          )}
        </div>
        <ul className="mt-6 grid gap-4 sm:mt-8 md:grid-cols-3 lg:gap-6">
          {items.map((q) => (
            <li key={q.quote}>
              <figure className="flex h-full flex-col justify-between gap-5 rounded-3xl bg-white p-6 shadow-soft sm:p-8">
                <div className="flex gap-0.5" aria-hidden="true">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <Star key={i} className="size-4 fill-teal-deep text-teal-deep" />
                  ))}
                </div>
                <blockquote className="font-display text-[1.75rem] leading-[1.08] font-bold text-ink">
                  “{q.quote}”
                </blockquote>
                <figcaption className="text-sm text-muted-ink">
                  <span className="eyebrow mr-2 text-teal-deep">{q.theme}</span> {q.attribution}
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export { BeforeAfter } from "./BeforeAfter";
