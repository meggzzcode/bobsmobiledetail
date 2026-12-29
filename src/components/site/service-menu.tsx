import { serviceImage } from "./service-image";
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
import { Included } from "./blocks";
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

/**
 * One card of the price menu: equal photo crop, name, one line, price by vehicle size (where published) and one
 * quote button preselected to this service, with what is included as a checklist. Who it suits and the
 * description sit behind "Details".
 */
export function ServiceMenuEntry({ s }: { s: Service }) {
  const [open, setOpen] = useState(false);
  const detailId = useId();
  const note = s.priceMode !== "quote" ? priceNote : "";
  return (
    <article
      id={s.id}
      className="flex min-w-0 scroll-mt-20 flex-col overflow-hidden rounded-3xl bg-white shadow-soft md:scroll-mt-28"
    >
      <div className="relative">
        <Photo
          src={serviceImage(s).image}
          alt={serviceImage(s).alt}
          tagClassName="top-2 left-2"
          ratio=""
          sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
          className="aspect-[4/3] w-full"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink-2/90 via-ink-2/10 to-transparent"
        />
        <h2 className="absolute inset-x-5 bottom-4 z-10 font-display text-3xl leading-[0.95] font-extrabold text-white uppercase">
          {s.name}
        </h2>
      </div>
      <div className="flex min-w-0 grow flex-col p-5">
        <p className="min-h-[2.75em] text-base leading-snug text-muted-ink">{s.tagline}</p>
        <PriceLine s={s} className="mt-3 font-display text-2xl leading-tight font-bold text-ink" />
        <SizePrices id={s.id} />
        {s.unavailable ? (
          <p className="mt-4 flex min-h-12 items-center font-semibold text-muted-ink">
            Temporarily not available
          </p>
        ) : (
          <Link
            to="/request-quote/"
            search={quoteSearch(s)}
            className={btn({
              variant: "primary",
              className: "mt-4 w-full px-3 py-2 text-center whitespace-normal",
            })}
          >
            Book {s.name}
          </Link>
        )}
        <Included s={s} />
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
      className="scroll-mt-20 bg-paper pb-14 sm:pb-20"
      aria-labelledby="addon-h"
    >
      <div className="wrap">
        <h2 id="addon-h" className="h-section text-ink">
          Add-ons
        </h2>
        <p className="mt-2 max-w-xl text-muted-ink">
          Extras you can pick while booking, where they suit the service.
        </p>
        <ul className="mt-6 grid gap-3 md:grid-cols-2">
          {extras.map((e) => {
            const price = addOnPrice(config, e);
            return (
              <li
                key={e.id}
                className="flex items-center justify-between gap-4 rounded-2xl bg-white px-5 py-4 shadow-soft"
              >
                <span className="min-w-0">
                  <span className="block font-semibold text-ink">{e.name}</span>
                  {e.description && (
                    <span className="block text-sm text-muted-ink">{e.description}</span>
                  )}
                </span>
                {price && (
                  <span className="shrink-0 font-display text-2xl font-extrabold text-teal-deep">
                    {price}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
