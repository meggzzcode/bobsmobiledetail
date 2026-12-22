import { useState, type ReactNode } from "react";
import { ChevronDown, Info } from "lucide-react";
import { quoteContent, services as contentServices } from "@/content";
import { CONCERN_CHOICES, CONDITIONS } from "@/features/quote/options";
import {
  concernChoicesFor,
  coverageNote,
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
import { Chip, FieldError, Notices, Tag, Tile } from "./ui";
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
 * Step 2, in the order a customer decides: what to clean (services with this vehicle's prices), the estimate
 * right under it, what Bob should know (concerns, condition), compatible extras, then optional mentions.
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
  const rec = form.concerns.length ? view.recommendation(form.concerns) : null;
  const recService =
    rec && rec.serviceId !== HELP_ME_CHOOSE ? offered.find((s) => s.id === rec.serviceId) : null;
  const upgrade = visibleUpgrade(view, form);
  const upgradeTo = upgrade ? offered.find((s) => s.id === upgrade.toId) : null;
  const fromName = offered.find((s) => s.id === form.serviceId)?.name ?? "";
  const gap = coverageNote(config, form.serviceId, form.concerns);
  const helping = form.serviceId === HELP_ME_CHOOSE;
  const known = isServiceChosen(form.serviceId);
  const chosen = known || helping;
  const concernChips = concernChoicesFor(CONCERN_CHOICES, view.extras, form.concerns);
  const legend = "text-[1.0625rem] font-semibold text-ink";
  // Once a service is chosen everything below the estimate that only helps Bob prepare folds away, so the
  // required choice and the price stay in view. Nothing is lost: answers are kept and summarised here.
  const [moreOpen, setMoreOpen] = useState(false);
  const moreCount =
    form.concerns.length +
    (form.condition ? 1 : 0) +
    (form.additionalVehicle ? 1 : 0) +
    (form.recurring ? 1 : 0);
  const moreHasError = !!(errors.concerns || errors.condition || errors.interests);
  // An error opens the section and it stays open, so fixing the field never folds it away under the visitor.
  if (moreHasError && !moreOpen) setMoreOpen(true);
  const moreShown = moreOpen || moreHasError;

  const concerns = (
    <fieldset
      key="concerns"
      data-field="concerns"
      aria-describedby={errors.concerns ? "concerns-err" : "concerns-hint"}
    >
      <legend className={legend}>
        {known ? "Anything Bob should know about?" : "What needs attention?"}
        <Tag kind={known ? "Optional" : "Required"} />
      </legend>
      <p id="concerns-hint" className="mt-0.5 text-sm text-muted-ink">
        {known
          ? "Notes for Bob. They don't change your service or estimate."
          : "Choose all that apply. Bob uses this to suggest a service."}
      </p>
      <FieldError id="concerns-err" msg={errors.concerns} />
      <div className="mt-2.5 grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
        {concernChips.map((c) => (
          <Chip
            key={c.id}
            type="checkbox"
            name="concerns"
            value={c.id}
            checked={form.concerns.includes(c.id)}
            onChange={() => set({ concerns: toggleConcern(form.concerns, c.id) })}
            className={c.id === "unsure" ? "min-[360px]:col-span-2" : ""}
          >
            {c.label}
          </Chip>
        ))}
      </div>
      {helping && rec && (
        <p
          data-testid="recommendation"
          className="mt-3 flex gap-2.5 rounded-md border border-line-light bg-stone p-3 text-[0.95rem] text-ink"
        >
          <Info className="mt-0.5 size-5 shrink-0 text-teal-deep" aria-hidden="true" />
          <span>
            {recService ? (
              <>
                Based on what you've selected, <strong>{recService.name}</strong> may be a good
                starting point.{" "}
                <button
                  type="button"
                  onClick={() => onService(recService.id)}
                  className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
                >
                  Choose {recService.name}
                </button>
              </>
            ) : rec.reason === "combination" ? (
              <>
                The inside and the outside may need more than one service. Keep “Help me choose” and
                Bob will recommend the right combination.
              </>
            ) : (
              <>Keep “Help me choose” and Bob will suggest the right detail for you.</>
            )}
          </span>
        </p>
      )}
    </fieldset>
  );

  const condition = (
    <fieldset
      key="condition"
      data-field="condition"
      aria-describedby={errors.condition ? "condition-err" : "condition-hint"}
    >
      <legend className={legend}>
        How is your vehicle right now?
        <Tag kind="Optional" />
      </legend>
      <p id="condition-hint" className="mt-0.5 text-sm text-muted-ink">
        Helps Bob prepare. Doesn't change your estimate.
      </p>
      <FieldError id="condition-err" msg={errors.condition} />
      <div className="mt-2.5 flex flex-wrap gap-2">
        {CONDITIONS.map((c) => (
          <Chip
            key={c.id}
            type="radio"
            name="condition"
            value={c.id}
            checked={form.condition === c.id}
            onChange={() => set({ condition: c.id })}
          >
            {c.label}
          </Chip>
        ))}
        {form.condition && (
          <button
            type="button"
            onClick={() => set({ condition: "" })}
            className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-slate underline underline-offset-4"
          >
            Clear answer
          </button>
        )}
      </div>
    </fieldset>
  );

  const interests = (
    <fieldset
      data-field="interests"
      aria-describedby={errors.interests ? "interests-err" : undefined}
      className="rounded-md bg-stone/60 p-3"
    >
      <legend className="px-1 text-sm font-semibold text-slate">
        Also mention to Bob <span className="font-normal text-muted-ink">(optional)</span>
      </legend>
      <FieldError id="interests-err" msg={errors.interests} />
      <div className="flex flex-wrap gap-2">
        <Chip
          type="checkbox"
          name="additionalVehicle"
          value="additional"
          checked={form.additionalVehicle}
          onChange={() => set({ additionalVehicle: !form.additionalVehicle })}
        >
          Another vehicle needs cleaning
        </Chip>
        <Chip
          type="checkbox"
          name="recurring"
          value="recurring"
          checked={form.recurring}
          onChange={() => set({ recurring: !form.recurring })}
        >
          Regular maintenance visits
        </Chip>
      </div>
      <p className="mt-1.5 text-xs text-muted-ink">
        No appointment or charge: these don't change your estimate.
      </p>
    </fieldset>
  );

  const more = (
    <section aria-label="Optional details for Bob" data-testid="more-details">
      <button
        type="button"
        aria-expanded={moreShown}
        aria-controls="more-details-body"
        onClick={() => setMoreOpen(!moreShown)}
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-md border border-line-light bg-white px-4 py-2 text-left font-semibold text-ink hover:border-teal-deep"
      >
        <span>
          Add details for Bob <span className="font-normal text-muted-ink">(optional)</span>
          {moreCount > 0 && !moreShown && (
            <span className="ml-2 text-sm font-semibold text-teal-deep">{moreCount} added</span>
          )}
        </span>
        <ChevronDown
          className={`size-5 shrink-0 transition-transform duration-[var(--motion-fast)] motion-reduce:transition-none ${moreShown ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>
      {moreShown && (
        <div id="more-details-body" className="mt-4 space-y-7">
          <p className="text-sm text-muted-ink">
            These help Bob prepare. None of them change your estimate. To send photos, you can text
            them after you send this request.
          </p>
          {concerns}
          {condition}
          {interests}
        </div>
      )}
    </section>
  );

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
                    <span className="block text-base font-semibold text-ink">
                      {s.name}
                      {recService?.id === s.id && !known && (
                        <span className="ml-2 rounded-full border border-teal-deep px-2 py-0.5 align-middle text-xs font-semibold text-teal-deep">
                          Suggested
                        </span>
                      )}
                    </span>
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

      {/* Help me choose: the questions the recommendation needs come first, right under the choice */}
      {helping && concerns}

      <Notices notices={notices} />

      {/* 3. The estimate sits directly under the service choice (phones; desktop has a side column) */}
      {chosen ? estimateSlot : null}
      {chosen && quoteContent.photoHint.trim() && (
        <p className="text-sm text-muted-ink" data-testid="photo-hint">
          {quoteContent.photoHint}
        </p>
      )}

      {/* 4. Not chosen yet: what needs attention (required) sits before the choice is made */}
      {!helping && !known && concerns}

      {/* A chosen service that is focused on one area while the customer mentioned the other: explain, never switch */}
      {gap && (
        <p
          data-testid="coverage-note"
          className="flex gap-2.5 rounded-md border border-line-light bg-stone p-3 text-[0.95rem] text-ink"
        >
          <Info className="mt-0.5 size-5 shrink-0 text-teal-deep" aria-hidden="true" />
          <span>{gap}</span>
        </p>
      )}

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

      {/* 6. Optional notes for Bob: folded away once a service is chosen (see `more`). */}
      {known ? (
        more
      ) : (
        <>
          {condition}
          {interests}
        </>
      )}
    </div>
  );
}
