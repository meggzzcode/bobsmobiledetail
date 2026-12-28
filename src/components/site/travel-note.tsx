import { getPublicPricing } from "@/features/quote/pricing-client";
import { travelRuleText, type PricingConfig } from "@/shared/pricing";

/** Bob's distance charge in small print ("" means nothing is shown). The amount appears only where prices do. */
export function TravelNote({
  config,
  className = "",
}: {
  config?: PricingConfig;
  className?: string;
}) {
  const text = travelRuleText(config ?? getPublicPricing().config);
  if (!text) return null;
  return (
    <p className={`text-sm text-muted-ink ${className}`} data-testid="travel-rule">
      {text}
    </p>
  );
}
