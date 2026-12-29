import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarPlus, Check, Lock, Save } from "lucide-react";
import { pricingConfig } from "@/content";
import { btn } from "@/components/site/btn";
import { areaField, field, labelCls } from "@/components/manager/schedule/Sheet";
import { centsToDollars, dollarsToCents } from "@/components/manager/schedule/time";
import { useOwnerQuote } from "@/features/manager/use-owner-quote";
import {
  TO_CONFIRM,
  mileageExample,
  mileagePolicyText,
  money,
  travelInEstimate,
  travelStatusText,
  estimateAmountText,
  isSubtotal,
} from "@/features/manager/quote-display";
import type { QuoteInquiry } from "@/features/manager/types";
import { QuoteApiError } from "@/features/quote/owner-quote";
import { prepareQuote } from "@/shared/quote-logic";
import {
  quoteDraftSchema,
  type OwnerQuoteDto,
  type OwnerQuoteView,
  type QuoteDraftInput,
} from "@/shared/quote";
import { mapsLink, travelMiles } from "@/features/manager/travel";
import { DEMO_MODE } from "@/config/demo";
import { QuoteMessage } from "./QuoteMessage";

/* ------------------------------------------------------------------------- form <-> draft */

export interface QuoteForm {
  serviceId: string;
  serviceName: string;
  serviceText: string;
  extras: { id: string; name: string; text: string }[];
  addLabel: string;
  addText: string;
  travelText: string;
  waived: boolean;
  milesText: string;
  override: boolean;
  overrideText: string;
  finalText: string;
  finalTouched: boolean;
  note: string;
}

const dollars = (c: number | null | undefined) => centsToDollars(c);

/** One-way miles for the customer's ZIP from zip-miles.json, or null when it is not listed. */
export function zipEstimate(
  i: Pick<QuoteInquiry, "zip" | "location">,
  zips: Record<string, number> | undefined,
): { zip: string; miles: number } | null {
  const zip = i.zip?.trim() || /\b(\d{5})(?:-\d{4})?\s*$/.exec(i.location)?.[1] || "";
  const miles = zips?.[zip];
  return miles === undefined ? null : { zip, miles };
}

/** Starting values: the saved quote, else the website snapshot (never invented numbers). */
export function initialForm(view: OwnerQuoteView, zipMiles: number | null = null): QuoteForm {
  const q = view.quote;
  const d = view.defaults;
  const web = view.website;
  const travel = q
    ? q.travel
    : web && (web.travel.status === "fee" || web.travel.status === "included")
      ? { cents: web.travel.cents, override: false, waived: false, mileage: null }
      : { cents: null, override: false, waived: false, mileage: null };
  const known = q ? q.finalCents !== null : false;
  return {
    serviceId: q ? q.service.id : d.serviceId,
    serviceName: q ? q.service.name : d.serviceName,
    serviceText: dollars(q ? q.service.cents : d.serviceCents),
    extras: (q ? q.extras : d.extras).map((e) => ({
      id: e.id,
      name: e.name,
      text: dollars(e.cents),
    })),
    addLabel: q?.additional?.label ?? "",
    addText: dollars(q?.additional?.cents),
    travelText: travel.mileage ? "" : dollars(travel.cents),
    waived: travel.waived,
    // No saved quote yet: the distance for the customer's ZIP, which Bob can change.
    milesText: travel.mileage
      ? String(travel.mileage.oneWayMiles)
      : !q && zipMiles !== null
        ? String(zipMiles)
        : "",
    override: travel.override && !!travel.mileage,
    overrideText: travel.override ? dollars(travel.cents) : "",
    finalText: q?.finalExplicit && known ? dollars(q.finalCents) : "",
    finalTouched: q?.finalExplicit === true,
    note: q?.customerNote ?? "",
  };
}

type Built = { ok: true; draft: QuoteDraftInput } | { ok: false; error: string };

