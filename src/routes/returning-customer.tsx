import { useEffect, useRef, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { pageHead } from "@/components/site/seo";
import { btn } from "@/components/site/btn";
import { DEMO_MODE } from "@/config/demo";
import { pricingConfig } from "@/content";
import { getTurnstileToken } from "@/features/scheduling/turnstile";
import { formatLocalDateLong } from "@/features/scheduling";
import { getPublicPlan, sendReturning } from "@/features/members";
import type { PublicPlanDto } from "@/shared/plans";
import {
  applicableExtras,
  extraPriceFor,
  formatCents,
  priceFor,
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

/** Kept only in the customer's own browser, from what they typed: nothing is looked up by phone. */
interface Remembered {
  name: string;
  phone: string;
  serviceId: string;
  vehicle: string;
  extras: string[];
}
const KEY = "bmd-returning";
const read = (): Remembered | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null") as Remembered | null;
  } catch {
    return null;
  }
};

const field =
  "mt-1.5 block min-h-12 w-full rounded-md border border-input bg-white px-3 text-base text-ink";
const label = "block font-semibold text-ink";
const heading = "text-xl font-bold text-ink";
const choice = (on: boolean) =>
  `flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border-2 bg-white px-3 py-2 ${on ? "border-teal-deep" : "border-line-light"}`;

const services = pricingConfig.services
  .filter((s) => s.visible && s.available)
  .sort((a, b) => a.order - b.order);

function priceText(s: PricingService, vehicle: string) {
  const p = priceFor(s, vehicle, { showPrices: pricingConfig.showPrices });
  if (p.state === "priced") return formatCents(p.cents);
  return p.state === "unavailable" ? "Not for this vehicle" : "Bob confirms price";
}

