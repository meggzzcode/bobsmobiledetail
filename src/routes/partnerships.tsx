import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Building2, Home, Briefcase, Check, ChevronDown, Mail, Phone } from "lucide-react";
import { business, partnerships } from "@/content";
import { validatePartner, type PartnerState } from "@/features/quote/message";
import { inquirySubmitter, newSubmissionId, toPartnerInput } from "@/features/inquiry/submit";
import { SubmitFailure } from "@/features/inquiry/SubmitFailure";
import {
  canRetry,
  fieldErrorsFrom,
  useRetryWait,
  type FailedOutcome,
} from "@/features/inquiry/errors";
import { Turnstile } from "@/components/site/Turnstile";
import { recordPartnerDemo } from "@/features/manager/from-website";
import { DEMO_MODE } from "@/config/demo";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { ContactAction } from "@/components/site/contact";
import { Photo } from "@/components/site/Photo";
import { SectionHead } from "@/components/site/Section";
import { FAQList } from "@/components/site/blocks";
import { pageHead } from "@/components/site/seo";

const FIELD_ORDER = ["name", "phone", "email", "org", "location"] as const;

export const Route = createFileRoute("/partnerships")({
  head: () =>
    pageHead(
      "Partnerships",
      "Bring convenient car care to your residents or employees with a single on-site detailing day. Tell Bob about your property and explore the options.",
      "/partnerships",
    ),
  component: PartnershipsPage,
});

const ICONS = [Home, Building2, Briefcase];
const EMPTY: PartnerState = {
  name: "",
  phone: "",
  email: "",
  org: "",
  location: "",
  type: "",
  arrangement: "",
  timeframe: "",
  interest: "",
  notes: "",
};
const field =
  "mt-1.5 block min-h-12 w-full rounded-md border border-line-dark bg-ink px-3 text-base text-white placeholder:text-mist/60 focus:border-teal";