/** Turns the form into the PUT body. Anything unparseable is an error here, never silently 0. */
export function toDraft(f: QuoteForm, expectedRevision: number, mileagePolicy: boolean): Built {
  const cents = (s: string): number | null | "bad" => dollarsToCents(s);
  const bad = (what: string): Built => ({
    ok: false,
    error: `${what}: enter dollars like 125 or 125.50, or leave it empty if you don't know yet.`,
  });
  const service = cents(f.serviceText);
  if (service === "bad") return bad("Service amount");
  const extras: QuoteDraftInput["extras"] = [];
  for (const e of f.extras) {
    const c = cents(e.text);
    if (c === "bad") return bad(e.name);
    extras.push({ id: e.id, name: e.name, cents: c });
  }
  let additional: QuoteDraftInput["additional"] = null;
  if (f.addLabel.trim() || f.addText.trim()) {
    const c = cents(f.addText);
    if (c === "bad") return bad("Additional work");
    if (!f.addLabel.trim())
      return { ok: false, error: "Name the additional work (for example, Headlight restoration)." };
    additional = { label: f.addLabel.trim(), cents: c };
  }
  const travel: QuoteDraftInput["travel"] = {};
  if (f.waived) travel.waived = true;
  else if (mileagePolicy && f.milesText.trim() !== "") {
    const miles = Number(f.milesText);
    if (!Number.isFinite(miles) || miles < 0 || miles > 5000)
      return { ok: false, error: "Enter the one-way driving distance in miles, like 25." };
    travel.mileage = { oneWayMiles: miles };
    if (f.override) {
      const c = cents(f.overrideText);
      if (c === "bad" || c === null)
        return { ok: false, error: "Enter the travel amount you want to charge instead." };
      travel.override = true;
      travel.cents = c;
    }
  } else if (f.travelText.trim() !== "") {
    const c = cents(f.travelText);
    if (c === "bad") return bad("Travel");
    travel.cents = c;
  }
  let finalCents: number | null = null;
  const explicit = f.finalTouched;
  if (explicit) {
    const c = cents(f.finalText);
    if (c === "bad") return bad("Quote amount");
    if (c === null)
      return { ok: false, error: "Enter the quote amount, or clear it to use the itemized total." };
    finalCents = c;
  }
  const draft = {
    serviceId: f.serviceId,
    serviceName: f.serviceName,
    serviceCents: service,
    extras,
    additional,
    travel,
    finalCents,
    finalExplicit: explicit,
    customerNote: f.note.trim(),
    expectedRevision,
  };
  const p = quoteDraftSchema.safeParse(draft);
  if (!p.success) return { ok: false, error: "Please check the amounts and try again." };
  return { ok: true, draft: p.data };
}

const UNKNOWN_LABEL = (u: string, f: QuoteForm) =>
  u === "service"
    ? "service amount"
    : u === "travel"
      ? "travel"
      : u === "additional"
        ? "additional work amount"
        : (f.extras.find((e) => `extra:${e.id}` === u)?.name ?? "an extra");

/* ------------------------------------------------------------------------------ component */

export function PrepareQuote({
  i,
  onArrange,
}: {
  i: QuoteInquiry;
  /** Opens the appointment sheet with this quote's agreed amount. */
  onArrange: (q: OwnerQuoteDto | null) => void;
}) {
  const oq = useOwnerQuote(i.id);
  if (oq.state === "loading")
    return (
      <p role="status" className="text-slate">
        Loading the quote…
      </p>
    );
  if (oq.state === "error" || !oq.view)
    return (
      <div role="alert" className="space-y-3">
        <p className="font-semibold text-destructive">We couldn't open the quote.</p>
        <button
          type="button"
          onClick={oq.reload}
          className={btn({ variant: "primary", size: "sm" })}
        >
          Try again
        </button>
      </div>
    );
  return <Editor i={i} oq={oq} view={oq.view} onArrange={onArrange} />;
}

