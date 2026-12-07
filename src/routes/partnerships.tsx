import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Building2, Home, Briefcase, Check, ChevronDown, Mail, Phone } from "lucide-react";
import { business, partnerships } from "@/content";
import { validatePartner, type PartnerState } from "@/features/quote/message";
import { inquirySubmitter, newSubmissionId, toPartnerInput } from "@/features/inquiry/submit";
import { EarlierRequest } from "@/features/inquiry/EarlierRequest";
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
import { HeroSettle, Reveal } from "@/components/site/motion";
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
  /** The first request sent under the current id (memory only), replayed to recover its reference on "keep". */
  const firstSent = useRef<{ id: string; input: ReturnType<typeof toPartnerInput> } | null>(null);
  const [keeping, setKeeping] = useState(false);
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
    const input = toPartnerInput(p, submissionId.current);
    if (firstSent.current?.id !== submissionId.current)
      firstSent.current = { id: submissionId.current, input };
    const res = await inquirySubmitter.submit(input, token);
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
      // The id is kept: after an uncertain result a resend must be recognised as the same request. A conflict
      // means the earlier version was stored; the visitor chooses (EarlierRequest) what happens next.
      setToken("");
      setTokenResets((n) => n + 1);
      return;
    }
    setReference(res.mode === "live" ? res.reference : undefined);
    submissionId.current = newSubmissionId();
    firstSent.current = null;
    if (res.mode === "demo") setDemoId(recordPartnerDemo(p).id);
    setP(EMPTY);
    setStatus("done");
  }

  /** Keep the earlier request: replay its ORIGINAL answers; the server answers with the original reference. */
  async function keepEarlier() {
    const first = firstSent.current;
    if (!first || keeping) return;
    setKeeping(true);
    const res = await inquirySubmitter.submit(first.input, token);
    setKeeping(false);
    if (res.ok && res.mode === "live" && res.reference) {
      setReference(res.reference);
      submissionId.current = newSubmissionId();
      firstSent.current = null;
      setP(EMPTY);
      setStatus("done");
      return;
    }
    setStatus("failed");
    setFailure(res.ok ? { ok: false, error: "rejected" } : res);
    setToken("");
    setTokenResets((n) => n + 1);
  }

  return (
    <>
      <section className="bg-paper pt-8 pb-10 sm:pt-14 sm:pb-14 lg:pt-16 lg:pb-20">
        <div className="wrap grid gap-8 lg:grid-cols-[1fr_1fr] lg:items-center lg:gap-16">
          <div className="min-w-0">
            <p className="eyebrow text-teal-deep">{partnerships.hero.eyebrow}</p>
            <h1 className="h-display mt-2 text-ink sm:mt-4">{partnerships.hero.heading}</h1>
            <p className="text-lead mt-4 max-w-xl text-muted-ink sm:mt-6">
              {partnerships.hero.supporting}
            </p>
            <div className="mt-6 grid grid-cols-2 gap-2 sm:flex sm:gap-3">
              <ContactAction
                kind="call"
                className={btn({ variant: "primary", size: "lg", className: "px-3 sm:px-7" })}
              >
                <Phone className="size-5" aria-hidden="true" /> {partnerships.direct.call}
              </ContactAction>
              <ContactAction
                kind="email"
                className={btn({ variant: "outlineLight", size: "lg", className: "px-3 sm:px-7" })}
              >
                <Mail className="size-5" aria-hidden="true" /> {partnerships.direct.email}
              </ContactAction>
            </div>
            <p className="mt-3 text-sm text-muted-ink">
              <strong className="font-semibold text-ink">{partnerships.direct.noForm}</strong>{" "}
              <a
                href="#inquiry"
                className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
              >
                {partnerships.direct.formLink}
              </a>
            </p>
          </div>
          <HeroSettle className="rounded-sm">
            <Photo
              src={business.partnershipImage}
              alt="A residential community with homes, driveways and attached garages"
              ratio=""
              priority
              sizes="(min-width: 1024px) 50vw, 100vw"
              className="aspect-[4/3] w-full"
              tagClassName="top-3 right-3"
            />
          </HeroSettle>
        </div>
        <div className="wrap mt-8 sm:mt-12">
          <ul className="grid border-t border-ink md:grid-cols-3 md:gap-10">
            {partnerships.benefits.map((b, i) => (
              <li key={b.title} className="border-b border-line-light py-4 md:border-b-0 md:py-5">
                <p className="eyebrow text-teal-deep">{String(i + 1).padStart(2, "0")}</p>
                <p className="mt-1.5 font-display text-[1.4rem] leading-tight font-bold text-ink sm:text-[1.6rem]">
                  {b.title}
                </p>
                <p className="mt-1 text-sm text-muted-ink sm:text-base">{b.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {partnerships.serviceDay.heading && (
        <section className="bg-stone section-y" aria-labelledby="day-h">
          <div className="wrap grid gap-8 lg:grid-cols-[6fr_5fr] lg:gap-20">
            <Reveal>
              <SectionHead
                id="day-h"
                eyebrow={partnerships.serviceDay.eyebrow}
                title={partnerships.serviceDay.heading}
                rule
              >
                {partnerships.serviceDay.body}
              </SectionHead>
            </Reveal>
            <Reveal delay={80}>
              <ul className="border-t border-line-light">
                {partnerships.serviceDay.points.map((p) => (
                  <li
                    key={p}
                    className="flex gap-3 border-b border-line-light py-4 text-ink sm:text-lg"
                  >
                    <Check className="mt-1 size-5 shrink-0 text-teal-deep" aria-hidden="true" />
                    {p}
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>
        </section>
      )}

      <section className="bg-paper section-y" aria-labelledby="aud-h">
        <div className="wrap grid gap-8 lg:grid-cols-[5fr_7fr] lg:gap-16">
          <SectionHead
            id="aud-h"
            eyebrow={partnerships.audiences.eyebrow}
            title={partnerships.audiences.heading}
          >
            {partnerships.audiences.body}
          </SectionHead>
          <ul className="border-t border-ink">
            {partnerships.audiences.items.map((a, i) => {
              const Icon = ICONS[i] ?? Home;
              return (
                <li
                  key={a.title}
                  className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 border-b border-line-light py-5"
                >
                  <Icon className="mt-1 size-6 text-teal-deep" aria-hidden="true" />
                  <div className="min-w-0">
                    <h3 className="font-display text-[1.5rem] leading-tight font-bold text-ink sm:text-[1.9rem]">
                      {a.title}
                    </h3>
                    <p className="mt-1 text-muted-ink">{a.body}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className="border-t border-line-light bg-paper section-y" aria-labelledby="trial-h">
        <div className="wrap">
          <SectionHead
            id="trial-h"
            eyebrow={partnerships.process.eyebrow}
            title={partnerships.process.heading}
          >
            {partnerships.process.supporting}
          </SectionHead>
          <ol className="mt-8 grid gap-0 sm:mt-12 sm:grid-cols-2 sm:gap-x-10 sm:gap-y-8 lg:grid-cols-4 lg:gap-8">
            {partnerships.process.steps.map((s, i) => (
              <li key={s.title} className="border-t border-ink py-5 sm:pb-0">
                <span className="font-display text-4xl leading-none font-bold text-teal-deep">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3 className="mt-3 font-display text-[1.4rem] leading-tight font-bold text-ink sm:text-[1.6rem]">
                  {s.title}
                </h3>
                <p className="mt-1 text-muted-ink">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {partnerships.pilot.heading && (
        <section className="on-dark bg-ink section-y text-white" aria-labelledby="pilot-h">
          <div className="wrap grid gap-8 lg:grid-cols-[6fr_5fr] lg:gap-20">
            <div>
              <SectionHead
                id="pilot-h"
                eyebrow={partnerships.pilot.eyebrow}
                title={partnerships.pilot.heading}
                tone="dark"
              >
                {partnerships.pilot.body}
              </SectionHead>
              <p className="mt-6 max-w-lg font-display text-xl font-bold sm:text-2xl">
                {partnerships.process.closing}
              </p>
              <a
                href="#inquiry"
                className={btn({ variant: "teal", size: "lg", className: "mt-6 max-sm:w-full" })}
              >
                {partnerships.process.cta} <Arrow />
              </a>
            </div>
            <ul className="border-t border-line-dark">
              {partnerships.pilot.points.map((p) => (
                <li key={p} className="flex gap-3 border-b border-line-dark py-4 text-mist">
                  <Check className="mt-1 size-5 shrink-0 text-teal" aria-hidden="true" />
                  {p}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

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
        className="on-dark relative scroll-mt-24 overflow-hidden bg-ink section-y text-white"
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
              {status === "failed" && failure?.error === "conflict" && (
                <EarlierRequest
                  tone="dark"
                  onKeep={() => void keepEarlier()}
                  busy={keeping}
                  waiting={!DEMO_MODE && !token}
                  onSendNew={() => {
                    submissionId.current = newSubmissionId();
                    firstSent.current = null;
                    setStatus("idle");
                  }}
                />
              )}
              {status === "failed" && failure && failure.error !== "conflict" && (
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
