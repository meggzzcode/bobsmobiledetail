import { pricingService, type Service } from "@/content";
import { PRICE_CATEGORIES } from "@/shared/pricing";

/**
 * True only when the shared pricing config has published prices for this service that differ between vehicle
 * types, so "price varies by vehicle" is never claimed for a service whose prices are not configured.
 */
export function priceVariesByVehicle(s: Pick<Service, "id">): boolean {
  const cfg = pricingService(s.id);
  if (!cfg) return false;
  const amounts = new Set<number>();
  for (const c of PRICE_CATEGORIES) {
    const p = cfg.prices[c];
    if (p?.status === "priced" && p.cents !== undefined) amounts.add(p.cents);
  }
  return amounts.size > 1;
}
