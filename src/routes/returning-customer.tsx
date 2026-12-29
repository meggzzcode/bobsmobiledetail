import { useEffect, useRef, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { visitSource } from "@/shared/source";
import { pageHead } from "@/components/site/seo";
import { btn } from "@/components/site/btn";
import { RequestSent, type SentRequest } from "@/components/site/RequestSent";
import { DEMO_MODE } from "@/config/demo";
import { pricingConfig } from "@/content";
import { getTurnstileToken } from "@/features/scheduling/turnstile";
import { formatLocalDateLong } from "@/features/scheduling";
import { getPublicPlan, getPublicVisit, lookupReturning, sendReturning } from "@/features/members";
import type { LookupMatchDto, PublicPlanDto } from "@/shared/plans";
import {
  applicableExtras,
  extraPriceFor,
  formatCents,
  priceFor,
  travelRuleText,
  type PricingExtra,
  type PricingService,
} from "@/shared/pricing";

export const Route = createFileRoute("/returning-customer")({
  head: () =>
    pageHead(
      "Returning customer",
      "Already had a detail with Bob? Ask for your next visit.",
      "/returning-customer",
    ),
  component: ReturningPage,
});

const VEHICLES = [
  ["car", "Car"],
  ["suv", "SUV"],
  ["truck", "Truck"],
  ["large-suv", "Large SUV"],
] as const;

const field =
  "mt-1.5 block min-h-[3.25rem] w-full rounded-xl border border-input bg-white px-3.5 text-base text-ink";
const label = "block font-semibold text-ink";
const heading = "text-xl font-bold text-ink";
const choice = (on: boolean) =>
  `flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border-2 px-3 py-2 transition-colors duration-[var(--motion-fast)] ${on ? "border-teal-deep bg-teal-deep/10" : "border-line-light bg-white"}`;
const dot = "size-5 shrink-0 accent-[var(--teal-deep)]";
const WINDOWS = [
  ["flexible", "Any time"],
  ["morning", "Morning"],
  ["afternoon", "Afternoon"],
  ["late-afternoon", "Late afternoon"],
] as const;

/** Today in Georgia (YYYY-MM-DD): a day already gone cannot be asked for. */
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
type Errors = Partial<
  Record<"vehicle" | "service" | "name" | "phone" | "location" | "form", string>
>;
const invalid = (errors: Errors, key: keyof Errors) =>
  errors[key] ? { "aria-invalid": true, "aria-describedby": `err-${key}` } : {};
const problem = (errors: Errors, key: keyof Errors) =>
  errors[key] && (
    <span id={`err-${key}`} className="mt-1 block font-semibold text-destructive">
      {errors[key]}
    </span>
  );

const services = pricingConfig.services
  .filter((s) => s.visible && s.available)
  .sort((a, b) => a.order - b.order);

function priceText(s: PricingService, vehicle: string) {
  const p = priceFor(s, vehicle, { showPrices: pricingConfig.showPrices });
  if (p.state === "priced") return formatCents(p.cents);
  return p.state === "unavailable" ? "Not for this vehicle" : "Bob will price it";
}

function totalFor(s: PricingService, extras: PricingExtra[], vehicle: string) {
  const base = priceFor(s, vehicle, { showPrices: pricingConfig.showPrices });
  const added = extras.map((x) => extraPriceFor(x, vehicle));
  if (base.state !== "priced" || added.some((c) => c === null)) return null;
  return base.cents + added.reduce<number>((a, c) => a + (c ?? 0), 0);
}

function ReturningPage() {
  const [state, setState] = useState<"form" | "sending" | "sent">("form");
  const [sent, setSent] = useState<SentRequest | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [link, setLink] = useState<"none" | "loading" | "bad">("none");
  const [repeating, setRepeating] = useState(false);
  const [dropped, setDropped] = useState<string[]>([]);
  const [jumps, setJumps] = useState(0);
  const [token, setToken] = useState("");
  const [member, setMember] = useState<PublicPlanDto | null>(null);
  /** What the phone + name lookup matched (null = nothing matched yet). */
  const [found, setFound] = useState<LookupMatchDto | null>(null);
  const [ask, setAsk] = useState({ phone: "", firstName: "", lastName: "" });
  const [lookup, setLookup] = useState({ busy: false, message: "" });
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [extras, setExtras] = useState<string[]>([]);
  const [location, setLocation] = useState("");
  const submissionId = useRef("");

  useEffect(() => {
    const k = new URLSearchParams(window.location.hash.slice(1)).get("k") ?? "";
    if (k) {
      setLink("loading");
      getPublicPlan(k).then(
        (p) => {
          setMember(p);
          setToken(k);
          // Never guess a member's vehicle: the price on the card depends on it.
          if (p.last) setVehicle(p.last.vehicle);
          setLink("none");
        },
        // Not a plan link: it may be the link on a visit receipt.
        () =>
          getPublicVisit(k).then(
            (v) => {
              setMember({
                firstName: v.firstName,
                plan: "",
                visitsPerMonth: 0,
                visitsLeft: 0,
                next: null,
                paused: false,
                last: { service: v.service, date: v.date, ...v.again },
              });
              setToken(k);
              setVehicle(v.again.vehicle);
              setLink("none");
            },
            () => setLink("bad"),
          ),
      );
    }
  }, []);

  // After "Request this again": the extras and estimate are on the page by now, so the jump lands right.
  useEffect(() => {
    if (!jumps) return;
    const when = document.getElementById("when");
    when?.scrollIntoView({ behavior: "smooth" });
    when?.focus({ preventScroll: true });
  }, [jumps]);

  // "Last time": Bob's record behind a member's private link, else what the lookup matched.
  const record = member?.last ?? found?.last;
  const recorded = record?.service;
  // A service Bob has since hidden or paused is not offered again from "last time".
  const switchedOff =
    !!recorded &&
    pricingConfig.services.some(
      (s) => s.name.toLowerCase() === recorded.toLowerCase() && !(s.visible && s.available),
    );
  const lastName = switchedOff ? undefined : recorded;
  const lastService = switchedOff
    ? undefined
    : services.find((s) => s.name.toLowerCase() === lastName?.toLowerCase());
  const lastTitle = lastName ?? lastService?.name;
  // Add-ons since switched off or removed are dropped: one switch takes them away here too.
  const lastIds = (record?.extraIds ?? []).filter((id) =>
    pricingConfig.extras.some((x) => x.id === id && x.active),
  );
  const lastAddOns = lastService
    ? applicableExtras(pricingConfig, lastService).filter((x) => lastIds.includes(x.id))
    : [];
  // Always today's price, never what was paid before.
  const lastToday = lastService ? totalFor(lastService, lastAddOns, vehicle) : null;

  const service = services.find((s) => s.id === serviceId);
  const offered = service ? applicableExtras(pricingConfig, service) : [];
  const chosen = offered.filter((e) => extras.includes(e.id));
  // Work from last time that is not a current tick box: Bob's own extra line, and add-ons that do not go with
  // that service. It goes to Bob in words, and he prices it.
  const unlisted = [
    ...lastIds
      .filter((id) => !lastAddOns.some((x) => x.id === id))
      .map((id) => pricingConfig.extras.find((x) => x.id === id)!.name),
    ...(member?.last?.also ? [member.last.also] : []),
  ];
  const carried = repeating ? unlisted.filter((text) => !dropped.includes(text)) : [];
  const total = service && !carried.length ? totalFor(service, chosen, vehicle) : null;

  function again() {
    setServiceId(lastService?.id ?? "last");
    setExtras(lastAddOns.map((x) => x.id));
    setRepeating(true);
    setDropped([]);
    setErrors({});
    setJumps((n) => n + 1);
  }

  function choose(id: string) {
    setServiceId(id);
    setExtras([]);
    setRepeating(false);
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? "").trim();
    const want = service?.name ?? (serviceId === "last" ? (lastName ?? "") : "");
    const bad: Errors = {
      ...(vehicle ? {} : { vehicle: "Choose your vehicle." }),
      ...(want ? {} : { service: "Choose a service." }),
      ...(!token && !name.trim() ? { name: "Enter your name." } : {}),
      ...(!token && phone.replace(/\D/g, "").length < 10
        ? { phone: "Enter a 10-digit phone number." }
        : {}),
      ...(get("location").length < 5 ? { location: "Enter the service address or ZIP code." } : {}),
    };
    setErrors(bad);
    const first = Object.keys(bad)[0];
    if (first) {
      document.querySelector<HTMLElement>(`[data-field="${first}"]`)?.focus();
      return;
    }
    setState("sending");
    submissionId.current ||= crypto.randomUUID();
    const added = [...chosen.map((x) => x.name), ...carried];
    try {
      await sendReturning({
        turnstileToken: await getTurnstileToken(),
        submissionId: submissionId.current,
        planToken: token,
        name: token ? "" : name.trim(),
        phone: token ? "" : phone.trim(),
        want,
        serviceId: service?.id ?? "",
        extraIds: chosen.map((x) => x.id),
        vehicle,
        date: get("date"),
        window: get("window"),
        location: get("location"),
        source: visitSource(),
        note: [added.length && `Extras: ${added.join(", ")}.`, get("note")]
          .filter(Boolean)
          .join(" "),
      });
      setSent({
        firstName: (member?.firstName || name.trim().split(" ")[0]) ?? "",
        service: want,
        addOns: added,
        vehicle: VEHICLES.find(([id]) => id === vehicle)?.[1] ?? "Not sure",
        date: get("date"),
        window: WINDOWS.find(([id]) => id === get("window"))?.[1] ?? "Any time",
        totalCents: total,
      });
      setState("sent");
      window.scrollTo(0, 0);
    } catch (err) {
      setErrors({ form: (err as Error).message });
      setState("form");
    }
  }

  async function find(e: FormEvent) {
    e.preventDefault();
    const firstName = ask.firstName.trim();
    const last = ask.lastName.trim();
    if (ask.phone.replace(/\D/g, "").length < 10 || !firstName || !last) {
      setLookup({ busy: false, message: "Enter your 10-digit phone number, first and last name." });
      return;
    }
    setLookup({ busy: true, message: "" });
    try {
      const match = await lookupReturning({
        turnstileToken: await getTurnstileToken(),
        phone: ask.phone.trim(),
        firstName,
        lastName: last,
      });
      if (match) {
        setFound(match);
        setName(`${firstName} ${last}`);
        setPhone(ask.phone.trim());
        // "" means the type was not recorded: ask, rather than show a car's price.
        if (match.last) setVehicle(match.last.vehicle);
      }
      setLookup({
        busy: false,
        message: match
          ? ""
          : "We couldn’t match that. Check the spelling and number, or just choose below.",
      });
    } catch (err) {
      setLookup({ busy: false, message: (err as Error).message });
    }
  }

  const who = member?.firstName || found?.firstName || "";

  return (
    <>
      <section className="on-dark under-header ink-glow text-white">
        <div className="wrap max-w-xl pt-9 pb-9 sm:pt-16 sm:pb-14">
          <p className="eyebrow text-teal">Returning customer</p>
          <h1 className="h-display mt-3 text-[3rem] sm:text-[4.5rem]">
            {who ? `Welcome back, ${who}.` : "Welcome back."}
          </h1>
          {lastTitle && state !== "sent" && !DEMO_MODE && link !== "loading" && (
            <div className="step-in mt-4 rounded-3xl bg-white p-5 text-ink shadow-lift">
              <p className="text-sm text-muted-ink">
                {member?.last
                  ? formatLocalDateLong(member.last.date)
                  : "From your records with Bob"}
              </p>
              <p className="mt-1 text-xl font-bold">
                Last time:{" "}
                {[
                  lastTitle,
                  VEHICLES.find(([id]) => id === vehicle)?.[1],
                  ...lastAddOns.map((x) => x.name),
                  member?.last?.also,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
              <p className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3 border-t border-line-light pt-3">
                <span className="text-sm text-muted-ink">Today’s price</span>
                <span className="text-2xl font-bold">
                  {lastToday === null || unlisted.length
                    ? "Bob will price it"
                    : formatCents(lastToday)}
                </span>
              </p>
              <button type="button" onClick={again} className={`${btn()} mt-3 w-full`}>
                {repeating ? "Added below ✓" : "Book it again"}
              </button>
            </div>
          )}
          {!DEMO_MODE && !found && !token && link !== "loading" && state !== "sent" && (
            <form
              onSubmit={find}
              noValidate
              aria-label="Find my last visit"
              className="mt-4 space-y-3 rounded-3xl bg-white p-4 text-ink shadow-lift"
            >
              {(
                [
                  ["phone", "Phone number", "tel", "tel"],
                  ["firstName", "First name", "text", "given-name"],
                  ["lastName", "Last name", "text", "family-name"],
                ] as const
              ).map(([key, text, type, auto]) => (
                <label key={key} className={label}>
                  {text}
                  <input
                    type={type}
                    autoComplete={auto}
                    maxLength={key === "phone" ? 30 : 60}
                    value={ask[key]}
                    onChange={(e) => setAsk({ ...ask, [key]: e.target.value })}
                    className={field}
                  />
                </label>
              ))}
              <button type="submit" disabled={lookup.busy} className={`${btn()} w-full`}>
                {lookup.busy ? "Looking…" : "Find my last visit"}
              </button>
              {lookup.message && (
                <p role="status" className="font-semibold text-ink">
                  {lookup.message}
                </p>
              )}
            </form>
          )}
          {!lastTitle && (
            <>
              <p className="mt-3 text-lg text-white">Good to have you again.</p>
              <p className="mt-1 text-mist">
                Pick what you need. Bob texts you to lock in the time, and you’re not booked until
                he does.
              </p>
            </>
          )}
        </div>
      </section>
      <section className="bg-paper pb-12 pt-5">
        <div className="wrap max-w-xl">
          {sent && state === "sent" ? (
            <RequestSent data={sent} />
          ) : DEMO_MODE ? (
            <p className="rounded-lg border border-line-light bg-white p-5 text-slate">
              Requests are switched off in this demonstration.
            </p>
          ) : link === "loading" ? (
            <p role="status" className="text-slate">
              Loading your plan…
            </p>
          ) : (
            <form onSubmit={submit} noValidate className="space-y-6">
              {link === "bad" && (
                <p role="status" className="rounded-lg bg-stone p-3 text-ink">
                  That private link is not active. You can still send a request below.
                </p>
              )}
              <label className={label}>
                Your vehicle
                <select
                  value={vehicle}
                  onChange={(e) => setVehicle(e.target.value)}
                  className={field}
                  data-field="vehicle"
                  {...invalid(errors, "vehicle")}
                >
                  {!vehicle && <option value="">Choose your vehicle</option>}
                  {VEHICLES.map(([id, text]) => (
                    <option key={id} value={id}>
                      {text}
                    </option>
                  ))}
                </select>
                {problem(errors, "vehicle")}
              </label>
              <fieldset className="min-w-0 space-y-2">
                <legend className={heading}>{lastTitle ? "Or choose" : "Choose a service"}</legend>
                {problem(errors, "service")}
                {serviceId === "last" && (
                  <label className={choice(true)}>
                    <input className={dot} type="radio" name="service" checked readOnly />
                    <span className="flex-1 font-semibold text-ink">
                      Same as last time: {lastName}
                    </span>
                    <span className="text-right text-ink">Bob will price it</span>
                  </label>
                )}
                {services.map((s) => (
                  <label key={s.id} className={choice(serviceId === s.id)}>
                    <input
                      className={dot}
                      type="radio"
                      name="service"
                      checked={serviceId === s.id}
                      onChange={() => choose(s.id)}
                      data-field="service"
                      {...invalid(errors, "service")}
                    />
                    <span className="min-w-0 flex-1 font-semibold text-ink">{s.name}</span>
                    <span className="shrink-0 text-right text-ink">{priceText(s, vehicle)}</span>
                  </label>
                ))}
              </fieldset>

              {offered.length > 0 && (
                <fieldset className="min-w-0 space-y-2">
                  <legend className={heading}>Add extras</legend>
                  {offered.map((x) => {
                    const cents = pricingConfig.showPrices ? extraPriceFor(x, vehicle) : null;
                    return (
                      <label key={x.id} className={choice(extras.includes(x.id))}>
                        <input
                          className={dot}
                          type="checkbox"
                          checked={extras.includes(x.id)}
                          onChange={(e) =>
                            setExtras(
                              e.target.checked
                                ? [...extras, x.id]
                                : extras.filter((id) => id !== x.id),
                            )
                          }
                        />
                        <span className="flex-1 text-ink">{x.name}</span>
                        <span className="shrink-0 text-ink">
                          {cents === null ? "Bob will price it" : `+ ${formatCents(cents)}`}
                        </span>
                      </label>
                    );
                  })}
                </fieldset>
              )}

              {repeating && unlisted.length > 0 && (
                <fieldset className="min-w-0 space-y-2">
                  <legend className={heading}>Also from last time</legend>
                  {unlisted.map((text) => (
                    <label key={text} className={choice(!dropped.includes(text))}>
                      <input
                        className={dot}
                        type="checkbox"
                        checked={!dropped.includes(text)}
                        onChange={(e) =>
                          setDropped(
                            e.target.checked
                              ? dropped.filter((d) => d !== text)
                              : [...dropped, text],
                          )
                        }
                      />
                      <span className="min-w-0 flex-1 text-ink">{text}</span>
                      <span className="text-ink">Bob will price it</span>
                    </label>
                  ))}
                </fieldset>
              )}

              {total !== null && (
                <p
                  key={total}
                  className="settle-tint flex flex-wrap justify-between gap-x-3 rounded-lg bg-stone p-3 text-lg font-bold text-ink"
                >
                  <span>Estimate{pricingConfig.sample ? " (preview prices)" : ""}</span>
                  <span>{formatCents(total)}</span>
                </p>
              )}

              <fieldset
                id="when"
                tabIndex={-1}
                className="min-w-0 scroll-mt-24 space-y-3 outline-none"
              >
                <legend className={heading}>When works?</legend>
                <div className="grid grid-cols-2 gap-3">
                  <label className={label}>
                    Day
                    <input name="date" type="date" min={today()} className={field} />
                  </label>
                  <label className={label}>
                    Time of day
                    <select name="window" className={field}>
                      {WINDOWS.map(([id, text]) => (
                        <option key={id} value={id}>
                          {text}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {!token && (
                  <>
                    <label className={label}>
                      Your name
                      <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        autoComplete="name"
                        maxLength={60}
                        className={field}
                        data-field="name"
                        {...invalid(errors, "name")}
                      />
                      {problem(errors, "name")}
                    </label>
                    <label className={label}>
                      Phone number
                      <input
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        type="tel"
                        autoComplete="tel"
                        maxLength={30}
                        className={field}
                        data-field="phone"
                        {...invalid(errors, "phone")}
                      />
                      {problem(errors, "phone")}
                    </label>
                    <p className="text-sm text-muted-ink">
                      Bob may text about your booking and an occasional follow-up. Reply STOP to
                      end.
                    </p>
                  </>
                )}
                <label className={label}>
                  Service address or ZIP
                  <input
                    name="location"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    autoComplete="street-address"
                    maxLength={120}
                    className={field}
                    data-field="location"
                    {...invalid(errors, "location")}
                  />
                  {problem(errors, "location")}
                </label>
                <label className={label}>
                  Anything new? <span className="font-normal text-muted-ink">(optional)</span>
                  <textarea name="note" maxLength={300} rows={2} className={`${field} py-2`} />
                </label>
              </fieldset>

              {Object.keys(errors).length > 0 && (
                <p role="alert" className="font-semibold text-destructive">
                  {errors.form ?? "Please check the marked fields."}
                </p>
              )}
              <button
                type="submit"
                disabled={state === "sending"}
                className={`${btn({ variant: "primary", size: "lg" })} w-full`}
              >
                {state === "sending" ? "Sending…" : "Request visit"}
              </button>
              <p className="text-center text-sm text-muted-ink">{travelRuleText(pricingConfig)}</p>
              <p className="text-center text-sm text-muted-ink">
                <Link to="/book/" className="font-semibold underline underline-offset-4">
                  New here? Book your detail
                </Link>
              </p>
            </form>
          )}
        </div>
      </section>
    </>
  );
}
