import { useEffect, useRef, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { pageHead } from "@/components/site/seo";
import { btn } from "@/components/site/btn";
import { RequestSent, type SentRequest } from "@/components/site/RequestSent";
import { DEMO_MODE } from "@/config/demo";
import { pricingConfig } from "@/content";
import { getTurnstileToken } from "@/features/scheduling/turnstile";
import { formatLocalDateLong } from "@/features/scheduling";
import { getPublicPlan, sendReturning } from "@/features/members";
import { readRemembered, writeRemembered, type Remembered } from "@/lib/remembered";
import type { PublicPlanDto } from "@/shared/plans";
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
  "mt-1.5 block min-h-12 w-full rounded-md border border-input bg-white px-3 text-base text-ink";
const label = "block font-semibold text-ink";
const heading = "text-xl font-bold text-ink";
const choice = (on: boolean) =>
  `flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border-2 px-3 py-2 transition-colors duration-[var(--motion-fast)] ${on ? "border-teal-deep bg-teal-deep/10" : "border-line-light bg-white"}`;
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
type Errors = Partial<Record<"service" | "name" | "phone" | "form", string>>;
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
  return p.state === "unavailable" ? "Not for this vehicle" : "Bob confirms price";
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
  const [saved, setSaved] = useState<Remembered | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [vehicle, setVehicle] = useState("car");
  const [serviceId, setServiceId] = useState("");
  const [extras, setExtras] = useState<string[]>([]);
  const [location, setLocation] = useState("");
  const [remember, setRemember] = useState(true);
  const submissionId = useRef("");

  useEffect(() => {
    const r = readRemembered();
    if (r) {
      setSaved(r);
      setName(r.name);
      setPhone(r.phone);
      // "" means they were not sure of the type: ask, rather than show a car's price.
      setVehicle(r.vehicle ?? "car");
      setLocation(r.location ?? "");
    }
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
        () => setLink("bad"),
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

  // "Last time": Bob's record behind a member's private link, else what this phone sent before.
  const recorded = member?.last?.service;
  // A service Bob has since hidden or paused is not offered again from "last time".
  const switchedOff =
    !!recorded &&
    pricingConfig.services.some(
      (s) => s.name.toLowerCase() === recorded.toLowerCase() && !(s.visible && s.available),
    );
  const lastName = switchedOff ? undefined : recorded;
  const lastService = switchedOff
    ? undefined
    : services.find((s) =>
        lastName ? s.name.toLowerCase() === lastName.toLowerCase() : s.id === saved?.serviceId,
      );
  const lastTitle = lastName ?? lastService?.name;
  // Add-ons since switched off or removed are dropped: one switch takes them away here too.
  const lastIds = (member ? (member.last?.extraIds ?? []) : (saved?.extras ?? [])).filter((id) =>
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
    const found: Errors = {
      ...(want ? {} : { service: "Choose a service." }),
      ...(!token && !name.trim() ? { name: "Enter your name." } : {}),
      ...(!token && phone.replace(/\D/g, "").length < 10
        ? { phone: "Enter a 10-digit phone number." }
        : {}),
    };
    setErrors(found);
    const first = Object.keys(found)[0];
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
        note: [added.length && `Extras: ${added.join(", ")}.`, get("note")]
          .filter(Boolean)
          .join(" "),
      });
      if (!token)
        writeRemembered(
          remember ? { name, phone, serviceId, vehicle, extras, location: get("location") } : null,
        );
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

  function forget() {
    writeRemembered(null);
    setSaved(null);
    setLocation("");
    setName("");
    setPhone("");
    setServiceId("");
    setExtras([]);
    setRepeating(false);
  }

  const who = member?.firstName || saved?.name.split(" ")[0] || "";

  return (
    <>
      <section className="on-dark border-b-4 border-teal bg-ink text-white">
        <div className="wrap max-w-xl py-7 sm:py-12">
          <p className="eyebrow text-teal">Returning customer</p>
          <h1 className="h-display mt-2 text-[2.4rem] sm:text-[3.25rem]">
            {who ? `Welcome back, ${who}.` : "Welcome back."}
          </h1>
          <p className="mt-3 text-lg text-white">Good to have you again.</p>
          <p className="mt-1 text-mist">
            Pick what you need. Bob texts you to lock in the time, and you’re not booked until he
            does.
          </p>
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
                >
                  {!vehicle && <option value="">Choose your vehicle</option>}
                  {VEHICLES.map(([id, text]) => (
                    <option key={id} value={id}>
                      {text}
                    </option>
                  ))}
                </select>
              </label>
              {lastTitle && (
                <div className="step-in overflow-hidden rounded-xl border-t-4 border-teal bg-ink p-5 text-white shadow-lift">
                  <p className="text-sm text-mist">
                    Last time
                    {member?.last ? ` · ${formatLocalDateLong(member.last.date)}` : ""}
                  </p>
                  <p className="h-display mt-1 text-3xl">{lastTitle}</p>
                  {(lastAddOns.length > 0 || member?.last?.also) && (
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {[
                        ...lastAddOns.map((x) => x.name),
                        ...(member?.last?.also ? [member.last.also] : []),
                      ].map((text) => (
                        <li key={text} className="rounded-full bg-white/10 px-3 py-1 text-sm">
                          + {text}
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3 border-t border-white/15 pt-3">
                    <span className="text-sm text-mist">
                      Today’s price
                      {vehicle ? ` · ${VEHICLES.find(([id]) => id === vehicle)?.[1]}` : ""}
                    </span>
                    <span className="text-2xl font-bold">
                      {lastToday === null || unlisted.length
                        ? "Bob confirms"
                        : formatCents(lastToday)}
                    </span>
                  </p>
                  <button
                    type="button"
                    onClick={again}
                    className={`${btn()} mt-3 w-full whitespace-normal`}
                  >
                    {repeating ? "Added below ✓" : "Request this again"}
                  </button>
                </div>
              )}

              <fieldset className="min-w-0 space-y-2">
                <legend className={heading}>{lastTitle ? "Or choose" : "Choose a service"}</legend>
                {problem(errors, "service")}
                {serviceId === "last" && (
                  <label className={choice(true)}>
                    <input className={dot} type="radio" name="service" checked readOnly />
                    <span className="flex-1 font-semibold text-ink">
                      Same as last time: {lastName}
                    </span>
                    <span className="text-right text-ink">Bob confirms price</span>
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
                          {cents === null ? "Bob confirms" : `+ ${formatCents(cents)}`}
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
                      <span className="text-ink">Bob confirms</span>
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
                    <label className="flex min-h-11 items-center gap-2 text-ink">
                      <input
                        type="checkbox"
                        checked={remember}
                        onChange={(e) => setRemember(e.target.checked)}
                      />
                      Remember me on this phone
                    </label>
                  </>
                )}
                <label className={label}>
                  Address or ZIP <span className="font-normal text-muted-ink">(optional)</span>
                  <input
                    name="location"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    autoComplete="street-address"
                    maxLength={120}
                    className={field}
                  />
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
                {saved && !token && (
                  <button type="button" onClick={forget} className="mr-4 underline">
                    Not you? Clear
                  </button>
                )}
                <Link to="/request-quote" className="font-semibold underline underline-offset-4">
                  New here? Book a cleaning
                </Link>
              </p>
            </form>
          )}
        </div>
      </section>
    </>
  );
}