function PartnershipsPage() {
  const [p, setP] = useState<PartnerState>(EMPTY);
  const [errors, setErrors] = useState<ReturnType<typeof validatePartner>>({});
  const [status, setStatus] = useState<"idle" | "sending" | "failed" | "done">("idle");
  const [failure, setFailure] = useState<FailedOutcome | null>(null);
  const wait = useRetryWait(status === "failed" ? failure : null);
  const [demoId, setDemoId] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const submissionId = useRef(newSubmissionId());
  const [token, setToken] = useState("");
  const [tokenResets, setTokenResets] = useState(0);
  const [reference, setReference] = useState<string | undefined>(undefined);
  const set = (k: keyof PartnerState) => (e: { target: { value: string } }) => {
    setP((v) => ({ ...v, [k]: e.target.value }));
    // Editing clears a retryable error, but a rate-limit wait and a closed form stay in place.
    if (status === "failed" && failure && failure.error !== "rate_limited" && canRetry(failure))
      setStatus("idle");
  };

  // The confirmation sits beside (desktop) or below (phone) the form: bring it into view once sent.
  useEffect(() => {
    if (status === "done")
      document.getElementById("p-status")?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [status]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (status === "sending") return;
    const errs = validatePartner(p);
    setErrors(errs);
    const first = Object.keys(errs)[0];
    if (first) {
      document.getElementById(`p-${first}`)?.focus();
      return;
    }
    setStatus("sending");
    const res = await inquirySubmitter.submit(toPartnerInput(p, submissionId.current), token);
    if (!res.ok) {
      setStatus("failed");
      setFailure(res);
      if (res.error === "invalid_input") {
        const errs = fieldErrorsFrom(res.fields, FIELD_ORDER, validatePartner(p));
        const first = FIELD_ORDER.find((k) => errs[k]);
        if (first) {
          setErrors(errs);
          window.setTimeout(() => document.getElementById(`p-${first}`)?.focus(), 50);
        }
      }
      // The server refuses a reused id with changed details: use a fresh id for the next attempt.
      if (res.error === "conflict") submissionId.current = newSubmissionId();
      setToken("");
      setTokenResets((n) => n + 1);
      return;
    }
    setReference(res.mode === "live" ? res.reference : undefined);
    submissionId.current = newSubmissionId();
    if (res.mode === "demo") setDemoId(recordPartnerDemo(p).id);
    setP(EMPTY);
    setStatus("done");
  }

  return (
    <>
      <section className="relative overflow-hidden bg-ink text-white">
        <div className="relative lg:static">
          <div className="wrap grid lg:grid-cols-[1fr_1.1fr] lg:items-center lg:gap-10 lg:py-20">
            <div className="relative z-10 flex min-h-[26rem] min-w-0 flex-col justify-end pt-32 pb-6 lg:block lg:min-h-0 lg:p-0">
              <p className="eyebrow text-teal">{partnerships.hero.eyebrow}</p>
              <h1 className="h-display mt-2 max-lg:leading-[0.98] lg:mt-4">
                {partnerships.hero.heading}
              </h1>
              <p className="mt-3 max-w-xl text-base text-white/90 sm:text-lg lg:mt-5 lg:text-mist">
                {partnerships.hero.supporting}
              </p>
              <ul
                className="mt-4 flex flex-wrap gap-2 lg:hidden"
                aria-label="Who partnerships are for"
              >
                {partnerships.audiences.items.map((a) => (
                  <li
                    key={a.title}
                    className="rounded-full border border-white/30 bg-ink/60 px-3 py-1 text-xs font-semibold"
                  >
                    {a.title}
                  </li>
                ))}
              </ul>
              <div className="mt-5 grid grid-cols-2 gap-2 sm:flex sm:gap-3 lg:mt-7">
                <ContactAction
                  kind="call"
                  className={btn({ variant: "teal", size: "lg", className: "px-3 sm:px-7" })}
                >
                  <Phone className="size-5" aria-hidden="true" /> {partnerships.direct.call}
                </ContactAction>
                <ContactAction
                  kind="email"
                  className={btn({ variant: "outlineDark", size: "lg", className: "px-3 sm:px-7" })}
                >
                  <Mail className="size-5" aria-hidden="true" /> {partnerships.direct.email}
                </ContactAction>
              </div>
              <p className="mt-3 text-sm text-white/85 lg:text-mist">
                <strong className="font-semibold text-white">{partnerships.direct.noForm}</strong>{" "}
                <a
                  href="#inquiry"
                  className="inline-flex min-h-11 items-center font-semibold text-teal underline underline-offset-4"
                >
                  {partnerships.direct.formLink}
                </a>
              </p>
            </div>
            <div className="absolute inset-0 lg:relative lg:inset-auto">
              <Photo
                src={business.partnershipImage}
                alt="A residential community with homes, driveways and attached garages"
                ratio=""
                priority
                sizes="(min-width: 1024px) 55vw, 100vw"
                className="h-full lg:aspect-[4/3] lg:h-auto lg:rounded-lg"
                tagClassName="top-3 right-3 lg:top-auto lg:right-auto lg:bottom-2 lg:left-2"
              />
              <div
                className="absolute inset-0 bg-linear-to-t from-ink from-[45%] via-ink/80 via-[72%] to-ink/30 lg:hidden"
                aria-hidden="true"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="bg-paper section-y" aria-labelledby="aud-h">
        <div className="wrap">
          <SectionHead
            id="aud-h"
            eyebrow={partnerships.audiences.eyebrow}
            title={partnerships.audiences.heading}
          >
            {partnerships.audiences.body}
          </SectionHead>
          <ul className="mt-6 grid gap-0 divide-y divide-line-light border-y border-line-light sm:mt-10 sm:gap-4 sm:divide-y-0 sm:border-0 md:grid-cols-3">
            {partnerships.audiences.items.map((a, i) => {
              const Icon = ICONS[i] ?? Home;
              return (
                <li
                  key={a.title}
                  className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 py-4 sm:block sm:rounded-lg sm:border sm:border-line-light sm:bg-white sm:p-7"
                >
                  <Icon className="mt-0.5 size-6 text-teal-deep sm:size-7" aria-hidden="true" />
                  <h3 className="text-[1.5rem] max-sm:leading-tight font-bold text-ink sm:mt-4 sm:text-[1.9rem]">
                    {a.title}
                  </h3>
                  <p className="col-start-2 mt-1 text-sm text-slate/80 sm:mt-2 sm:text-base">
                    {a.body}
                  </p>
                </li>
              );
            })}
          </ul>
          <ul className="mt-6 grid gap-4 border-t border-line-light pt-6 sm:mt-12 sm:gap-8 sm:pt-10 md:grid-cols-3">
            {partnerships.benefits.map((b) => (
              <li key={b.title} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
                <Check className="mt-1 size-6 shrink-0 text-teal-deep" aria-hidden="true" />
                <div className="min-w-0">
                  <h3 className="text-[1.3rem] font-bold text-ink sm:text-[1.6rem]">{b.title}</h3>
                  <p className="mt-1 text-sm text-slate/80 sm:text-base">{b.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="border-t border-line-light bg-white section-y" aria-labelledby="trial-h">
        <div className="wrap">
          <SectionHead
            id="trial-h"
            eyebrow={partnerships.process.eyebrow}
            title={partnerships.process.heading}
          >
            {partnerships.process.supporting}
          </SectionHead>
          <ol className="mt-6 grid gap-0 sm:mt-12 sm:grid-cols-2 sm:gap-10 lg:grid-cols-4 lg:gap-8">
            {partnerships.process.steps.map((s, i) => (
              <li
                key={s.title}
                className="relative grid grid-cols-[3rem_minmax(0,1fr)] gap-x-3 pb-5 max-sm:before:absolute max-sm:before:top-11 max-sm:before:bottom-0 max-sm:before:left-[1.1rem] max-sm:before:w-px max-sm:before:bg-line-light max-sm:last:pb-0 sm:block sm:border-t-2 sm:border-ink sm:pt-6 sm:pb-0"
              >
                <span className="row-span-2 font-display text-4xl max-sm:leading-none font-extrabold text-teal-deep sm:text-5xl">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3 className="text-[1.35rem] font-bold text-ink sm:mt-3 sm:text-[1.6rem]">
                  {s.title}
                </h3>
                <p className="mt-1 text-sm text-slate/80 sm:mt-2 sm:text-base">{s.body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-6 flex flex-col gap-4 border-t border-line-light pt-6 sm:mt-12 sm:gap-5 sm:pt-8 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-xl font-display text-xl font-bold text-ink sm:text-3xl">
              {partnerships.process.closing}
            </p>
            <a
              href="#inquiry"
              className={btn({ variant: "teal", size: "lg", className: "sm:shrink-0" })}
            >
              {partnerships.process.cta} <Arrow />
            </a>
          </div>
        </div>
      </section>

      <section className="bg-paper section-y" aria-labelledby="cfaq-h">
        <div className="wrap grid gap-5 sm:gap-10 lg:grid-cols-[0.8fr_1.2fr]">
          <SectionHead
            id="cfaq-h"
            eyebrow={partnerships.faq.eyebrow}
            title={partnerships.faq.heading}
          />
          <FAQList items={partnerships.faq.items} />
        </div>
      </section>

      <section
        id="inquiry"
        className="relative scroll-mt-24 overflow-hidden bg-ink section-y text-white"
        aria-labelledby="inq-h"
      >
        <div className="wrap relative grid gap-10 lg:grid-cols-[1fr_1fr]">
          <div className="min-w-0">
            <SectionHead
              id="inq-h"
              eyebrow={partnerships.inquiry.eyebrow}
              title={partnerships.inquiry.heading}
              tone="dark"
            >
              {partnerships.inquiry.body}
            </SectionHead>
            <div
              data-testid="talk-first"
              className="mt-6 rounded-lg border border-line-dark bg-surface p-5 sm:mt-8"
            >
              <p className="eyebrow text-teal">{partnerships.direct.eyebrow}</p>
              <p className="mt-1 font-display text-2xl font-bold sm:text-3xl">
                {partnerships.direct.heading}
              </p>
              <p className="mt-2 text-mist">{partnerships.direct.body}</p>
              <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:gap-3">
                <ContactAction
                  kind="call"
                  className={btn({ variant: "teal", size: "lg", className: "px-3 sm:px-7" })}
                >
                  <Phone className="size-5" aria-hidden="true" /> {partnerships.direct.call}
                </ContactAction>
                <ContactAction
                  kind="email"
                  className={btn({ variant: "outlineDark", size: "lg", className: "px-3 sm:px-7" })}
                >
                  <Mail className="size-5" aria-hidden="true" /> {partnerships.direct.email}
                </ContactAction>
              </div>
            </div>
            <p className="mt-6 text-mist">{partnerships.inquiry.optionalNote}</p>
            <form noValidate onSubmit={send} className="mt-4 grid gap-5">
              <p className="eyebrow text-teal sm:hidden">Your details</p>
              <div className="grid gap-5 sm:grid-cols-3">
                <div>
                  <label htmlFor="p-name" className="font-semibold">
                    Your name
                  </label>
                  <input
                    id="p-name"
                    value={p.name}
                    onChange={set("name")}
                    autoComplete="name"
                    autoCapitalize="words"
                    enterKeyHint="next"
                    maxLength={80}
                    className={field}
                    aria-invalid={!!errors.name}
                    aria-describedby={errors.name ? "p-name-err" : undefined}
                  />
                  {errors.name && (
                    <p id="p-name-err" className="mt-1.5 text-sm font-semibold text-pink">
                      ⚠ {errors.name}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="p-phone" className="font-semibold">
                    Phone
                  </label>
                  <input
                    id="p-phone"
                    type="tel"
                    inputMode="tel"
                    value={p.phone}
                    onChange={set("phone")}
                    autoComplete="tel"
                    maxLength={20}
                    className={field}
                    aria-invalid={!!errors.phone}
                    aria-describedby={errors.phone ? "p-phone-err" : undefined}
                  />
                  {errors.phone && (
                    <p id="p-phone-err" className="mt-1.5 text-sm font-semibold text-pink">
                      ⚠ {errors.phone}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="p-email" className="font-semibold">
                    Email
                  </label>
                  <input
                    id="p-email"
                    type="email"
                    inputMode="email"
                    value={p.email}
                    onChange={set("email")}
                    autoComplete="email"
                    autoCapitalize="off"
                    spellCheck={false}
                    maxLength={254}
                    className={field}
                    aria-invalid={!!errors.email}
                    aria-describedby={errors.email ? "p-email-err" : undefined}
                  />
                  {errors.email && (
                    <p id="p-email-err" className="mt-1.5 text-sm font-semibold text-pink">
                      ⚠ {errors.email}
                    </p>
                  )}
                </div>
              </div>
              <p className="eyebrow mt-2 text-teal sm:hidden">Your community or business</p>
              <div>
                <label htmlFor="p-org" className="font-semibold">
                  Community or business name
                </label>
                <input
                  id="p-org"
                  value={p.org}
                  onChange={set("org")}
                  autoComplete="organization"
                  autoCapitalize="words"
                  enterKeyHint="next"
                  className={field}
                  aria-invalid={!!errors.org}
                  aria-describedby={errors.org ? "p-org-err" : undefined}
                />
                {errors.org && (
                  <p id="p-org-err" className="mt-1.5 text-sm font-semibold text-pink">
                    ⚠ {errors.org}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="p-location" className="font-semibold">
                  City or location
                </label>
                <input
                  id="p-location"
                  value={p.location}
                  onChange={set("location")}
                  autoComplete="address-level2"
                  autoCapitalize="words"
                  enterKeyHint="next"
                  className={field}
                  aria-invalid={!!errors.location}
                  aria-describedby={errors.location ? "p-location-err" : undefined}
                />
                {errors.location && (
                  <p id="p-location-err" className="mt-1.5 text-sm font-semibold text-pink">
                    ⚠ {errors.location}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                aria-expanded={moreOpen}
                aria-controls="p-more"
                className="inline-flex min-h-12 items-center justify-between rounded-md border border-line-dark px-4 font-semibold text-white sm:hidden"
              >
                <span>
                  Add more details <span className="font-normal text-mist">(optional)</span>
                </span>
                <ChevronDown
                  className={`size-5 text-teal transition-transform ${moreOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>
              <div id="p-more" className={`grid gap-5 ${moreOpen ? "" : "max-sm:hidden"}`}>
                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="p-type" className="font-semibold">
                      Type of property <span className="font-normal text-mist">(optional)</span>
                    </label>
                    <select id="p-type" value={p.type} onChange={set("type")} className={field}>
                      <option value="">Choose one</option>
                      {partnerships.propertyTypes.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="p-arr" className="font-semibold">
                      Preferred arrangement{" "}
                      <span className="font-normal text-mist">(optional)</span>
                    </label>
                    <select
                      id="p-arr"
                      value={p.arrangement}
                      onChange={set("arrangement")}
                      className={field}
                    >
                      <option value="">Choose one</option>
                      {partnerships.arrangements.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="p-time" className="font-semibold">
                      Preferred timeframe <span className="font-normal text-mist">(optional)</span>
                    </label>
                    <input
                      id="p-time"
                      value={p.timeframe}
                      onChange={set("timeframe")}
                      placeholder="e.g. this spring"
                      maxLength={80}
                      className={field}
                    />
                  </div>
                  <div>
                    <label htmlFor="p-interest" className="font-semibold">
                      Estimated interest <span className="font-normal text-mist">(optional)</span>
                    </label>
                    <input
                      id="p-interest"
                      value={p.interest}
                      onChange={set("interest")}
                      placeholder="e.g. about 20 residents"
                      maxLength={80}
                      className={field}
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="p-notes" className="font-semibold">
                    Notes <span className="font-normal text-mist">(optional)</span>
                  </label>
                  <textarea
                    id="p-notes"
                    value={p.notes}
                    onChange={set("notes")}
                    rows={3}
                    className={`${field} py-3`}
                  />
                </div>
              </div>
              {status === "failed" && failure && (
                <SubmitFailure outcome={failure} secondsLeft={wait} tone="dark" />
              )}
              <Turnstile onToken={setToken} resetKey={tokenResets} />
              <button
                type="submit"
                disabled={
                  status === "sending" ||
                  (!DEMO_MODE && !token) ||
                  wait > 0 ||
                  (status === "failed" && !!failure && !canRetry(failure))
                }
                className={btn({ variant: "teal", size: "lg", className: "sm:justify-self-start" })}
              >
                {status === "sending"
                  ? "Sending…"
                  : wait > 0
                    ? `Try again in ${wait}s`
                    : status === "failed"
                      ? "Try again"
                      : "Send partnership inquiry"}{" "}
                {status !== "sending" && wait === 0 && <Arrow />}
              </button>
            </form>
          </div>
          <div className="min-w-0 lg:pt-28">
            <div className="rounded-lg border border-line-dark bg-surface p-6 lg:sticky lg:top-28">
              {status === "done" ? (
                <div role="status" id="p-status" tabIndex={-1}>
                  <Check className="size-8 text-teal" aria-hidden="true" />
                  <p className="mt-3 font-display text-3xl font-bold">
                    {DEMO_MODE
                      ? "Your inquiry is ready."
                      : "Thanks! Your inquiry has been received."}
                  </p>
                  <p className="mt-2 text-mist">
                    {DEMO_MODE
                      ? "This is a website demonstration. Your information has not been sent."
                      : "Bob will contact you to talk about what could work."}
                  </p>
                  {reference && (
                    <p className="mt-2 text-mist">
                      Your reference: <span className="font-semibold text-white">{reference}</span>
                    </p>
                  )}
                  {DEMO_MODE && demoId && (
                    <p className="mt-4 text-sm text-mist">
                      Demonstration:{" "}
                      <Link
                        to="/manager/inquiries/$id"
                        params={{ id: demoId }}
                        className="font-semibold text-teal underline underline-offset-4"
                      >
                        see how Bob receives this inquiry
                      </Link>{" "}
                      (fictional contact details).
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setStatus("idle");
                      setErrors({});
                    }}
                    className="mt-5 py-2 text-sm text-mist underline underline-offset-4 hover:text-white"
                  >
                    Send another inquiry
                  </button>
                </div>
              ) : (
                <>
                  <p className="eyebrow text-teal">{partnerships.inquiry.nextTitle}</p>
                  <ol className="mt-3 space-y-2 text-mist">
                    {partnerships.inquiry.nextSteps.map((s, i) => (
                      <li key={s}>
                        <strong className="text-white">{i + 1}.</strong> {s}
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
