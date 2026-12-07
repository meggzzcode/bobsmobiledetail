import { ExternalLink } from "lucide-react";
import { pricingConfig } from "@/content";
import { Panel } from "@/components/manager/ui";
import { DEMO_MODE } from "@/config/demo";
import { CMS_URL } from "@/config/runtime";
import { mileagePolicyText, money } from "@/features/manager/quote-display";
import { PRICE_CATEGORIES, categoryPrice, deriveStartingPrice } from "@/shared/pricing";
import type { PriceCategory, TravelPolicy } from "@/shared/pricing";

const CATEGORY_LABEL: Record<PriceCategory, string> = {
  car: "Car / Sedan / Coupe",
  suv: "SUV / Crossover",
  truck: "Truck / Van",
  "large-suv": "Large SUV / 3-row",
};

/** The Pages CMS collections that hold pricing (names mirror .pages.yml). */
export const PRICING_CMS: { file: string; title: string; body: string }[] = [
  {
    file: "services",
    title: "Services & Prices",
    body: "Type a price for each vehicle type. Turn on “Same price for all vehicles” to fill every type you leave empty. Leave a type empty to show “Price to be confirmed”.",
  },
  {
    file: "extras",
    title: "Optional Extras",
    body: "Add-ons customers can pick. Say which services each extra goes with, and which already include it so it is never charged twice.",
  },
  {
    file: "travel",
    title: "Travel Policy",
    body: "Choose ONE way travel is handled: confirm with each customer, included, one flat fee, fee by ZIP zone, or fee by mileage. The editor shows every field; only the ones for your choice are used.",
  },
];

export function travelSummary(t: TravelPolicy): string {
  switch (t.kind) {
    case "included":
      return "Travel is included.";
    case "flat":
      return t.cents === null
        ? "One flat travel fee (no amount set yet, so travel is confirmed with each customer)."
        : `One flat travel fee of ${money(t.cents)}.`;
    case "zip":
      return `Fee by ZIP code zone (${t.zones.length} ${t.zones.length === 1 ? "zone" : "zones"}).`;
    case "mileage":
      return `Fee by mileage: ${mileagePolicyText(t)}`;
    default:
      return "Travel is confirmed with each customer.";
  }
}

/**
 * Read-only pricing guidance for the owner. It does NOT edit prices (the website editor does); it explains
 * how the numbers are used and shows what the website derives from the owner's own entries.
 */
export function WebsitePricing({ openDemo }: { openDemo: (title: string) => void }) {
  const services = pricingConfig.services.filter((s) => s.visible);
  const link = (c: (typeof PRICING_CMS)[number]) => {
    const cls =
      "grid h-full w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 rounded-lg border border-line-light bg-white p-4 text-left hover:border-ink/40";
    const inner = (
      <>
        <span className="font-display text-[1.25rem] leading-tight font-bold text-ink">
          {c.title}
        </span>
        <ExternalLink className="mt-1 size-5 text-teal-deep" aria-hidden="true" />
        <span className="col-span-2 mt-0.5 text-sm text-slate">{c.body}</span>
      </>
    );
    return !DEMO_MODE && CMS_URL ? (
      <a
        href={`${CMS_URL.replace(/\/+$/, "")}/file/${c.file}`}
        target="_blank"
        rel="noopener noreferrer"
        className={cls}
      >
        {inner}
        <span className="sr-only"> (opens the website editor in a new tab)</span>
      </a>
    ) : (
      <button type="button" onClick={() => openDemo(c.title)} className={cls}>
        {inner}
      </button>
    );
  };
  return (
    <Panel title="Prices, extras and travel">
      <div className="space-y-4" data-testid="website-pricing">
        <p className="text-sm text-ink">
          Your prices are set in the website editor. Open one of these to change them.
        </p>
        <ul className="grid gap-2 sm:grid-cols-3">
          {PRICING_CMS.map((c) => (
            <li key={c.file}>{link(c)}</li>
          ))}
        </ul>

        <div className="rounded-lg border border-line-light bg-white p-4">
          <h3 className="font-semibold text-ink">“Starting at” prices (worked out for you)</h3>
          <p className="mt-1 text-sm text-slate">
            You never type a starting price. The website shows the{" "}
            <strong>lowest price you have set</strong> across vehicle types, and updates it when you
            change a price. This list is for information only.
          </p>
          <ul className="mt-3 divide-y divide-line-light" data-testid="starting-prices">
            {services.map((s) => {
              const start = deriveStartingPrice(s);
              const missing = PRICE_CATEGORIES.filter((c) => {
                const p = categoryPrice(s, c);
                return !p || p.status === "unpriced";
              });
              const notOffered = PRICE_CATEGORIES.filter(
                (c) => categoryPrice(s, c)?.status === "unavailable",
              );
              return (
                <li key={s.id || s.name} className="space-y-0.5 py-2.5">
                  <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="font-semibold text-ink">{s.name}</span>
                    <span
                      className={`text-sm font-semibold ${start ? "text-ink" : "text-pink-deep"}`}
                      data-testid="starting-price"
                    >
                      {start
                        ? `Starting at ${money(start.cents)} (${CATEGORY_LABEL[start.category]})`
                        : "Price to be confirmed"}
                    </span>
                  </p>
                  {missing.length > 0 && missing.length < PRICE_CATEGORIES.length && (
                    <p className="text-xs text-muted-ink">
                      No price yet for: {missing.map((c) => CATEGORY_LABEL[c]).join(", ")} (shown as
                      “Price to be confirmed”).
                    </p>
                  )}
                  {notOffered.length > 0 && (
                    <p className="text-xs text-muted-ink">
                      Not offered for: {notOffered.map((c) => CATEGORY_LABEL[c]).join(", ")}.
                    </p>
                  )}
                  {s.hidePrice && (
                    <p className="text-xs text-muted-ink">Prices for this service are hidden.</p>
                  )}
                </li>
              );
            })}
          </ul>
          {pricingConfig.sample && (
            <p className="mt-2 text-xs text-muted-ink">
              These are sample prices for demonstration only. They are not real prices.
            </p>
          )}
        </div>

        <div className="rounded-lg border border-line-light bg-white p-4">
          <h3 className="font-semibold text-ink">Travel right now</h3>
          <p className="mt-1 text-sm text-ink" data-testid="travel-summary">
            {travelSummary(pricingConfig.travel)}
          </p>
          <p className="mt-1 text-xs text-muted-ink">
            Customers see prices on the live website only after you tick “I have confirmed these
            prices” in Services &amp; Prices.
          </p>
        </div>
      </div>
    </Panel>
  );
}
