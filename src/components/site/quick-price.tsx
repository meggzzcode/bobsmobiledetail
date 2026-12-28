import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { TravelNote } from "@/components/site/travel-note";
import { VEHICLES } from "@/features/quote/options";
import { getPublicPricing, quoteView, selectableServices } from "@/features/quote/pricing-client";
import { formatCents } from "@/shared/pricing";

const selectCls =
  "min-h-12 w-full rounded-md border border-input bg-white px-3 text-base text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-deep";

/**
 * "See a price in 10 seconds" for the first screen. It uses the same estimate as the quote form, so the numbers
 * can never differ, and it shows nothing at all while prices are hidden (not yet confirmed by Bob). Nothing is
 * stored, sent or put in the address bar: it only reads the page's own price settings.
 */
export function QuickPrice() {
  const { config } = useMemo(() => getPublicPricing(), []);
  const services = useMemo(() => selectableServices(config), [config]);
  const [vehicle, setVehicle] = useState("");
  const [serviceId, setServiceId] = useState("");
  const view = useMemo(
    () => (vehicle && serviceId ? quoteView(config, { vehicle, serviceId, extraIds: [] }) : null),
    [config, vehicle, serviceId],
  );
  if (!config.showPrices || services.length === 0) return null;
  const e = view?.estimate;
  const cents = e ? (e.totalCents ?? e.serviceCents) : null;
  return (
    <details
      className="group mt-5 max-w-md rounded-lg border border-line-light bg-white"
      data-testid="quick-price"
    >
      <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 px-4 py-2 font-display text-xl font-bold text-ink">
        See a price in 10 seconds
        <span
          aria-hidden="true"
          className="text-teal-deep transition-transform group-open:rotate-45"
        >
          +
        </span>
      </summary>
      <div className="px-4 pb-4">
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-ink">
            Vehicle
            <select
              className={`${selectCls} mt-1 font-normal`}
              value={vehicle}
              onChange={(ev) => setVehicle(ev.target.value)}
            >
              <option value="">Choose</option>
              {VEHICLES.filter((v) => v.id !== "other").map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-semibold text-ink">
            Service
            <select
              className={`${selectCls} mt-1 font-normal`}
              value={serviceId}
              onChange={(ev) => setServiceId(ev.target.value)}
            >
              <option value="">Choose</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="mt-3 min-h-6 text-ink" role="status" data-testid="quick-price-result">
          {cents !== null && cents !== undefined ? (
            <>
              <strong className="font-display text-2xl">{formatCents(cents)}</strong>{" "}
              <span className="text-sm text-muted-ink">
                estimate. Bob confirms your final price.
              </span>
            </>
          ) : (
            <span className="text-sm text-muted-ink">
              Pick your vehicle and a service. No contact details needed.
            </span>
          )}
        </p>
        {cents !== null && cents !== undefined && <TravelNote config={config} className="mt-1" />}
        {cents !== null && cents !== undefined && (
          <Link
            to="/request-quote"
            search={serviceId ? { service: serviceId } : {}}
            className={btn({ variant: "outlineLight", size: "sm", className: "mt-2" })}
          >
            Request this quote <Arrow />
          </Link>
        )}
      </div>
    </details>
  );
}
