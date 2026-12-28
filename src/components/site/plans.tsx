import { provisionalPriceLabels, QUOTE_PRICE_LABEL } from "@/content";
import { VEHICLES } from "@/features/quote/options";
import { getPublicPricing } from "@/features/quote/pricing-client";
import { OFFERED_PLANS } from "@/shared/plans";
import { dollarsToCents, formatCents, PRICE_CATEGORIES } from "@/shared/pricing";
import { btn } from "./btn";
import { ContactAction } from "./contact";

const vehicleName = (id: string) => VEHICLES.find((v) => v.id === id)?.label ?? id;

/** The plans Bob offers, with per-visit prices under the same price policy as services. */
export function MaintenancePlans() {
  if (!OFFERED_PLANS.length) return null;
  const { showPrices } = getPublicPricing().config;
  return (
    <section
      id="maintenance-plans"
      className="scroll-mt-20 bg-paper pb-10 sm:pb-14"
      aria-labelledby="plans-h"
    >
      <div className="wrap">
        <h2 id="plans-h" className="h-section text-ink">
          Maintenance plans
        </h2>
        <ul className="mt-5 grid gap-x-10 border-t border-line-light md:grid-cols-2">
          {OFFERED_PLANS.map((p) => (
            <li key={p.id} className="border-b border-line-light py-3.5">
              <h3 className="font-semibold text-ink">{p.label}</h3>
              {showPrices ? (
                <>
                  <p className="text-sm text-muted-ink">
                    Price per visit{provisionalPriceLabels() ? " · estimate" : ""}
                  </p>
                  <dl className="mt-2 grid grid-cols-2 gap-x-6">
                    {PRICE_CATEGORIES.map((c) => {
                      const cents = dollarsToCents(p.prices[c]);
                      return (
                        <div key={c} className="flex justify-between gap-2">
                          <dt className="text-sm text-muted-ink">{vehicleName(c)}</dt>
                          <dd className="font-semibold text-ink">
                            {cents === null ? "Bob quotes" : formatCents(cents)}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </>
              ) : (
                <p className="text-sm text-muted-ink">{QUOTE_PRICE_LABEL}</p>
              )}
            </li>
          ))}
        </ul>
        <ContactAction
          kind="text"
          body="Hi Bob, I have a question about a maintenance plan."
          className={btn({ className: "mt-5 w-full sm:w-auto" })}
        >
          Text Bob about a plan
        </ContactAction>
      </div>
    </section>
  );
}
