import { pricingConfig } from "@/content";
import { mileagePolicyText, money } from "@/features/manager/quote-display";
import { PRICE_CATEGORIES, categoryPrice, deriveStartingPrice } from "@/shared/pricing";
import type { PriceCategory, TravelPolicy } from "@/shared/pricing";

const CATEGORY_LABEL: Record<PriceCategory, string> = {
  car: "Car / Sedan / Coupe",
  suv: "SUV / Crossover",
  truck: "Truck / Van",
  "large-suv": "Large SUV / 3-row",
};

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
 * What the website currently works out from the owner's own prices. Information only: prices are edited in the
 * website editor (Services & Prices), never here.
 */
export function StartingPrices() {
  const services = pricingConfig.services.filter((s) => s.visible);
  return (
    <div data-testid="website-pricing">
      <p className="text-sm text-slate">
        The “Starting at” price on your website is the lowest price you have set, worked out for
        you. You never type it.
      </p>
      <ul className="mt-2 divide-y divide-line-light" data-testid="starting-prices">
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
            <li key={s.id} className="space-y-0.5 py-2.5">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-semibold text-ink">{s.name}</span>
                <span
                  className={`text-sm font-semibold ${start ? "text-ink" : "text-pink-deep"}`}
                  data-testid="starting-price"
                >
                  {start && !pricingConfig.showPrices
                    ? "Entered, waiting for your approval"
                    : start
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
        <p className="mt-2 text-xs text-muted-ink">Preview prices, not confirmed yet.</p>
      )}
    </div>
  );
}

/** One plain sentence on how travel is charged right now. */
export function TravelNow() {
  return (
    <p className="text-sm text-ink" data-testid="travel-summary">
      Right now:{" "}
      {pricingConfig.showPrices || pricingConfig.travel.kind === "included"
        ? travelSummary(pricingConfig.travel)
        : "Travel rule entered, waiting for your price approval."}
    </p>
  );
}
