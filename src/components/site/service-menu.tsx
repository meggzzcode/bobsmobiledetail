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
import { btn } from "./btn";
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
      className="mt-3 divide-y divide-line-light border-y border-line-light"
      aria-label="Price by vehicle size"
    >
      {rows.map(({ c, p }) => (
        <div key={c} className="flex items-baseline justify-between gap-3 py-1.5">
          <dt className="text-sm text-muted-ink">{vehicleName(c)}</dt>
          <dd className="shrink-0 font-semibold text-ink">
            {p.state === "priced" ? formatCents(p.cents) : "Bob quotes"}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Bullets({ items, className = "" }: { items: string[]; className?: string }) {
  return (
    <ul className={`grid gap-1.5 ${className}`}>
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
 * One card of the price menu: equal photo crop, name, one line, price by vehicle size (where published) and one
 * quote button preselected to this service. Who it suits, the description and inclusions sit behind "Details".
 */
export function ServiceMenuEntry({ s }: { s: Service }) {
  const [open, setOpen] = useState(false);
  const detailId = useId();
  const all = s.inclusions.filter((i) => i.trim());
  const note = s.priceMode !== "quote" ? priceNote : "";
  return (
    <article
      id={s.id}
      className="flex min-w-0 scroll-mt-20 flex-col overflow-hidden rounded-xl border border-line-light bg-white shadow-soft md:scroll-mt-28"
    >
      <Photo
        src={s.image}
        alt={s.imageAlt}
        ratio=""
        sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
        className="aspect-[3/2] w-full sm:aspect-[4/3]"
      />
      <div className="flex min-w-0 flex-col p-5">
        <h2 className="h-sub text-ink">{s.name}</h2>
        <p className="mt-2 min-h-[2.75em] text-base leading-snug text-muted-ink">{s.tagline}</p>
        <PriceLine s={s} className="mt-3 font-display text-2xl font-bold text-ink" />
        <SizePrices id={s.id} />
        {s.unavailable ? (
          <p className="mt-4 flex min-h-12 items-center font-semibold text-muted-ink">
            Temporarily not available
          </p>
        ) : (
          <Link
            to="/request-quote"
            search={quoteSearch(s)}
            className={btn({
              variant: "primary",
              className: "mt-4 w-full px-3 py-2 text-center whitespace-normal",
            })}
          >
            Get a quote for {s.name}
          </Link>
        )}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={detailId}
          className="mt-1 inline-flex min-h-11 items-center gap-1.5 self-center text-sm font-semibold text-ink"
        >
          {open ? "Hide details" : "Details"}
          <ChevronDown
            className={`size-4 transition-transform duration-(--motion-fast) motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
        <div id={detailId} hidden={!open} className="border-t border-line-light pt-3 text-sm">
          <p className="text-slate">{s.description}</p>
          <p className="mt-2 text-muted-ink">
            <span className="font-semibold text-ink">Best for:</span> {s.bestFor}
          </p>
          {all.length > 0 && <Bullets items={all} className="mt-3" />}
          {note && <p className="mt-3 text-muted-ink">{note}</p>}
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