function Editor({
  i,
  oq,
  view,
  onArrange,
}: {
  i: QuoteInquiry;
  oq: ReturnType<typeof useOwnerQuote>;
  view: OwnerQuoteView;
  onArrange: (q: OwnerQuoteDto | null) => void;
}) {
  const saved = view.quote;
  const web = view.website;
  const zipGuess =
    pricingConfig.travel.kind === "mileage" ? zipEstimate(i, pricingConfig.travel.zipMiles) : null;
  const [f, setF] = useState<QuoteForm>(() => initialForm(view, zipGuess?.miles ?? null));
  const [error, setError] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const [open, setOpen] = useState(!!saved && !saved.finalExplicit);
  // After a successful save the next step (tell the customer) is scrolled into view and announced, so on a short
  // phone the owner never has to hunt for it below the form.
  const nextRef = useRef<HTMLElement>(null);
  const [scrollNext, setScrollNext] = useState(false);
  useEffect(() => {
    const el = nextRef.current;
    if (!scrollNext || !el) return;
    setScrollNext(false);
    const calm =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView?.({ block: "start", behavior: calm ? "auto" : "smooth" });
    el.focus({ preventScroll: true });
  }, [scrollNext, saved?.updatedAt, saved?.revision]);
  // Miles from where Bob starts to the full address, filled in until he types his own.
  const destination =
    [i.street, i.city, i.street || i.city ? "GA" : "", i.zip].filter(Boolean).join(", ") ||
    i.location;
  const [start, setStart] = useState("");
  const [fromAddress, setFromAddress] = useState(false);
  const typedMiles = useRef(false);
  useEffect(() => {
    if (DEMO_MODE || pricingConfig.travel.kind !== "mileage" || destination.length < 5) return;
    let live = true;
    travelMiles(destination).then(
      (r) => {
        if (!live) return;
        setStart(r.start);
        if (r.miles === null || saved || typedMiles.current) return;
        setFromAddress(true);
        setF((p) => ({ ...p, milesText: String(r.miles) }));
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [destination]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = <K extends keyof QuoteForm>(k: K, v: QuoteForm[K]) => {
    if (k === "milesText") typedMiles.current = true;
    setF((p) => ({ ...p, [k]: v }));
    setSavedNote("");
  };
  const travelNote = travelInEstimate(web) ? "" : travelStatusText(web);
  const travelPolicy = pricingConfig.travel;
  const mileage = travelPolicy.kind === "mileage" ? travelPolicy : null;

  const built = useMemo(() => toDraft(f, saved?.revision ?? 0, !!mileage), [f, saved, mileage]);
  const prepared = useMemo(
    () => (built.ok ? prepareQuote(pricingConfig, built.draft, null) : null),
    [built],
  );
  const totals = prepared?.ok ? prepared.prepared.totals : null;
  const itemizedKnown = totals?.totalCents ?? null;
  const unresolved = totals && !totals.complete ? totals.unknown : [];
  const explicitAmount = f.finalTouched && built.ok ? built.draft.finalCents : null;
  // The amount the customer would be told, given what is typed right now.
  const effective = explicitAmount ?? itemizedKnown;
  const canTell = effective !== null;

  const miles = f.milesText.trim() === "" ? null : Number(f.milesText);
  const example =
    mileage && miles !== null && Number.isFinite(miles) && miles >= 0
      ? mileageExample({
          oneWayMiles: miles,
          policy: mileage,
          override:
            f.override && dollarsToCents(f.overrideText) !== "bad"
              ? (dollarsToCents(f.overrideText) as number | null)
              : null,
          waive: f.waived,
        })
      : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!built.ok) return setError(built.error);
    try {
      await oq.save(built.draft);
      setSavedNote(canTell ? "Price saved. Next step is below." : "Saved for later.");
      if (canTell) setScrollNext(true);
    } catch (err) {
      setError(
        err instanceof QuoteApiError && err.code === "conflict"
          ? "This quote was changed somewhere else. Close this and open it again to see the latest."
          : "That was not saved. Check your connection and try again.",
      );
    }
  };

  const showAmount = f.finalTouched
    ? f.finalText
    : itemizedKnown !== null
      ? dollars(itemizedKnown)
      : f.finalText;

  return (
    <div className="space-y-5" data-testid="prepare-quote">
      <section
        aria-label="This customer and what the website showed"
        className="space-y-1 rounded-md border border-line-light bg-white p-3.5 text-sm"
      >
        <p className="font-display text-[1.35rem] leading-tight font-bold text-ink">
          {i.name || "Customer"}
        </p>
        <p className="text-slate">
          {[
            [i.makeModel, i.vehicle].filter(Boolean).join(" · "),
            `Asked for: ${i.service || i.concern || "a service"}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p data-testid="website-estimate" className="flex items-start gap-2 text-ink">
          <Lock className="mt-0.5 size-4 shrink-0 text-muted-ink" aria-hidden="true" />
          <span>
            <span className="font-semibold">Website estimate (what the customer saw): </span>
            {web && web.pricesShown
              ? `${estimateAmountText(web)}${isSubtotal(web) ? " subtotal" : ""}`
              : "none shown"}
            {travelNote && <span data-testid="website-travel"> · {travelNote}</span>}
            <span className="block text-muted-ink">
              This never changes. Your price below is separate.
            </span>
          </span>
        </p>
      </section>

      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="space-y-1">
          <label htmlFor="pq-final" className={labelCls}>
            Your total price, in dollars
          </label>
          <input
            id="pq-final"
            className={field}
            inputMode="decimal"
            autoComplete="off"
            maxLength={10}
            value={showAmount}
            onChange={(e) => {
              const v = e.target.value;
              setF((p) => ({ ...p, finalText: v, finalTouched: v.trim() !== "" }));
              setSavedNote("");
            }}
            aria-describedby="pq-final-help"
          />
          <p id="pq-final-help" className="text-xs text-muted-ink">
            {f.finalTouched
              ? "This is your total price, including any travel or additional work."
              : itemizedKnown !== null
                ? saved && !saved.finalExplicit
                  ? "Your saved breakdown adds up to this. Type a different amount to replace it."
                  : "A suggestion from the website estimate and your price list. Change it to your price."
                : "Enter your total price, including any travel or additional work."}
          </p>
        </div>

        <details
          open={open}
          onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
          className="rounded-lg border border-line-light bg-white"
        >
          <summary className="flex min-h-12 cursor-pointer items-center px-4 py-2 font-semibold text-ink">
            Break the price down (optional)
          </summary>
          <div className="space-y-4 border-t border-line-light p-4">
            {view.defaults.serviceId === "" && !saved && (
              <div className="space-y-1">
                <label htmlFor="pq-service-pick" className={labelCls}>
                  Service you are quoting
                </label>
                <select
                  id="pq-service-pick"
                  className={field}
                  value={f.serviceId}
                  onChange={(e) => {
                    const svc = pricingConfig.services.find((s) => s.id === e.target.value);
                    setF((p) => ({
                      ...p,
                      serviceId: svc?.id ?? "",
                      serviceName: svc?.name ?? "",
                    }));
                    setSavedNote("");
                  }}
                >
                  <option value="">Choose a service</option>
                  {pricingConfig.services
                    .filter((s) => s.visible && s.available)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </div>
            )}
            <Money
              id="pq-service"
              label={f.serviceName ? `Service: ${f.serviceName}` : "Service amount"}
              value={f.serviceText}
              onChange={(v) => set("serviceText", v)}
              hint={f.serviceText.trim() === "" ? "Not decided yet" : ""}
            />
            {f.extras.map((e, n) => (
              <Money
                key={e.id}
                id={`pq-extra-${n}`}
                label={`Extra: ${e.name}`}
                value={e.text}
                onChange={(v) =>
                  set(
                    "extras",
                    f.extras.map((x, k) => (k === n ? { ...x, text: v } : x)),
                  )
                }
                hint={e.text.trim() === "" ? "To be confirmed" : ""}
              />
            ))}
            <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
              <div className="space-y-1">
                <label htmlFor="pq-add-label" className={labelCls}>
                  Additional work <span className="font-normal text-muted-ink">(optional)</span>
                </label>
                <input
                  id="pq-add-label"
                  className={field}
                  maxLength={120}
                  autoComplete="off"
                  placeholder="What is it?"
                  value={f.addLabel}
                  onChange={(e) => set("addLabel", e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="pq-add-amt" className={labelCls}>
                  Amount ($)
                </label>
                <input
                  id="pq-add-amt"
                  className={field}
                  inputMode="decimal"
                  maxLength={10}
                  value={f.addText}
                  onChange={(e) => set("addText", e.target.value)}
                />
              </div>
            </div>

            <fieldset className="space-y-3 rounded-md border border-line-light p-3.5">
              <legend className="px-1 text-sm font-semibold text-ink">Travel</legend>
              {mileage ? (
                <>
                  <p className="text-sm text-slate" data-testid="mileage-policy">
                    Your travel policy: {mileagePolicyText(mileage)}
                  </p>
                  <div className="space-y-1">
                    <label htmlFor="pq-miles" className={labelCls}>
                      Driving distance, one way (miles)
                    </label>
                    <input
                      id="pq-miles"
                      className={field}
                      inputMode="decimal"
                      autoComplete="off"
                      maxLength={6}
                      disabled={f.waived}
                      value={f.milesText}
                      onChange={(e) => set("milesText", e.target.value)}
                    />
                  </div>
                  {!saved && fromAddress ? (
                    <p className="text-sm text-slate" data-testid="address-miles-note">
                      Estimated from the address. Change the distance if it is different.
                    </p>
                  ) : (
                    !saved &&
                    zipGuess && (
                      <p className="text-sm text-slate" data-testid="zip-miles-note">
                        Estimated from ZIP {zipGuess.zip}. Change the distance if it is different.
                      </p>
                    )
                  )}
                  {destination && (
                    <a
                      href={mapsLink(start, destination)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
                    >
                      Check miles in Maps
                    </a>
                  )}
                  {example && (
                    <p
                      role="status"
                      data-testid="mileage-example"
                      className="rounded-md border-l-4 border-teal-deep bg-stone p-3 text-sm text-ink"
                    >
                      {example.text}
                    </p>
                  )}
                  <Check2
                    id="pq-override"
                    checked={f.override}
                    disabled={f.waived}
                    onChange={(v) => set("override", v)}
                    label="Charge a different travel amount"
                  />
                  {f.override && !f.waived && (
                    <Money
                      id="pq-override-amt"
                      label="Travel amount instead"
                      value={f.overrideText}
                      onChange={(v) => set("overrideText", v)}
                      hint=""
                    />
                  )}
                </>
              ) : (
                <>
                  <p className="text-sm text-slate">
                    {travelPolicy.kind === "included"
                      ? "Your travel policy: travel is included."
                      : travelPolicy.kind === "flat"
                        ? "Your travel policy: one flat travel fee."
                        : travelPolicy.kind === "zip"
                          ? "Your travel policy: fee by ZIP code zone."
                          : "Your travel policy: confirm travel with each customer."}
                  </p>
                  <Money
                    id="pq-travel"
                    label="Travel amount"
                    value={f.travelText}
                    onChange={(v) => set("travelText", v)}
                    hint={
                      f.travelText.trim() === "" && travelPolicy.kind !== "included" && !f.waived
                        ? "Not decided yet"
                        : travelPolicy.kind === "included" && f.travelText.trim() === ""
                          ? "Included ($0)"
                          : ""
                    }
                    disabled={f.waived}
                  />
                </>
              )}
              <Check2
                id="pq-waive"
                checked={f.waived}
                onChange={(v) => set("waived", v)}
                label="Waive the travel charge"
              />
            </fieldset>

            <div className="space-y-1">
              <label htmlFor="pq-note" className={labelCls}>
                Short note for the customer{" "}
                <span className="font-normal text-muted-ink">(optional)</span>
              </label>
              <textarea
                id="pq-note"
                rows={2}
                maxLength={300}
                className={areaField}
                value={f.note}
                onChange={(e) => set("note", e.target.value)}
              />
            </div>

            <p data-testid="itemized-total" className="text-sm text-ink" aria-live="polite">
              {itemizedKnown !== null ? (
                explicitAmount !== null && explicitAmount !== itemizedKnown ? (
                  <>
                    These items add up to <strong>{money(itemizedKnown)}</strong>, but you are
                    charging <strong>{money(explicitAmount)}</strong>. The customer is told{" "}
                    {money(explicitAmount)}; the breakdown is only for your own reference.
                  </>
                ) : (
                  <>
                    Itemized total: <strong>{money(itemizedKnown)}</strong>
                  </>
                )
              ) : unresolved.length ? (
                <>
                  Itemized total: not ready. Still to decide:{" "}
                  {unresolved.map((u) => UNKNOWN_LABEL(u, f)).join(", ")}.
                </>
              ) : null}
            </p>
          </div>
        </details>

        {!canTell && (
          <p
            data-testid="incomplete-help"
            className="rounded-md border-l-4 border-pink-deep bg-white p-3 text-sm text-ink"
          >
            {unresolved.length
              ? `Type your total above, or open the breakdown and fill in: ${unresolved.map((u) => UNKNOWN_LABEL(u, f)).join(", ")}. `
              : ""}
            You can also save for later without a price. An unknown amount is never counted as $0.
          </p>
        )}

        {error && (
          <p role="alert" className="font-semibold text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={oq.saving}
            data-testid="save-quote"
            className={btn({ variant: "primary", size: "lg", className: "min-w-[12rem] flex-1" })}
          >
            <Save className="size-5" aria-hidden="true" />
            {oq.saving ? "Saving…" : canTell ? "Save price" : "Save for later"}
          </button>
          <span role="status" aria-live="polite" className="text-sm text-muted-ink">
            {savedNote}
          </span>
        </div>
        {saved?.status === "communicated" && (
          <p className="text-xs text-muted-ink">
            You already told the customer {money(saved.finalCents)}. Saving a new price starts a new
            one to send; the amount you told them stays in the history below.
          </p>
        )}
      </form>

      {saved && saved.finalCents !== null && (
        <QuoteMessage ref={nextRef} i={i} quote={saved} oq={oq} />
      )}

      {saved && saved.history.length > 0 && (
        <section aria-labelledby="pq-hist" className="space-y-1" data-testid="quote-history">
          <h3 id="pq-hist" className="text-sm font-semibold text-ink">
            Prices you told the customer
          </h3>
          <ul className="space-y-0.5 text-sm text-slate">
            {[...saved.history].reverse().map((h, n) => (
              <li key={h.revision}>
                {money(h.finalCents)} on{" "}
                {new Date(h.communicatedAt).toLocaleDateString("en-US", {
                  timeZone: "America/New_York",
                  month: "short",
                  day: "numeric",
                })}
                {n === 0 && saved.status === "communicated" ? " (current)" : ""}
                {n === 0 && saved.status === "draft" ? " (last told)" : ""}
              </li>
            ))}
          </ul>
        </section>
      )}

      {saved?.status === "communicated" && (
        <button
          type="button"
          data-testid="arrange-from-quote"
          onClick={() => onArrange(saved)}
          className={btn({ variant: "outlineLight", size: "lg", className: "w-full" })}
        >
          <CalendarPlus className="size-5" aria-hidden="true" /> Arrange appointment
        </button>
      )}
      {saved?.status === "communicated" && (
        <p
          role="status"
          ref={bringIntoView}
          className="flex items-center gap-2 text-sm font-semibold text-teal-deep"
        >
          <Check className="size-4" aria-hidden="true" /> Recorded: you told the customer this
          price.
        </p>
      )}
    </div>
  );
}

/** Stable ref callback: brings a freshly shown confirmation into view once, not on every re-render. */
function bringIntoView(el: HTMLElement | null) {
  el?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
}

function Money({
  id,
  label,
  value,
  onChange,
  hint,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint: string;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className={labelCls}>
        {label} ($)
      </label>
      <input
        id={id}
        className={field}
        inputMode="decimal"
        autoComplete="off"
        maxLength={10}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {hint && <p className="text-xs text-muted-ink">{hint}</p>}
    </div>
  );
}

function Check2({
  id,
  checked,
  onChange,
  label,
  disabled,
}: {
  id: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <label
      htmlFor={id}
      className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-ink"
    >
      <input
        id={id}
        type="checkbox"
        className="size-5 accent-[var(--color-teal-deep)]"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}
