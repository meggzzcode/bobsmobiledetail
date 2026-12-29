import type { ReactNode } from "react";
import { quoteContent, services as contentServices } from "@/content";
import { VEHICLES } from "@/features/quote/options";
import {
  serviceAvailability,
  servicePriceText,
  visibleUpgrade,
  type QuoteForm,
} from "@/features/quote/flow";
import { selectableServices, type QuoteView } from "@/features/quote/pricing-client";
import {
  HELP_ME_CHOOSE,
  extraPriceFor,
  formatCents,
  isServiceChosen,
  type PricingConfig,
} from "@/shared/pricing";
import { btn } from "@/components/site/btn";
import { Chip, Field, FieldError, Notices, Tag, Tile } from "./ui";
import type { StepProps } from "./StepVehicle";

interface Props extends StepProps {
  config: PricingConfig;
  view: QuoteView;
  /** Messages about extras or a service that were cleared; shown until the next change. */
  notices: string[];
  onService: (id: string, via?: "upgrade") => void;
  onDeclineUpgrade: () => void;
  onExtra: (id: string) => void;
  /** Inline estimate for phones (the desktop layout shows it in a side column instead). */
  estimateSlot?: ReactNode;
}

const meta = (id: string) => contentServices.find((s) => s.id === id);

/**
 * Step 2, in the order a customer decides: what to clean (services with this vehicle's prices), compatible
 * extras, a second vehicle if there is one, and the estimate last.
 */