function ReturningPage() {
  const [state, setState] = useState<"form" | "sending" | "sent">("form");
  const [error, setError] = useState("");
  const [token, setToken] = useState("");
  const [member, setMember] = useState<PublicPlanDto | null>(null);
  const [saved, setSaved] = useState<Remembered | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [vehicle, setVehicle] = useState("car");
  const [serviceId, setServiceId] = useState("");
  const [extras, setExtras] = useState<string[]>([]);
  const [remember, setRemember] = useState(true);
  const submissionId = useRef("");

  useEffect(() => {
    const r = read();
    if (r) {
      setSaved(r);
      setName(r.name);
      setPhone(r.phone);
      setVehicle(r.vehicle || "car");
    }
    const k = new URLSearchParams(window.location.search).get("k") ?? "";
    if (k)
      getPublicPlan(k).then(
        (p) => {
          setMember(p);
          setToken(k);
        },
        () => undefined,
      );
  }, []);

  // "Last time": Bob's record behind a member's private link, else what this phone sent before.
  const lastName = member?.last?.service;
  const lastService = services.find((s) =>
    lastName ? s.name.toLowerCase() === lastName.toLowerCase() : s.id === saved?.serviceId,
  );
  const lastTitle = lastName ?? lastService?.name;
  const lastPrice =
    member?.last?.amountCents != null
      ? `${formatCents(member.last.amountCents)} last time`
      : lastService
        ? priceText(lastService, vehicle)
        : "";

  const service = services.find((s) => s.id === serviceId);
  const offered = service ? applicableExtras(pricingConfig, service) : [];
  const chosen = offered.filter((e) => extras.includes(e.id));
  const base = service
    ? priceFor(service, vehicle, { showPrices: pricingConfig.showPrices })
    : null;
  const extraCents = chosen.map((e) => extraPriceFor(e, vehicle));
  const total =
    base?.state === "priced" && extraCents.every((c) => c !== null)
      ? base.cents + extraCents.reduce<number>((a, c) => a + (c ?? 0), 0)
      : null;

  function again() {
    if (lastService) {
      setServiceId(lastService.id);
      setExtras(member ? [] : (saved?.extras ?? []));
    } else setServiceId("last");
    document.getElementById("when")?.scrollIntoView({ behavior: "smooth" });
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? "").trim();
    const want = service?.name ?? (serviceId === "last" ? (lastName ?? "") : "");
    if (!want) return setError("Choose a service.");
    if (!token && (!name.trim() || phone.replace(/\D/g, "").length < 10))
      return setError("Enter your name and a 10-digit phone number.");
    setError("");
    setState("sending");
    submissionId.current ||= crypto.randomUUID();
    const added = chosen.map((x) => x.name).join(", ");
    try {
      await sendReturning({
        turnstileToken: await getTurnstileToken(),
        submissionId: submissionId.current,
        planToken: token,
        name: token ? "" : name.trim(),
        phone: token ? "" : phone.trim(),
        want,
        vehicle,
        date: get("date"),
        window: get("window"),
        note: [added && `Extras: ${added}.`, get("note")].filter(Boolean).join(" "),
      });
      if (!token) {
        if (remember)
          localStorage.setItem(
            KEY,
            JSON.stringify({ name, phone, serviceId, vehicle, extras } satisfies Remembered),
          );
        else localStorage.removeItem(KEY);
      }
      setState("sent");
      window.scrollTo(0, 0);
    } catch (err) {
      setError((err as Error).message);
      setState("form");
    }
  }

  function forget() {
    localStorage.removeItem(KEY);
    setSaved(null);
    setName("");
    setPhone("");
    setServiceId("");
    setExtras([]);
  }

  const who = member?.firstName || saved?.name.split(" ")[0] || "";

  return (
    <>
      <section className="border-b border-line-light bg-paper">
        <div className="wrap max-w-xl py-5 sm:py-10">
          <p className="eyebrow text-teal-deep">Returning customer</p>
          <h1 className="h-display mt-2 text-ink max-sm:text-[2.1rem]">
            {who ? `Welcome back, ${who}.` : "Welcome back."}
          </h1>
          <p className="mt-2 text-slate">Bob texts you to confirm. Nothing is booked until then.</p>
        </div>
      </section>
      <section className="bg-paper pb-12 pt-5">
        <div className="wrap max-w-xl">
          {state === "sent" ? (
            <div role="status" className="rounded-lg border border-line-light bg-white p-5">
              <p className="text-lg font-semibold text-ink">Request sent.</p>
              <p className="mt-2 text-slate">Bob will text you to confirm.</p>
              <Link to="/" className={`${btn({ variant: "outlineLight" })} mt-4`}>
                Back to home
              </Link>
            </div>
          ) : DEMO_MODE ? (
            <p className="rounded-lg border border-line-light bg-white p-5 text-slate">
              Requests are switched off in this demonstration.
            </p>
          ) : (
            <form onSubmit={submit} noValidate className="space-y-6">
              {lastTitle && (
                <div className="rounded-lg bg-ink p-4 text-white">
                  <p className="text-sm text-mist">
                    Last time
                    {member?.last ? ` · ${formatLocalDateLong(member.last.date)}` : ""}
                  </p>
                  <p className="text-2xl font-bold">{lastTitle}</p>
                  {lastPrice && <p className="text-lg">{lastPrice}</p>}
                  <button type="button" onClick={again} className={`${btn()} mt-3 w-full`}>
                    Request this again
                  </button>
                  {serviceId === "last" && <p className="mt-2 text-teal">Selected.</p>}
                </div>
              )}

              <fieldset className="space-y-2">
                <legend className={heading}>{lastTitle ? "Or choose" : "Choose a service"}</legend>
                <label className={label}>
                  Your vehicle
                  <select
                    value={vehicle}
                    onChange={(e) => setVehicle(e.target.value)}
                    className={field}
                  >
                    {VEHICLES.map(([id, text]) => (
                      <option key={id} value={id}>
                        {text}
                      </option>
                    ))}
                  </select>
                </label>
                {services.map((s) => (
                  <label key={s.id} className={choice(serviceId === s.id)}>
                    <input
                      type="radio"
                      name="service"
                      checked={serviceId === s.id}
                      onChange={() => {
                        setServiceId(s.id);
                        setExtras([]);
                      }}
                    />
                    <span className="flex-1 font-semibold text-ink">{s.name}</span>
                    <span className="shrink-0 text-right text-ink">{priceText(s, vehicle)}</span>
                  </label>
                ))}
              </fieldset>

              {offered.length > 0 && (
                <fieldset className="space-y-2">
                  <legend className={heading}>Add extras</legend>
                  {offered.map((x) => {
                    const cents = pricingConfig.showPrices ? extraPriceFor(x, vehicle) : null;
                    return (
                      <label key={x.id} className={choice(extras.includes(x.id))}>
                        <input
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

              {total !== null && (
                <p className="flex justify-between rounded-lg bg-stone p-3 text-lg font-bold text-ink">
                  <span>Estimate{pricingConfig.sample ? " (sample prices)" : ""}</span>
                  <span>{formatCents(total)}</span>
                </p>
              )}

              <fieldset id="when" className="scroll-mt-24 space-y-3">
                <legend className={heading}>When works?</legend>
                <div className="grid grid-cols-2 gap-3">
                  <label className={label}>
                    Day
                    <input name="date" type="date" className={field} />
                  </label>
                  <label className={label}>
                    Time of day
                    <select name="window" className={field}>
                      <option value="flexible">Any time</option>
                      <option value="morning">Morning</option>
                      <option value="afternoon">Afternoon</option>
                      <option value="late-afternoon">Late afternoon</option>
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
                      />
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
                      />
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
                  Anything new? <span className="font-normal text-muted-ink">(optional)</span>
                  <textarea name="note" maxLength={300} rows={2} className={`${field} py-2`} />
                </label>
              </fieldset>

              {error && (
                <p role="alert" className="font-semibold text-destructive">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={state === "sending"}
                className={`${btn({ variant: "primary", size: "lg" })} w-full`}
              >
                {state === "sending" ? "Sending…" : "Request visit"}
              </button>
              <p className="text-center text-sm text-muted-ink">
                {saved && !token && (
                  <button type="button" onClick={forget} className="mr-4 underline">
                    Not you? Clear
                  </button>
                )}
                <Link to="/request-quote" className="font-semibold underline underline-offset-4">
                  New here? Get a quote
                </Link>
              </p>
            </form>
          )}
        </div>
      </section>
    </>
  );
}
