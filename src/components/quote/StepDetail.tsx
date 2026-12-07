import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { services as contentServices } from "@/content";
import { CONCERN_CHOICES, CONDITIONS } from "@/features/quote/options";
import {
  serviceAvailability,
  servicePriceText,
  toggleConcern,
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
import { FieldError, Tag, Tile } from "./ui";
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

/** Step 2: what needs attention, condition, the service (with price for this vehicle), extras, interests. */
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
  const rec = form.concerns.length ? view.recommendation(form.concerns) : null;
  const recService =
    rec && rec.serviceId !== HELP_ME_CHOOSE ? offered.find((s) => s.id === rec.serviceId) : null;
  const upgrade = visibleUpgrade(view, form);
  const upgradeTo = upgrade ? offered.find((s) => s.id === upgrade.toId) : null;
  const fromName = offered.find((s) => s.id === form.serviceId)?.name ?? "";

  return (
    <div className="space-y-9">
      {/* What needs attention */}
      <fieldset
        data-field="concerns"
        aria-describedby={errors.concerns ? "concerns-err" : undefined}
      >
        <legend className="text-[1.0625rem] font-semibold text-ink">
          What would you like help with?
          <Tag kind="Required" />
        </legend>
        <p className="mt-0.5 text-sm text-muted-ink">Choose all that apply.</p>
        <FieldError id="concerns-err" msg={errors.concerns} />
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {CONCERN_CHOICES.map((c) => (
            <Tile
              key={c.id}
              type="checkbox"
              name="concerns"
              value={c.id}
              checked={form.concerns.includes(c.id)}
              onChange={() => set({ concerns: toggleConcern(form.concerns, c.id) })}
            >
              {c.label}
            </Tile>
          ))}
        </div>
      </fieldset>

      {/* Condition */}
      <fieldset
        data-field="condition"
        aria-describedby={errors.condition ? "condition-err" : undefined}
      >
        <legend className="text-[1.0625rem] font-semibold text-ink">
          How would you describe your vehicle right now?
          <Tag kind="Optional" />
        </legend>
        <p className="mt-0.5 text-sm text-muted-ink">
          This helps Bob prepare. It doesn't change the estimate.
        </p>
        <FieldError id="condition-err" msg={errors.condition} />
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {CONDITIONS.map((c) => (
            <Tile
              key={c.id}
              type="radio"
              name="condition"
              value={c.id}
              checked={form.condition === c.id}
              onChange={() => set({ condition: c.id })}
            >
              {c.label}
            </Tile>
          ))}
        </div>
        {form.condition && (
          <button
            type="button"
            onClick={() => set({ condition: "" })}
            className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-slate underline underline-offset-4"
          >
            Clear answer
          </button>
        )}
      </fieldset>

      {/* Recommendation (a starting point, never an automatic choice, never an inspection) */}
      {rec && (
        <p
          data-testid="recommendation"
          className="flex gap-3 rounded-md border border-line-light bg-stone p-3.5 text-ink"
        >
          <Info className="mt-0.5 size-5 shrink-0 text-teal-deep" aria-hidden="true" />
          <span>
            {recService ? (
              <>
                Based on what you've selected, <strong>{recService.name}</strong> may be a good
                starting point.
              </>
            ) : (
              <>Not sure yet? “Help me choose” below lets Bob help you pick the right detail.</>
            )}
          </span>
        </p>
      )}

      {/* Service */}
      <fieldset data-field="service" aria-describedby={errors.service ? "service-err" : undefined}>
        <legend className="text-[1.0625rem] font-semibold text-ink">
          Choose a service
          <Tag kind="Required" />
        </legend>
        <p className="mt-0.5 text-sm text-muted-ink">
          {form.vehicle
            ? "Prices are for the vehicle type you chose."
            : "Prices shown are starting prices."}
        </p>
        <FieldError id="service-err" msg={errors.service} />
        <div className="mt-3 grid gap-2.5">
          {offered.map((s) => {
            const m = meta(s.id);
            const avail = serviceAvailability(config, s.id, form.vehicle);
            const incl = m?.inclusions.length ? m.inclusions.slice(0, 4).join(" · ") : "";
            return (
              <Tile
                key={s.id}
                type="radio"
                name="service"
                value={s.id}
                id={`service-${s.id}`}
                checked={form.serviceId === s.id}
                disabled={!avail.ok}
                onChange={() => onService(s.id)}
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block text-base font-semibold text-ink">
                      {s.name}
                      {recService?.id === s.id && (
                        <span className="ml-2 rounded-full border border-teal-deep px-2 py-0.5 align-middle text-xs font-semibold text-teal-deep">
                          Suggested
                        </span>
                      )}
                    </span>
                    {m?.description && (
                      <span className="mt-0.5 block text-sm font-normal text-slate">
                        {m.description}
                      </span>
                    )}
                    {incl && (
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
                    className="shrink-0 text-right text-[0.95rem] font-semibold text-ink"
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
            checked={form.serviceId === HELP_ME_CHOOSE}
            onChange={() => onService(HELP_ME_CHOOSE)}
          >
            <span className="flex items-start justify-between gap-3">
              <span className="min-w-0">
                <span className="block text-base font-semibold text-ink">Help me choose</span>
                <span className="mt-0.5 block text-sm font-normal text-slate">
                  Bob can recommend the right detail and send you a personalized quote.
                </span>
              </span>
              <span className="shrink-0 text-right text-[0.95rem] font-semibold text-ink">
                Personalized quote
              </span>
            </span>
          </Tile>
        </div>
      </fieldset>

      {/* One optional upgrade suggestion at a time */}
      {upgrade && upgradeTo && (
        <section
          aria-labelledby="upgrade-heading"
          data-testid="upgrade"
          className="rounded-md border border-teal-deep bg-white p-4"
        >
          <h3 id="upgrade-heading" className="font-display text-xl font-bold text-ink">
            Want a more thorough option?
          </h3>
          <p className="mt-1 text-slate">
            For your vehicle, {upgrade.toName} is {formatCents(upgrade.toCents)}, which is{" "}
            {formatCents(upgrade.differenceCents)} more than {fromName} (
            {formatCents(upgrade.fromCents)}
            ).
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => onService(upgrade.toId, "upgrade")}
              className={btn({ variant: "outlineLight" })}
            >
              Switch to {upgrade.toName}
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

      {/* Extras, only when configured and compatible */}
      {view.extras.length > 0 && (
        <fieldset
          data-testid="extras"
          data-field="extras"
          aria-describedby={errors.extras ? "extras-err" : undefined}
        >
          <legend className="text-[1.0625rem] font-semibold text-ink">
            Optional extras
            <Tag kind="Optional" />
          </legend>
          <p className="mt-0.5 text-sm text-muted-ink">Nothing is added unless you choose it.</p>
          <FieldError id="extras-err" msg={errors.extras} />
          <div className="mt-3 grid gap-2.5">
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

      {notices.length > 0 && (
        <div
          data-testid="quote-notices"
          className="space-y-1 rounded-md border border-line-light bg-stone p-3.5 text-ink"
        >
          {notices.map((n) => (
            <p key={n} className="flex gap-3">
              <Info className="mt-0.5 size-5 shrink-0 text-teal-deep" aria-hidden="true" />
              <span>{n}</span>
            </p>
          ))}
        </div>
      )}

      {/* Interests: optional and unchecked; neither changes the estimate */}
      <fieldset
        data-field="interests"
        aria-describedby={errors.interests ? "interests-err" : undefined}
      >
        <legend className="text-[1.0625rem] font-semibold text-ink">
          Anything else you're interested in?
          <Tag kind="Optional" />
        </legend>
        <FieldError id="interests-err" msg={errors.interests} />
        <div className="mt-3 grid gap-2.5">
          <Tile
            type="checkbox"
            name="additionalVehicle"
            value="additional"
            checked={form.additionalVehicle}
            onChange={() => set({ additionalVehicle: !form.additionalVehicle })}
          >
            <span className="block text-base font-semibold text-ink">
              Have another vehicle that needs cleaning?
            </span>
            <span className="mt-0.5 block text-sm font-normal text-slate">
              Ask Bob about detailing another vehicle during the same visit.
            </span>
          </Tile>
          <Tile
            type="checkbox"
            name="recurring"
            value="recurring"
            checked={form.recurring}
            onChange={() => set({ recurring: !form.recurring })}
          >
            <span className="block text-base font-semibold text-ink">
              Interested in keeping your vehicle clean regularly?
            </span>
            <span className="mt-0.5 block text-sm font-normal text-slate">
              Let Bob know if you'd like to discuss regular maintenance visits.
            </span>
          </Tile>
        </div>
      </fieldset>

      {isServiceChosen(form.serviceId) || form.serviceId === HELP_ME_CHOOSE ? estimateSlot : null}
    </div>
  );
}
