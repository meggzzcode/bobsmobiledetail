import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  priceLabel,
  priceNote,
  provisionalPriceLabels,
  QUOTE_PRICE_LABEL,
  type Service,
} from "@/content";
import { priceVariesByVehicle } from "./price-variance";
import { Arrow } from "./Arrow";
import { Photo } from "./Photo";

/** Price line used by the catalogue. Never animates; follows the price policy. */
export function PriceLine({ s, className = "" }: { s: Service; className?: string }) {
  const label = priceLabel(s);
  const priced = label !== QUOTE_PRICE_LABEL;
  return (
    <p className={className}>
      {label}
      {provisionalPriceLabels() && priced && (
        <span className="font-sans text-sm font-normal text-muted-ink"> · estimate</span>
      )}
      {priced && priceVariesByVehicle(s) && (
        <span className="block font-sans text-sm font-normal text-muted-ink">
          Price varies by vehicle
        </span>
      )}
    </p>
  );
}

export function quoteSearch(s: Pick<Service, "id">) {
  return { service: s.id };
}

/**
 * One catalogue entry: photo, focus, name, plain outcome, who it is for, price (with the vehicle note when the
 * config varies by vehicle) and the quote action preselected to this service. The longer description,
 * inclusions and pricing note sit behind "Details" so the cards stay short.
 */
export function ServiceEntry({ s }: { s: Service }) {
  const [open, setOpen] = useState(false);
  const detailId = useId();
  const inclusions = s.inclusions.filter((i) => i.trim());
  const note = s.priceMode !== "quote" ? priceNote : "";
  return (
    <article
      id={s.id}
      className="grid scroll-mt-20 grid-cols-[5.5rem_minmax(0,1fr)] gap-x-4 gap-y-2 py-6 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-x-10 sm:py-10 md:scroll-mt-28 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-x-14"
    >
      <Photo
        src={s.image}
        alt={s.imageAlt}
        ratio=""
        sizes="(min-width: 1024px) 240px, (min-width: 640px) 192px, 88px"
        className="paint-sweep aspect-square w-full self-start rounded-sm sm:row-span-2 sm:aspect-[4/5]"
      />
      <div className="min-w-0">
        <p className="eyebrow text-teal-deep">{s.focus}</p>
        <h2 className="h-sub mt-1 text-ink sm:text-[2rem]">{s.name}</h2>
        <p className="mt-1.5 text-base text-ink sm:text-lg">{s.tagline}</p>
      </div>
      <div className="col-span-2 min-w-0 sm:col-span-1 sm:col-start-2">
        <p className="text-base text-muted-ink">
          <span className="font-semibold text-ink">Best for:</span> {s.bestFor}
        </p>
        <PriceLine s={s} className="mt-2 font-display text-2xl font-bold text-ink" />
        <div className="mt-2 flex flex-wrap items-center gap-x-6">
          <Link
            to="/request-quote/"
            search={quoteSearch(s)}
            className="group inline-flex min-h-12 items-center gap-2 border-b-2 border-teal-deep font-semibold text-teal-deep hover:text-ink"
          >
            Book {s.name} <Arrow />
          </Link>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls={detailId}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink underline decoration-line-light decoration-2 underline-offset-4 hover:decoration-teal-deep"
          >
            {open ? "Hide details" : "Details"}
            <ChevronDown
              className={`size-4 transition-transform duration-(--motion-fast) ${open ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
        </div>
        <div id={detailId} hidden={!open} className="max-w-xl pb-1">
          <p className="mt-2 text-slate">{s.description}</p>
          {inclusions.length > 0 && (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {inclusions.map((inc) => (
                <li key={inc} className="flex gap-2 text-slate">
                  <span
                    className="mt-2.5 size-1.5 shrink-0 rounded-full bg-teal-deep"
                    aria-hidden="true"
                  />
                  {inc}
                </li>
              ))}
            </ul>
          )}
          {note && <p className="mt-3 text-sm text-muted-ink">{note}</p>}
        </div>
      </div>
    </article>
  );
}
