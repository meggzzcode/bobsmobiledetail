import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { priceNote, type Service } from "@/content";
import { VEHICLES } from "@/features/quote/options";
import { getPublicPricing } from "@/features/quote/pricing-client";
import {
  PRICE_CATEGORIES,
  advertisedExtras,
  extraPriceFor,
  formatCents,
  priceFor,
  type PricingConfig,
  type PricingExtra,
} from "@/shared/pricing";
import { Arrow } from "./Arrow";
import { Photo } from "./Photo";
import { PriceLine, quoteSearch } from "./service-catalogue";

const vehicleName = (id: string) => VEHICLES.find((v) => v.id === id)?.label ?? id;

/** The four vehicle sizes and their prices. Renders nothing unless prices are published for this service. */
function SizePrices({ id }: { id: string }) {
  const { config } = getPublicPricing();
  const svc = config.services.find((s) => s.id === id);
  if (!config.showPrices || !svc || svc.hidePrice) return null;
  const rows = PRICE_CATEGORIES.map((c) => ({ c, p: priceFor(svc, c, { showPrices: true }) }));
  if (!rows.some((r) => r.p.state === "priced")) return null;
  return (
    <dl
      className="mt-3 grid max-w-xl grid-cols-2 gap-px overflow-hidden rounded-md border border-line-light bg-line-light lg:grid-cols-4"
      aria-label="Price by vehicle size"
    >
      {rows.map(({ c, p }) => (
        <div key={c} className="flex flex-col justify-between gap-1 bg-white px-3 py-2">
          <dt className="text-sm leading-snug text-muted-ink">{vehicleName(c)}</dt>
          <dd className="font-display text-2xl leading-none font-bold text-ink">
            {p.state === "priced" ? (
              formatCents(p.cents)
            ) : (
              <span className="text-base">Bob quotes</span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Bullets({ items, className = "" }: { items: string[]; className?: string }) {
  return (
    <ul className={`grid gap-1.5 sm:grid-cols-2 ${className}`}>
      {items.map((inc) => (
        <li key={inc} className="flex gap-2 text-slate">
          <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-teal-deep" aria-hidden="true" />
          {inc}
        </li>
      ))}
    </ul>
  );
}

/**
 * One entry of the price menu: photo, focus, name, outcome, the first three inclusions, price (by vehicle size
 * where prices are published) and the quote action preselected to this service. The longer description and the
 * rest of the inclusions sit behind "Details". The photo is capped near its own pixel width so it stays sharp.
 */
export function ServiceMenuEntry({ s }: { s: Service }) {
  const [open, setOpen] = useState(false);
  const detailId = useId();
  const all = s.inclusions.filter((i) => i.trim());
  const shown = all.slice(0, 3);
  const rest = all.slice(3);
  const note = s.priceMode !== "quote" ? priceNote : "";
  return (
    <article
      id={s.id}
      className="grid scroll-mt-20 grid-cols-[8.5rem_minmax(0,1fr)] gap-x-4 gap-y-3 py-7 sm:grid-cols-[15rem_minmax(0,1fr)] sm:gap-x-8 sm:py-10 md:scroll-mt-28 lg:grid-cols-[18.75rem_minmax(0,1fr)] lg:gap-x-14"
    >
      <Photo
        src={s.image}
        alt={s.imageAlt}
        ratio=""
        sizes="(min-width: 1024px) 300px, (min-width: 640px) 240px, 136px"
        className="paint-sweep photo-lift aspect-[4/5] w-full self-start rounded-md sm:row-span-2"
      />
      <div className="min-w-0 self-center sm:self-start">
        <p className="eyebrow text-teal-deep">{s.focus}</p>
        <h2 className="h-sub mt-1 text-ink sm:text-[2.25rem]">{s.name}</h2>
        <p className="mt-1.5 text-base leading-snug text-ink sm:text-lg">{s.tagline}</p>
      </div>
      <div className="col-span-2 min-w-0 sm:col-span-1 sm:col-start-2">
        <p className="text-base text-muted-ink">
          <span className="font-semibold text-ink">Best for:</span> {s.bestFor}
        </p>
        {shown.length > 0 && <Bullets items={shown} className="mt-3" />}
        <PriceLine s={s} className="mt-3 font-display text-2xl font-bold text-ink" />
        <SizePrices id={s.id} />
        <div className="mt-3 flex flex-wrap items-center gap-x-6">
          {s.unavailable ? (
            <p className="inline-flex min-h-12 items-center font-semibold text-muted-ink">
              Temporarily not available
            </p>
          ) : (
            <Link
              to="/request-quote"
              search={quoteSearch(s)}
              className="group inline-flex min-h-12 items-center gap-2 border-b-2 border-teal-deep font-semibold text-teal-deep hover:text-ink"
            >
              Get a quote for {s.name} <Arrow />
            </Link>
          )}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls={detailId}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink underline decoration-line-light decoration-2 underline-offset-4 hover:decoration-teal-deep"
          >
            {open ? "Hide details" : "Details"}
            <ChevronDown
              className={`size-4 transition-transform duration-(--motion-fast) motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
        </div>
        <div id={detailId} hidden={!open} className="max-w-xl pb-1">
          <p className="mt-2 text-slate">{s.description}</p>
          {rest.length > 0 && <Bullets items={rest} className="mt-3" />}
          {note && <p className="mt-3 text-sm text-muted-ink">{note}</p>}
        </div>
      </div>
    </article>
  );
}

/** "+$80", "+$40 to $60", or "" when prices are not published. */
function addOnPrice(config: PricingConfig, e: PricingExtra): string {
  if (!config.showPrices) return "";
  const cents = PRICE_CATEGORIES.map((c) => extraPriceFor(e, c)).filter(
    (n): n is number => n !== null,
  );
  if (cents.length === 0) return "";
  const lo = Math.min(...cents);
  const hi = Math.max(...cents);
  return lo === hi ? `+${formatCents(lo)}` : `+${formatCents(lo)} to ${formatCents(hi)}`;
}

/** The add-ons Bob currently offers, from the same pricing settings the quote form uses. */
export function AddOns() {
  const { config } = getPublicPricing();
  const extras = advertisedExtras(config);
  if (extras.length === 0) return null;
  return (
    <section
      id="add-ons"
      className="scroll-mt-20 bg-paper pb-10 sm:pb-14"
      aria-labelledby="addon-h"
    >
      <div className="wrap">
        <h2 id="addon-h" className="h-section text-ink">
          Add-ons
        </h2>
        <p className="mt-2 max-w-xl text-muted-ink">
          Extras you can pick while asking for a quote, where they suit the service.
        </p>
        <ul className="mt-5 grid gap-x-10 border-t border-line-light md:grid-cols-2">
          {extras.map((e) => {
            const price = addOnPrice(config, e);
            return (
              <li
                key={e.id}
                className="flex items-baseline justify-between gap-4 border-b border-line-light py-3.5"
              >
                <span className="min-w-0">
                  <span className="block font-semibold text-ink">{e.name}</span>
                  {e.description && (
                    <span className="block text-sm text-muted-ink">{e.description}</span>
                  )}
                </span>
                {price && (
                  <span className="shrink-0 font-display text-xl font-bold text-ink">{price}</span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