export function StepDetail({
  form,
  set,
  errors,
  config,
  view,
  notices,
  onService,
  onDeclineUpgrade,
  onExtra,
  estimateSlot,
}: Props) {
  const offered = selectableServices(config);
  const upgrade = visibleUpgrade(view, form);
  const upgradeTo = upgrade ? offered.find((s) => s.id === upgrade.toId) : null;
  const fromName = offered.find((s) => s.id === form.serviceId)?.name ?? "";
  const helping = form.serviceId === HELP_ME_CHOOSE;
  const chosen = isServiceChosen(form.serviceId) || helping;
  const legend = "text-[1.0625rem] font-semibold text-ink";

  return (
    <div className="space-y-7">
      {/* 1-2. What to clean: the services, with the price for THIS vehicle */}
      <fieldset data-field="service" aria-describedby={errors.service ? "service-err" : undefined}>
        <legend className={legend}>
          What would you like cleaned?
          <Tag kind="Required" />
        </legend>
        <p className="mt-0.5 text-sm text-muted-ink">
          {form.vehicle
            ? "Prices are for the vehicle type you chose."
            : "Prices shown are starting prices."}
        </p>
        <FieldError id="service-err" msg={errors.service} />
        <div className="mt-2.5 grid gap-2">
          {offered.map((s) => {
            const m = meta(s.id);
            const avail = serviceAvailability(config, s.id, form.vehicle);
            const selected = form.serviceId === s.id;
            const incl = m?.inclusions.length ? m.inclusions.slice(0, 4).join(" · ") : "";
            return (
              <Tile
                key={s.id}
                type="radio"
                name="service"
                value={s.id}
                id={`service-${s.id}`}
                checked={selected}
                disabled={!avail.ok}
                onChange={() => onService(s.id)}
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block text-base font-semibold text-ink">{s.name}</span>
                    {m?.focus && (
                      <span className="block text-sm font-medium text-teal-deep">{m.focus}</span>
                    )}
                    {m?.description && (
                      <span
                        className={`mt-0.5 block text-sm font-normal text-slate ${selected ? "" : "line-clamp-2"}`}
                      >
                        {m.description}
                      </span>
                    )}
                    {selected && incl && (
                      <span className="mt-0.5 block text-sm font-normal text-muted-ink">
                        Includes: {incl}
                      </span>
                    )}
                    {!avail.ok && (
                      <span className="mt-0.5 block text-sm font-normal">
                        {avail.reason === "not_offered"
                          ? "Not offered for this vehicle."
                          : "Not available to request right now."}
                      </span>
                    )}
                  </span>
                  <span
                    className="shrink-0 text-right text-[1.05rem] font-bold text-ink"
                    data-testid={`price-${s.id}`}
                  >
                    {avail.ok ? servicePriceText(config, s, form.vehicle) : ""}
                  </span>
                </span>
              </Tile>
            );
          })}
          <Tile
            type="radio"
            name="service"
            value={HELP_ME_CHOOSE}
            id={`service-${HELP_ME_CHOOSE}`}
            checked={helping}
            onChange={() => onService(HELP_ME_CHOOSE)}
          >
            <span className="flex items-start justify-between gap-3">
              <span className="min-w-0">
                <span className="block text-base font-semibold text-ink">Help me choose</span>
                <span className="mt-0.5 block text-sm font-normal text-slate">
                  Bob recommends the right detail and sends a personalized quote.
                </span>
              </span>
              <span className="shrink-0 text-right text-[0.95rem] font-semibold text-ink">
                Personalized quote
              </span>
            </span>
          </Tile>
        </div>
      </fieldset>

      <Notices notices={notices} />

      {/* 5. One optional alternative at a time: neutral, it never claims what a package covers */}
      {upgrade && upgradeTo && (
        <section
          aria-labelledby="upgrade-heading"
          data-testid="upgrade"
          className="rounded-md border border-teal-deep bg-white p-3.5"
        >
          <h3 id="upgrade-heading" className="font-display text-lg font-bold text-ink">
            Compare {upgrade.toName}
          </h3>
          <p className="mt-1 text-[0.95rem] text-slate">
            For your vehicle, {upgrade.toName} is {formatCents(upgrade.toCents)}, which is{" "}
            {formatCents(upgrade.differenceCents)} more than {fromName} (
            {formatCents(upgrade.fromCents)}). Ask Bob how the two differ.
          </p>
          <div className="mt-2 flex flex-col gap-1 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => onService(upgrade.toId, "upgrade")}
              className={btn({ variant: "outlineLight" })}
            >
              Choose {upgrade.toName} instead
            </button>
            <button
              type="button"
              onClick={onDeclineUpgrade}
              className={btn({ variant: "link", className: "min-h-11 px-3" })}
            >
              No thanks, keep {fromName}
            </button>
          </div>
        </section>
      )}

      {/* Extras, only when configured and compatible; never preselected */}
      {view.extras.length > 0 && (
        <fieldset
          data-testid="extras"
          data-field="extras"
          aria-describedby={errors.extras ? "extras-err" : undefined}
        >
          <legend className={legend}>Optional extras</legend>
          <p className="mt-0.5 text-sm text-muted-ink">Nothing is added unless you choose it.</p>
          <FieldError id="extras-err" msg={errors.extras} />
          <div className="mt-2.5 grid gap-2">
            {view.extras.map((e) => {
              const cents = config.showPrices ? extraPriceFor(e, form.vehicle) : null;
              return (
                <Tile
                  key={e.id}
                  type="checkbox"
                  name="extras"
                  value={e.id}
                  checked={form.extraIds.includes(e.id)}
                  onChange={() => onExtra(e.id)}
                >
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block text-base font-semibold text-ink">{e.name}</span>
                      {e.description && (
                        <span className="mt-0.5 block text-sm font-normal text-slate">
                          {e.description}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-right text-[0.95rem] font-semibold text-ink">
                      {cents !== null ? `+${formatCents(cents)}` : "Price to be confirmed"}
                    </span>
                  </span>
                </Tile>
              );
            })}
          </div>
        </fieldset>
      )}

      <div>
        <FieldError id="additionalVehicle-err" msg={errors.additionalVehicle} />
        <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-md border border-line-light bg-white px-4 text-ink">
          <input
            type="checkbox"
            name="additionalVehicle"
            data-field="additionalVehicle"
            checked={form.additionalVehicle}
            aria-describedby={errors.additionalVehicle ? "additionalVehicle-err" : undefined}
            onChange={() => set({ additionalVehicle: !form.additionalVehicle })}
            className="size-5 shrink-0 accent-[var(--teal-deep)]"
          />
          Another vehicle needs cleaning
        </label>
        {form.additionalVehicle && (
          <div className="mt-3 space-y-3" data-testid="vehicle-2">
            <fieldset
              data-field="vehicle2"
              aria-describedby={errors.vehicle2 ? "vehicle2-err" : undefined}
            >
              <legend className={legend}>
                What type is the second vehicle?
                <Tag kind="Required" />
              </legend>
              <FieldError id="vehicle2-err" msg={errors.vehicle2} />
              <div className="mt-2 grid grid-cols-2 gap-2">
                {VEHICLES.map((v) => (
                  <Chip
                    key={v.id}
                    type="radio"
                    name="vehicle2"
                    value={v.id}
                    checked={form.vehicle2 === v.id}
                    onChange={() => set({ vehicle2: v.id })}
                  >
                    {v.label}
                  </Chip>
                ))}
              </div>
            </fieldset>
            <Field
              id="make-model-2"
              label="Second vehicle make and model"
              tag="Required"
              error={errors.makeModel2}
            >
              {(p) => (
                <input
                  {...p}
                  data-field="makeModel2"
                  type="text"
                  value={form.makeModel2}
                  onChange={(e) => set({ makeModel2: e.target.value })}
                  autoComplete="off"
                  autoCapitalize="words"
                  maxLength={80}
                  className={`${p.className} max-w-md`}
                />
              )}
            </Field>
            <p className="text-sm text-muted-ink">
              The estimate covers your first vehicle. Bob prices the second one with you.
            </p>
          </div>
        )}
      </div>

      {chosen ? estimateSlot : null}
      {chosen && quoteContent.photoHint.trim() && (
        <p className="text-sm text-muted-ink" data-testid="photo-hint">
          {quoteContent.photoHint}
        </p>
      )}
    </div>
  );
}
