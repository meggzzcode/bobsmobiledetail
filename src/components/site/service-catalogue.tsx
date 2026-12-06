import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  priceLabel,
  priceNote,
  provisionalPriceLabels,
  QUOTE_PRICE_LABEL,
  type Service,
} from "@/content";
import { Arrow } from "./Arrow";
import { Photo } from "./Photo";

/** Price line used by the catalogue and the comparison. Never animates; follows the price policy. */
export function PriceLine({ s, className = "" }: { s: Service; className?: string }) {
  const label = priceLabel(s);
  return (
    <p className={className}>
      {label}
      {provisionalPriceLabels() && label !== QUOTE_PRICE_LABEL && (
        <span className="font-normal text-muted-ink"> · estimate</span>
      )}
    </p>
  );
}

export function quoteSearch(s: Pick<Service, "id">) {
  return { service: s.id };
}

/**
 * One editorial catalogue entry: photograph, numeral and focus, name, one line, price, who it is for,
 * the short description, an expander for inclusions/pricing note (only when there is something to
 * add), and the quote action preselected to this service. Hairline separated, no card box.
 */
export function ServiceEntry({ s, index }: { s: Service; index: number }) {
  const [open, setOpen] = useState(false);
  const detailId = useId();
  const inclusions = s.inclusions.filter((i) => i.trim());
  const note = s.priceMode !== "quote" ? priceNote : "";
  return (
    <article
      id={s.id}
      className="grid scroll-mt-20 grid-cols-1 gap-x-12 gap-y-5 py-8 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:py-12 md:scroll-mt-28 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] lg:gap-x-20 lg:py-16"
    >
      <Photo
        src={s.image}
        alt={s.imageAlt}
        ratio=""
        sizes="(min-width: 1024px) 304px, (min-width: 640px) 240px, 100vw"
        className="aspect-[16/10] w-full rounded-sm sm:aspect-[4/5] sm:max-w-none max-sm:max-w-[22rem]"
      />
      <div className="min-w-0">
        <p className="eyebrow text-teal-deep">
          {String(index + 1).padStart(2, "0")} · {s.focus}
        </p>
        <h2 className="h-section mt-2 text-ink">{s.name}</h2>
        <p className="text-lead mt-2 max-w-xl text-ink">{s.tagline}</p>
        <PriceLine s={s} className="mt-4 font-display text-2xl font-bold text-ink" />
        <dl className="mt-5 max-w-xl border-t border-line-light">
          <div className="grid gap-1 border-b border-line-light py-3 sm:grid-cols-[7rem_1fr] sm:gap-4">
            <dt className="eyebrow pt-0.5 text-muted-ink">Best for</dt>
            <dd className="text-ink">{s.bestFor}</dd>
          </div>
        </dl>
        {
          <div className="mt-1 max-w-xl">
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-controls={detailId}
              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink underline decoration-teal-deep decoration-2 underline-offset-4"
            >
              {open ? "Hide details" : "Details"}
              <ChevronDown
                className={`size-4 transition-transform duration-(--motion-fast) ${open ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>
            <div id={detailId} hidden={!open} className="pb-2">
              <p className="mt-1 text-slate">{s.description}</p>
              {inclusions.length > 0 && (
                <ul className="mt-2 grid gap-2 sm:grid-cols-2">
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
        }
        <Link
          to="/request-quote"
          search={quoteSearch(s)}
          className="group mt-5 inline-flex min-h-12 items-center gap-2 border-b-2 border-teal-deep pb-0.5 font-semibold text-teal-deep hover:text-ink"
        >
          Request a quote for {s.name} <Arrow />
        </Link>
      </div>
    </article>
  );
}

/** Comparison: a real table from md up; stacked, expandable entries on phones (no tiny text, no
 * horizontal scrolling). Any number of services. */
export function ServiceCompare({ list }: { list: Service[] }) {
  return (
    <>
      <div className="mt-8 hidden md:block">
        <table className="w-full table-fixed border-collapse text-left">
          <caption className="sr-only">Comparison of services</caption>
          <thead>
            <tr>
              <td className="w-32 border-b border-ink" />
              {list.map((s) => (
                <th
                  key={s.id}
                  scope="col"
                  className="border-b border-ink px-4 pb-3 align-bottom font-display text-2xl font-bold text-ink first:pl-0"
                >
                  {s.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="align-top">
            {(
              [
                ["Focus", (s: Service) => s.focus],
                ["Best for", (s: Service) => s.bestFor],
                ["Price", (s: Service) => <PriceLine s={s} className="font-semibold text-ink" />],
              ] as const
            ).map(([label, cell]) => (
              <tr key={label} className="border-b border-line-light">
                <th
                  scope="row"
                  className="eyebrow py-4 pr-4 align-top font-semibold text-muted-ink"
                >
                  {label}
                </th>
                {list.map((s) => (
                  <td key={s.id} className="px-4 py-4 text-ink">
                    {cell(s)}
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <td />
              {list.map((s) => (
                <td key={s.id} className="px-4 py-4">
                  <Link
                    to="/request-quote"
                    search={quoteSearch(s)}
                    className="inline-flex min-h-11 items-center gap-1 font-semibold text-teal-deep underline underline-offset-4"
                  >
                    Request {s.name} <Arrow />
                  </Link>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <Accordion type="multiple" className="mt-6 border-t border-line-light md:hidden">
        {list.map((s) => (
          <AccordionItem key={s.id} value={s.id} className="border-line-light">
            <AccordionTrigger className="py-4 text-left font-display text-xl font-bold text-ink hover:no-underline">
              <span className="min-w-0">
                {s.name}
                <span className="mt-0.5 block font-sans text-sm font-normal text-muted-ink">
                  {s.focus}
                </span>
              </span>
            </AccordionTrigger>
            <AccordionContent className="pb-5 text-base">
              <dl className="grid gap-3">
                <div>
                  <dt className="eyebrow text-muted-ink">Best for</dt>
                  <dd className="mt-0.5 text-ink">{s.bestFor}</dd>
                </div>
                <div>
                  <dt className="eyebrow text-muted-ink">Price</dt>
                  <dd className="mt-0.5">
                    <PriceLine s={s} className="font-semibold text-ink" />
                  </dd>
                </div>
              </dl>
              <Link
                to="/request-quote"
                search={quoteSearch(s)}
                className="mt-2 inline-flex min-h-11 items-center gap-1 font-semibold text-teal-deep underline underline-offset-4"
              >
                Request {s.name} <Arrow />
              </Link>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </>
  );
}
