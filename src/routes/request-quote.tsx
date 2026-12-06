import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useIsMobile } from "@/hooks/use-mobile";
import { useTyping } from "@/hooks/use-typing";
import {
  AlertCircle,
  CalendarDays,
  Camera,
  Check,
  ChevronDown,
  Info,
  Pencil,
  X,
} from "lucide-react";
import { business, getService, quoteContent, services } from "@/content";
import { CONCERNS, VEHICLES, isConcern, photoTips } from "@/features/quote/options";
import {
  EMPTY_QUOTE,
  buildQuoteEmail,
  formatPreferredDate,
  isoToLocalDate,
  localDateToIso,
  quoteSummary,
  todayInGeorgia,
  validateQuote,
  type QuoteErrors,
  type QuoteField,
  type QuoteState,
} from "@/features/quote/message";
import {
  cleanPartnerRef,
  inquirySubmitter,
  newSubmissionId,
  toQuoteInput,
} from "@/features/inquiry/submit";
import { Turnstile } from "@/components/site/Turnstile";
import { recordQuoteDemo } from "@/features/manager/from-website";
import { DEMO_MODE, STAGING } from "@/config/demo";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { ContactAction } from "@/components/site/contact";
import { SubmitFailure } from "@/features/inquiry/SubmitFailure";
import {
  canRetry,
  fieldErrorsFrom,
  useRetryWait,
  type FailedOutcome,
} from "@/features/inquiry/errors";
import { pageHead } from "@/components/site/seo";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";

type Search = { service?: string; concern?: string; focus?: string; ref?: string };

export const Route = createFileRoute("/request-quote")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const out: Search = {};
    if (typeof s["service"] === "string") out.service = s["service"];
    if (typeof s["concern"] === "string") out.concern = s["concern"];
    if (typeof s["focus"] === "string") out.focus = s["focus"];
    // Partner quote-link code: kept only if well-formed; anything else is silently dropped.
    const ref = cleanPartnerRef(s["ref"]);
    if (ref) out.ref = ref;
    return out;
  },
  head: () =>
    pageHead(
      "Request a Quote",
      "Tell Bob about your vehicle and how to reach you. He'll follow up with pricing and availability.",
      "/request-quote",
    ),
  component: QuotePage,
});

const windows = quoteContent.timeWindows;
const ORDER: QuoteField[] = [
  "vehicle",
  "concern",
  "location",
  "date",
  "firstName",
  "phone",
  "email",
];
const FOCUS_ID: Record<QuoteField, string> = {
  vehicle: "vehicle-0",
  concern: "concern-0",
  location: "q-location",
  firstName: "q-first",
  phone: "q-phone",
  email: "q-email",
  date: "q-date",
};

function Choice({
  id,
  name,
  value,
  label,
  sub,
  checked,
  onChange,
}: {
  id?: string;
  name: string;
  value: string;
  label: string;
  sub?: string;
  checked: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <label
      className={`relative flex min-h-14 cursor-pointer items-center gap-3 rounded-md border px-3.5 py-3 text-[0.95rem] leading-snug transition-colors duration-(--motion-fast) has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-teal-deep ${checked ? "border-teal-deep bg-white font-semibold text-ink shadow-[inset_0_0_0_1px_var(--teal-deep)]" : "border-input bg-white text-ink hover:border-ink"}`}
    >
      <input
        id={id}
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={() => onChange(value)}
        className="sr-only"
      />
      <span
        aria-hidden="true"
        className={`grid size-5 shrink-0 place-items-center rounded-full border-2 transition-colors duration-(--motion-fast) ${checked ? "border-teal-deep bg-teal-deep" : "border-input"}`}
      >
        {checked && <Check className="size-3 text-white" strokeWidth={3} />}
      </span>
      <span className="min-w-0">
        {label}
        {sub && <span className="block text-sm font-normal text-muted-ink">{sub}</span>}
      </span>
    </label>
  );
}

/** One group of the form: a numbered heading column, then the fields. `id` labels the section. */
function Group({
  id,
  n,
  title,
  note,
  tag,
  children,
}: {
  id: string;
  n: string;
  title: string;
  note?: string;
  tag?: "Optional";
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="grid gap-5 border-t border-line-light pt-7 first:border-t-0 first:pt-0 md:grid-cols-[12.5rem_minmax(0,1fr)] md:gap-8 lg:pt-9"
    >
      <header className="md:pt-0.5">
        <p className="flex items-baseline gap-2.5">
          <span aria-hidden="true" className="font-display text-xl font-bold text-teal-deep">
            {n}
          </span>
          <span
            id={id}
            className="block font-display text-[1.65rem] leading-none font-bold text-ink"
          >
            {title}
          </span>
        </p>
        {tag && <p className="mt-1 text-sm text-muted-ink">{tag}</p>}
        {note && <p className="mt-1.5 hidden text-sm text-muted-ink md:block">{note}</p>}
      </header>
      <div className="min-w-0 space-y-6">{children}</div>
    </section>
  );
}

function Req() {
  return (
    <span className="ml-2 align-middle font-sans text-xs font-normal text-muted-ink">Required</span>
  );
}

function FieldError({ id, msg }: { id: string; msg?: string | undefined }) {
  return msg ? (
    <p
      id={id}
      className="mt-2 flex items-start gap-1.5 text-[0.95rem] font-semibold text-destructive"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>
        <span className="sr-only">Error: </span>
        {msg}
      </span>
    </p>
  ) : null;
}

const FIELD_LABEL: Record<QuoteField, string> = {
  vehicle: "What you drive",
  concern: "What needs the most attention",
  location: "Where the vehicle is",
  date: "Preferred date",
  firstName: "First name",
  phone: "Phone number",
  email: "Email address",
};

/** Lists every problem once, with a link to each field. Announced once; the fields stay marked too. */
function ErrorSummary({ errors }: { errors: QuoteErrors }) {
  const keys = ORDER.filter((k) => errors[k]);
  if (!keys.length) return null;
  return (
    <div
      role="alert"
      className="rounded-md border-2 border-destructive bg-white p-4"
      data-testid="quote-error-summary"
    >
      <p className="flex items-center gap-2 font-semibold text-destructive">
        <AlertCircle className="size-5 shrink-0" aria-hidden="true" />
        {keys.length === 1 ? "One answer needs attention" : `${keys.length} answers need attention`}
      </p>
      <ul className="mt-2 space-y-0.5">
        {keys.map((k) => (
          <li key={k}>
            <a
              href={`#${FOCUS_ID[k]}`}
              onClick={(e) => {
                e.preventDefault();
                document.getElementById(FOCUS_ID[k])?.focus();
              }}
              className="inline-flex min-h-11 items-center text-ink underline underline-offset-4"
            >
              {FIELD_LABEL[k]}: {errors[k]}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

const STEPS = ["Your details", "Review", "Sent"] as const;
function Steps({ stage }: { stage: "form" | "review" | "done" }) {
  const at = stage === "form" ? 0 : stage === "review" ? 1 : 2;
  return (
    <ol aria-label="Progress" className="mt-6 flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {STEPS.map((t, i) => (
        <li
          key={t}
          aria-current={i === at ? "step" : undefined}
          className={`flex items-center gap-2 ${i === at ? "font-semibold text-ink" : "text-muted-ink"}`}
        >
          <span
            aria-hidden="true"
            className={`grid size-6 place-items-center rounded-full border text-xs font-semibold ${i < at ? "border-teal-deep bg-teal-deep text-white" : i === at ? "border-ink bg-ink text-white" : "border-input"}`}
          >
            {i < at ? <Check className="size-3.5" /> : i + 1}
          </span>
          {t}
          {i < at && <span className="sr-only"> (done)</span>}
        </li>
      ))}
    </ol>
  );
}

type Stage = "form" | "review" | "done";
type Status = { kind: "idle" } | { kind: "sending" } | { kind: "failed"; outcome: FailedOutcome };

function QuotePage() {
  const search = Route.useSearch();
  // Personal details live only in component state — never in storage, URLs or analytics.
  const [q, setQ] = useState<QuoteState>(EMPTY_QUOTE);
  const [errors, setErrors] = useState<QuoteErrors>({});
  const [stage, setStage] = useState<Stage>("form");
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [moreOpen, setMoreOpen] = useState(false);
  const [calOpen, setCalOpen] = useState(false);
  const isMobile = useIsMobile();
  const typing = useTyping();
  const [doneMode, setDoneMode] = useState<"demo" | "live">("demo");
  const [submitted, setSubmitted] = useState<QuoteState | null>(null);
  const [demoInquiryId, setDemoInquiryId] = useState<string | null>(null);
  const topRef = useRef<HTMLDivElement>(null);
  // One id per request: a retry re-sends the same id, so the server never stores duplicates.
  const submissionId = useRef(newSubmissionId());
  const [token, setToken] = useState("");
  const [tokenResets, setTokenResets] = useState(0);
  const [reference, setReference] = useState<string | undefined>(undefined);

  // Apply selections passed from other pages (service / concern).
  useEffect(() => {
    const svc = getService(search.service);
    setQ((s) => ({
      ...s,
      ...(svc ? { service: svc.name } : {}),
      ...(isConcern(search.concern) ? { concern: search.concern } : {}),
    }));
    if (search.focus === "location")
      window.setTimeout(() => document.getElementById("q-location")?.focus(), 50);
  }, [search.service, search.concern, search.focus]);

  const update = <K extends keyof QuoteState>(k: K, v: QuoteState[K]) => {
    setQ((s) => ({ ...s, [k]: v }));
    if (k in errors)
      setErrors((e) => {
        const n = { ...e };
        delete n[k as QuoteField];
        return n;
      });
  };

  const goTop = () =>
    window.setTimeout(() => {
      topRef.current?.scrollIntoView({ block: "start" });
      topRef.current?.focus({ preventScroll: true });
    }, 0);

  function review(e: React.FormEvent) {
    e.preventDefault();
    const errs = validateQuote(q);
    setErrors(errs);
    const first = ORDER.find((k) => errs[k]);
    if (first) {
      document.getElementById(FOCUS_ID[first])?.focus();
      return;
    }
    setStatus({ kind: "idle" });
    setStage("review");
    goTop();
  }

  async function send() {
    if (status.kind === "sending") return; // duplicate-submission guard
    setStatus({ kind: "sending" });
    const res = await inquirySubmitter.submit(
      toQuoteInput(q, submissionId.current, search.ref),
      token,
    );
    if (!res.ok) {
      setStatus({ kind: "failed", outcome: res });
      // The server refuses a reused id with changed details: use a fresh id for the next attempt.
      if (res.error === "conflict") submissionId.current = newSubmissionId();
      setToken("");
      setTokenResets((n) => n + 1); // Turnstile tokens are single-use
      if (res.error === "invalid_input") {
        // Show which answers the server refused, on the form (everything typed is kept).
        const errs = fieldErrorsFrom(res.fields, ORDER, validateQuote(q));
        if (Object.keys(errs).length) {
          setErrors(errs);
          setStage("form");
          const first = ORDER.find((k) => errs[k]);
          if (first) window.setTimeout(() => document.getElementById(FOCUS_ID[first])?.focus(), 50);
        }
      }
      return;
    }
    setDoneMode(res.mode);
    setReference(res.mode === "live" ? res.reference : undefined);
    submissionId.current = newSubmissionId();
    // Demo only: show the request in the Business Manager inbox (with fictional contact details).
    if (res.mode === "demo") setDemoInquiryId(recordQuoteDemo(q, windows).id);
    setSubmitted(q);
    setQ(EMPTY_QUOTE); // clear personal details once accepted
    setStatus({ kind: "idle" });
    setStage("done");
    goTop();
  }

  function reset() {
    setQ(EMPTY_QUOTE);
    setErrors({});
    setSubmitted(null);
    setMoreOpen(false);
    setStatus({ kind: "idle" });
    setStage("form");
  }

  const missing = Object.keys(validateQuote(q)).filter((k) => k !== "date").length;
  const tips = photoTips(q.concern);
  const today = todayInGeorgia();
  const todayDate = isoToLocalDate(today) ?? new Date();
  const selectedDate = isoToLocalDate(q.date);
  const input =
    "mt-1.5 block min-h-12 w-full rounded-md border border-input bg-white px-3 text-base text-ink placeholder:text-muted-ink focus:border-teal-deep";
  const err = (k: QuoteField) => (errors[k] ? "border-2 border-destructive" : "");
  const describe = (hint: string | null, k: QuoteField) =>
    [hint, errors[k] ? `err-${k}` : null].filter(Boolean).join(" ") || undefined;

  return (
    <>
      <section className="border-b border-line-light bg-paper">
        <div className="wrap py-8 sm:py-12 lg:py-16">
          <p className="eyebrow text-teal-deep">Request a quote</p>
          <h1 className="h-display mt-3 max-w-3xl text-ink">Get a personalized quote.</h1>
          <p className="text-lead mt-4 max-w-xl text-slate">
            Tell Bob about your vehicle and how to reach you. He'll follow up with pricing and
            availability.
          </p>
          <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-ink">
            <span className="inline-flex items-center gap-1.5">
              <Check className="size-4 text-teal-deep" aria-hidden="true" /> No account needed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="size-4 text-teal-deep" aria-hidden="true" /> About two minutes
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="size-4 text-teal-deep" aria-hidden="true" /> Not a booking until Bob
              confirms
            </span>
          </p>
          <Steps stage={stage} />
        </div>
      </section>

      <section className="bg-paper pb-6 pt-8 sm:pb-10 sm:pt-10 lg:pb-20 lg:pt-14">
        <div ref={topRef} tabIndex={-1} className="wrap scroll-mt-24 outline-none">
          {stage === "form" && (
            <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-14">
              <form noValidate onSubmit={review} className="min-w-0 space-y-8 sm:space-y-10">
                <p className="text-sm text-muted-ink">
                  Vehicle, concern, location and contact details are required. Everything marked
                  optional can wait for Bob's follow-up.
                </p>
                <ErrorSummary errors={errors} />

                {/* 1 Vehicle */}
                <Group id="sec-a" n="01" title="Vehicle" note="So Bob knows what he's working on.">
                  <fieldset aria-describedby={errors.vehicle ? "err-vehicle" : undefined}>
                    <legend className="text-[1.0625rem] font-semibold text-ink">
                      What do you drive?
                      <Req />
                    </legend>
                    <FieldError id="err-vehicle" msg={errors.vehicle} />
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {VEHICLES.map((v, i) => (
                        <Choice
                          key={v.id}
                          id={`vehicle-${i}`}
                          name="vehicle"
                          value={v.id}
                          label={v.label}
                          checked={q.vehicle === v.id}
                          onChange={(x) => update("vehicle", x)}
                        />
                      ))}
                    </div>
                  </fieldset>
                </Group>

                {/* 2 Service and condition */}
                <Group
                  id="sec-b"
                  n="02"
                  title="Service & condition"
                  note="What you'd like help with."
                >
                  <fieldset aria-describedby={errors.concern ? "err-concern" : undefined}>
                    <legend className="text-[1.0625rem] font-semibold text-ink">
                      What needs the most attention?
                      <Req />
                    </legend>
                    <FieldError id="err-concern" msg={errors.concern} />
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {CONCERNS.map((c, i) => (
                        <Choice
                          key={c.id}
                          id={`concern-${i}`}
                          name="concern"
                          value={c.id}
                          label={c.label}
                          checked={q.concern === c.id}
                          onChange={(x) => update("concern", x)}
                        />
                      ))}
                    </div>
                  </fieldset>
                </Group>

                {/* 3 Location */}
                <Group id="sec-c" n="03" title="Location" note="City or ZIP is enough.">
                  <div>
                    <label htmlFor="q-location" className="text-[1.0625rem] font-semibold text-ink">
                      Where is the vehicle?
                      <Req />
                    </label>
                    <p id="loc-hint" className="mt-0.5 text-sm text-muted-ink">
                      City or ZIP code only — no street address needed.
                    </p>
                    <input
                      id="q-location"
                      value={q.location}
                      onChange={(e) => update("location", e.target.value)}
                      placeholder="e.g. Hiram, GA or 30141"
                      autoComplete="address-level2"
                      autoCapitalize="words"
                      enterKeyHint="next"
                      maxLength={80}
                      aria-invalid={!!errors.location}
                      aria-describedby={describe("loc-hint", "location")}
                      className={`${input} max-w-md ${err("location")}`}
                    />
                    <FieldError id="err-location" msg={errors.location} />
                  </div>
                </Group>

                {/* 4 Appointment preference */}
                <Group
                  id="sec-d"
                  n="04"
                  title="Appointment"
                  tag="Optional"
                  note="A preference only. Bob confirms the real time."
                >
                  <div>
                    <p id="date-label" className="text-[1.0625rem] font-semibold text-ink">
                      Preferred date
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      {(() => {
                        const trigger = (onClick?: () => void) => (
                          <button
                            id="q-date"
                            type="button"
                            onClick={onClick}
                            aria-labelledby="date-label q-date"
                            aria-invalid={!!errors.date}
                            aria-describedby={errors.date ? "err-date" : undefined}
                            className={`flex min-h-12 w-full items-center gap-3 rounded-md border bg-white px-3 text-left text-base transition-colors duration-(--motion-fast) hover:border-ink sm:w-auto sm:min-w-72 ${errors.date ? "border-2 border-destructive" : q.date ? "border-teal-deep" : "border-input"} ${q.date ? "font-semibold text-ink" : "text-muted-ink"}`}
                          >
                            <CalendarDays
                              className="size-5 shrink-0 text-teal-deep"
                              aria-hidden="true"
                            />
                            {q.date ? formatPreferredDate(q.date) : "Choose a date"}
                          </button>
                        );
                        const picker = (cls: string) => (
                          <Calendar
                            mode="single"
                            selected={selectedDate}
                            defaultMonth={selectedDate ?? todayDate}
                            onSelect={(d) => {
                              update("date", d ? localDateToIso(d) : "");
                              if (d) setCalOpen(false);
                            }}
                            disabled={{ before: todayDate }}
                            startMonth={todayDate}
                            autoFocus
                            className={cls}
                          />
                        );
                        return isMobile ? (
                          <>
                            {trigger(() => setCalOpen(true))}
                            <Sheet open={calOpen} onOpenChange={setCalOpen}>
                              <SheetContent
                                side="bottom"
                                className="gap-0 rounded-t-xl border-0 bg-paper p-0 text-ink [&>button]:top-3 [&>button]:right-3"
                              >
                                <SheetTitle className="h-sub px-5 pt-4">Preferred date</SheetTitle>
                                <SheetDescription className="px-5 text-sm text-muted-ink">
                                  A preference only. Bob confirms the actual date with you.
                                </SheetDescription>
                                <div
                                  className="flex justify-center px-2 pt-2"
                                  style={{
                                    paddingBottom: "max(1rem, env(safe-area-inset-bottom))",
                                  }}
                                >
                                  {picker(
                                    "pointer-events-auto p-2 [--cell-size:min(2.9rem,calc((100vw-2.5rem)/7))]",
                                  )}
                                </div>
                              </SheetContent>
                            </Sheet>
                          </>
                        ) : (
                          <Popover open={calOpen} onOpenChange={setCalOpen}>
                            <PopoverTrigger asChild>{trigger()}</PopoverTrigger>
                            <PopoverContent align="start" className="w-auto p-0">
                              {picker("pointer-events-auto p-3 [--cell-size:2.6rem]")}
                            </PopoverContent>
                          </Popover>
                        );
                      })()}
                      {q.date && (
                        <button
                          type="button"
                          onClick={() => update("date", "")}
                          className="inline-flex min-h-12 items-center gap-1.5 px-2 text-sm font-semibold text-slate underline underline-offset-4 hover:text-ink"
                        >
                          <X className="size-4" aria-hidden="true" /> Clear date
                        </button>
                      )}
                    </div>
                    <FieldError id="err-date" msg={errors.date} />
                    <label className="mt-2 flex min-h-12 items-center gap-3 text-ink">
                      <input
                        type="checkbox"
                        checked={q.flexibleDates}
                        onChange={(e) => update("flexibleDates", e.target.checked)}
                        className="size-5 accent-[var(--teal-deep)]"
                      />
                      I'm flexible on dates
                    </label>
                  </div>
                  <fieldset>
                    <legend className="text-[1.0625rem] font-semibold text-ink">
                      Preferred time
                    </legend>
                    <p className="mt-0.5 text-sm text-muted-ink">{quoteContent.timeWindowsNote}</p>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {windows.map((w) => (
                        <Choice
                          key={w.id}
                          name="time"
                          value={w.id}
                          label={w.label}
                          sub={w.range}
                          checked={q.time === w.id}
                          onChange={(x) => update("time", x)}
                        />
                      ))}
                    </div>
                    {q.time && (
                      <button
                        type="button"
                        onClick={() => update("time", "")}
                        className="mt-2 inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-semibold text-slate underline underline-offset-4 hover:text-ink"
                      >
                        <X className="size-4" aria-hidden="true" /> Clear time
                      </button>
                    )}
                  </fieldset>
                  <p className="flex gap-3 rounded-md border border-line-light bg-stone p-3.5 text-sm text-ink sm:text-base">
                    <Info className="mt-0.5 size-5 shrink-0 text-teal-deep" aria-hidden="true" />
                    <span>{quoteContent.appointmentNotice}</span>
                  </p>
                </Group>

                {/* 5 Contact */}
                <Group id="sec-e" n="05" title="Contact" note="How Bob reaches you.">
                  <p id="contact-note" className="text-slate">
                    {quoteContent.contactNote}
                  </p>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <div className="sm:col-span-2 sm:max-w-sm">
                      <label htmlFor="q-first" className="font-semibold text-ink">
                        First name
                        <Req />
                      </label>
                      <input
                        id="q-first"
                        value={q.firstName}
                        onChange={(e) => update("firstName", e.target.value)}
                        autoComplete="given-name"
                        autoCapitalize="words"
                        enterKeyHint="next"
                        maxLength={60}
                        aria-invalid={!!errors.firstName}
                        aria-describedby={describe(null, "firstName")}
                        className={`${input} ${err("firstName")}`}
                      />
                      <FieldError id="err-firstName" msg={errors.firstName} />
                    </div>
                    <div>
                      <label htmlFor="q-phone" className="font-semibold text-ink">
                        Phone number
                        <Req />
                      </label>
                      <input
                        id="q-phone"
                        type="tel"
                        inputMode="tel"
                        value={q.phone}
                        onChange={(e) => update("phone", e.target.value)}
                        autoComplete="tel"
                        enterKeyHint="next"
                        placeholder="(770) 555-0123"
                        maxLength={20}
                        aria-invalid={!!errors.phone}
                        aria-describedby={describe("contact-note", "phone")}
                        className={`${input} ${err("phone")}`}
                      />
                      <FieldError id="err-phone" msg={errors.phone} />
                    </div>
                    <div>
                      <label htmlFor="q-email" className="font-semibold text-ink">
                        Email address
                        <Req />
                      </label>
                      <input
                        id="q-email"
                        type="email"
                        inputMode="email"
                        value={q.email}
                        onChange={(e) => update("email", e.target.value)}
                        autoComplete="email"
                        enterKeyHint="go"
                        autoCapitalize="off"
                        spellCheck={false}
                        placeholder="name@example.com"
                        maxLength={254}
                        aria-invalid={!!errors.email}
                        aria-describedby={describe("contact-note", "email")}
                        className={`${input} ${err("email")}`}
                      />
                      <FieldError id="err-email" msg={errors.email} />
                    </div>
                  </div>
                </Group>

                {/* 6 Additional details */}
                <Group
                  id="sec-f"
                  n="06"
                  title="Additional details"
                  tag="Optional"
                  note="Helps Bob prepare. Skip it if you like."
                >
                  <div className="rounded-md border border-line-light bg-white">
                    <button
                      type="button"
                      onClick={() => setMoreOpen((o) => !o)}
                      aria-expanded={moreOpen}
                      aria-controls="more-details"
                      className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left"
                    >
                      <span className="min-w-0">
                        <span className="font-semibold text-ink">
                          Additional details (make and model, condition, notes)
                        </span>
                        {!moreOpen && q.service && (
                          <span className="mt-0.5 block text-sm text-slate">
                            Preferred service: <strong className="text-ink">{q.service}</strong>
                          </span>
                        )}
                      </span>
                      <ChevronDown
                        className={`size-5 shrink-0 transition-transform duration-(--motion-fast) ${moreOpen ? "rotate-180" : ""}`}
                        aria-hidden="true"
                      />
                    </button>
                    {moreOpen && (
                      <div
                        id="more-details"
                        className="grid gap-5 border-t border-line-light p-4 sm:grid-cols-2"
                      >
                        <div>
                          <label htmlFor="q-make" className="font-semibold text-ink">
                            Vehicle make and model
                          </label>
                          <input
                            id="q-make"
                            value={q.makeModel}
                            onChange={(e) => update("makeModel", e.target.value)}
                            placeholder="e.g. Honda Pilot"
                            maxLength={80}
                            className={input}
                          />
                        </div>
                        <div>
                          <label htmlFor="q-service" className="font-semibold text-ink">
                            Preferred service
                          </label>
                          <select
                            id="q-service"
                            value={q.service}
                            onChange={(e) => update("service", e.target.value)}
                            className={input}
                          >
                            <option value="">Not sure yet</option>
                            {services.map((s) => (
                              <option key={s.id} value={s.name}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <label htmlFor="q-cond" className="font-semibold text-ink">
                            Vehicle condition
                          </label>
                          <input
                            id="q-cond"
                            value={q.condition}
                            onChange={(e) => update("condition", e.target.value)}
                            placeholder="e.g. lots of dog hair in the back"
                            maxLength={200}
                            className={input}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label htmlFor="q-notes" className="font-semibold text-ink">
                            Additional notes
                          </label>
                          <textarea
                            id="q-notes"
                            value={q.notes}
                            onChange={(e) => update("notes", e.target.value)}
                            rows={3}
                            maxLength={1000}
                            className={`${input} py-3`}
                          />
                        </div>
                        <label className="flex min-h-12 items-center gap-3 text-ink sm:col-span-2">
                          <input
                            type="checkbox"
                            checked={q.recurring}
                            onChange={(e) => update("recurring", e.target.checked)}
                            className="size-5 accent-[var(--teal-deep)]"
                          />
                          I'm interested in recurring service
                        </label>
                      </div>
                    )}
                  </div>
                </Group>

                <button
                  type="button"
                  onClick={reset}
                  className="mx-auto block min-h-11 px-2 text-sm font-semibold text-slate underline underline-offset-4 hover:text-ink sm:hidden"
                >
                  Start over
                </button>
                {/* Phones: the action stays within thumb reach while scrolling, and steps aside while the
                    keyboard is open so it never covers the field being edited. */}
                {status.kind === "failed" && status.outcome.error === "invalid_input" && (
                  <SubmitFailure outcome={status.outcome} />
                )}
                <div
                  className={`bleed sticky bottom-0 z-20 flex items-center gap-3 border-t border-line-light bg-paper/95 py-2.5 backdrop-blur-md sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none md:pl-[calc(12.5rem+2rem)] ${typing ? "max-sm:hidden" : ""}`}
                  style={{ paddingBottom: "max(0.625rem, env(safe-area-inset-bottom))" }}
                >
                  <p
                    className="min-w-0 shrink text-xs leading-tight font-semibold text-slate sm:hidden"
                    aria-live="polite"
                  >
                    {missing === 0 ? "Ready to review" : `${missing} required to go`}
                  </p>
                  <button
                    type="submit"
                    className={btn({
                      variant: "primary",
                      size: "lg",
                      className: "ml-auto max-sm:min-h-12 max-sm:px-5 sm:ml-0",
                    })}
                  >
                    Review my request <Arrow />
                  </button>
                  <button
                    type="button"
                    onClick={reset}
                    className="hidden min-h-12 px-2 text-sm font-semibold text-slate underline underline-offset-4 hover:text-ink sm:inline-block"
                  >
                    Start over
                  </button>
                </div>
              </form>

              <aside className="min-w-0" aria-label="Helpful photos">
                <div className="space-y-5 lg:sticky lg:top-28">
                  <div className="hidden border-l-2 border-teal-deep pl-5 lg:block">
                    <p className="eyebrow text-teal-deep">How it works</p>
                    <ol className="mt-3 space-y-3 text-slate">
                      <li>
                        <strong className="text-ink">1.</strong> Tell Bob about your vehicle and how
                        to reach you.
                      </li>
                      <li>
                        <strong className="text-ink">2.</strong> Review your details, then choose
                        “Request my quote”.
                      </li>
                      <li>
                        <strong className="text-ink">3.</strong> Bob contacts you to confirm pricing
                        and availability.
                      </li>
                    </ol>
                  </div>
                  <div className="rounded-md bg-stone p-5">
                    <p className="flex items-center gap-2 font-display text-xl font-bold text-ink">
                      <Camera className="size-5 text-teal-deep" aria-hidden="true" /> Helpful photos
                    </p>
                    <ul className="mt-3 space-y-1.5" aria-live="polite">
                      {tips.map((t) => (
                        <li key={t} className="flex gap-2 text-slate">
                          <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-teal-deep" />
                          {t}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-3 text-sm text-muted-ink">{quoteContent.photoFollowUp}</p>
                  </div>
                </div>
              </aside>
            </div>
          )}

          {stage === "review" && (
            <ReviewStage
              q={q}
              status={status}
              onEdit={() => {
                setStage("form");
                goTop();
              }}
              onSend={send}
              onToken={setToken}
              tokenResets={tokenResets}
              needsToken={!DEMO_MODE && !token}
            />
          )}

          {stage === "done" && submitted && (
            <DoneStage
              q={submitted}
              mode={doneMode}
              inquiryId={demoInquiryId}
              reference={reference}
              onNew={() => {
                reset();
                goTop();
              }}
            />
          )}
        </div>
      </section>
    </>
  );
}

function ReviewStage({
  q,
  status,
  onEdit,
  onSend,
  onToken,
  tokenResets,
  needsToken,
}: {
  q: QuoteState;
  status: Status;
  onEdit: () => void;
  onSend: () => void;
  onToken: (t: string) => void;
  tokenResets: number;
  needsToken: boolean;
}) {
  const rows = quoteSummary(q, windows);
  const email = buildQuoteEmail(q, business.email, windows);
  const sending = status.kind === "sending";
  const wait = useRetryWait(status.kind === "failed" ? status.outcome : null);
  const failed = status.kind === "failed" ? status.outcome : null;
  const closed = failed ? !canRetry(failed) : false;
  const waiting = wait > 0;
  return (
    <div className="mx-auto max-w-3xl">
      <p className="eyebrow text-teal-deep">Review your request</p>
      <h2 className="h-section mt-2 text-ink">Does everything look right?</h2>
      <p className="mt-2 text-slate">
        Nothing has been sent yet. Check your answers, then choose “Request my quote”.
      </p>
      <dl className="mt-6 divide-y divide-line-light rounded-md border border-line-light bg-white">
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="grid gap-1 px-5 py-3.5 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-4"
          >
            <dt className="text-sm font-semibold text-muted-ink">{label}</dt>
            <dd className="min-w-0 break-words whitespace-pre-wrap text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 flex gap-3 rounded-md border border-line-light bg-stone p-4 text-ink">
        <Info className="mt-0.5 size-5 shrink-0 text-teal-deep" aria-hidden="true" />
        <span>{quoteContent.appointmentNotice}</span>
      </p>
      {status.kind === "failed" && (
        <div className="mt-5">
          <SubmitFailure outcome={status.outcome} secondsLeft={wait} />
        </div>
      )}
      <Turnstile onToken={onToken} resetKey={tokenResets} />
      <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={onSend}
          disabled={sending || needsToken || waiting || closed}
          aria-busy={sending}
          className={btn({ variant: "primary", size: "lg" })}
        >
          {sending
            ? "Sending…"
            : waiting
              ? `Try again in ${wait}s`
              : failed
                ? "Try again"
                : "Request my quote"}{" "}
          {!sending && !waiting && <Arrow />}
        </button>
        <button
          type="button"
          onClick={onEdit}
          disabled={sending}
          className={btn({ variant: "outlineLight", size: "lg" })}
        >
          <Pencil className="size-4" aria-hidden="true" /> Edit my details
        </button>
      </div>
      {DEMO_MODE && (
        <details className="mt-8 rounded-md border border-dashed border-input bg-white">
          <summary className="flex min-h-12 cursor-pointer items-center px-5 text-sm font-semibold text-ink">
            Demonstration: preview the email Bob would receive
          </summary>
          <div className="border-t border-line-light p-5 text-sm">
            <p className="text-muted-ink">Nothing is sent in this demonstration.</p>
            <dl className="mt-3 grid gap-1 sm:grid-cols-[6rem_minmax(0,1fr)]">
              <dt className="font-medium text-slate/70">To</dt>
              <dd className="break-all text-ink">{email.to}</dd>
              <dt className="font-medium text-slate/70">Reply-To</dt>
              <dd className="break-all text-ink">{email.replyTo}</dd>
              <dt className="font-medium text-slate/70">Subject</dt>
              <dd className="break-words text-ink">{email.subject}</dd>
            </dl>
            <pre className="mt-4 overflow-x-auto whitespace-pre-wrap rounded-md bg-paper p-4 font-mono text-[0.82rem] leading-relaxed text-ink">
              {email.body}
            </pre>
          </div>
        </details>
      )}
    </div>
  );
}

function DoneStage({
  q,
  mode,
  inquiryId,
  reference,
  onNew,
}: {
  q: QuoteState;
  mode: "demo" | "live";
  inquiryId: string | null;
  reference?: string | undefined;
  onNew: () => void;
}) {
  const demo = mode === "demo";
  const date = formatPreferredDate(q.date);
  const time = windows.find((w) => w.id === q.time);
  const summary: [string, string][] = (
    [
      [
        "Vehicle",
        [VEHICLES.find((v) => v.id === q.vehicle)?.label, q.makeModel.trim()]
          .filter(Boolean)
          .join(" · "),
      ],
      ["Service or concern", q.service || CONCERNS.find((c) => c.id === q.concern)?.label || ""],
      ["Location", q.location.trim()],
    ] as [string, string][]
  ).filter(([, v]) => v);
  const pref = [
    date,
    time ? `${time.label} (${time.range})` : "",
    q.flexibleDates ? "flexible on dates" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div
      className="on-dark mx-auto max-w-2xl rounded-md bg-ink p-7 text-white sm:p-10"
      role="status"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-12 place-items-center rounded-full border-2 border-teal text-teal">
          <Check className="size-6" aria-hidden="true" />
        </span>
        {demo ? (
          <span className="rounded-full border border-dashed border-mist px-3 py-1 text-sm font-semibold text-mist">
            Demonstration · fictional local test data
          </span>
        ) : STAGING ? (
          <span className="rounded-full border border-dashed border-mist px-3 py-1 text-sm font-semibold text-mist">
            Staging test · use fictional details only
          </span>
        ) : null}
      </div>
      <h2 className="h-section mt-5">
        {demo
          ? quoteContent.demoHeading
          : quoteContent.successHeading.replace("{firstName}", q.firstName.trim())}
      </h2>
      <p className="mt-3 text-lg text-mist">
        {demo ? quoteContent.demoBody : quoteContent.successBody}
      </p>
      <p className="mt-3 text-mist">
        Requesting a quote is not a confirmed appointment. Nothing is booked until you hear directly
        from Bob.
      </p>
      {reference && (
        <p className="mt-3 text-mist">
          Your reference: <span className="font-semibold text-white">{reference}</span>. Keep it if
          you contact Bob about this request.
        </p>
      )}
      {demo && (
        <p className="mt-3 text-mist">
          On the live website, this request will be delivered to Bob, and he'll contact you to
          discuss pricing and availability.
        </p>
      )}
      <dl className="mt-6 grid gap-x-6 gap-y-3 border-t border-line-dark pt-5 sm:grid-cols-3">
        {summary.map(([l, v]) => (
          <div key={l} className="min-w-0">
            <dt className="eyebrow text-teal">{l}</dt>
            <dd className="mt-1 break-words text-white">{v}</dd>
          </div>
        ))}
      </dl>
      {pref && (
        <div className="mt-6 rounded-md border border-line-dark p-4">
          <p className="eyebrow text-teal">Your preferred appointment</p>
          <p className="mt-1.5 text-white">{pref}</p>
          <p className="mt-1.5 text-sm text-mist">A preference only — not a confirmed booking.</p>
        </div>
      )}
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Link to="/" className={btn({ variant: "teal", size: "lg" })}>
          Return Home <Arrow />
        </Link>
        <button
          type="button"
          onClick={onNew}
          className={btn({ variant: "outlineDark", size: "lg" })}
        >
          Start a new request
        </button>
      </div>
      {demo && inquiryId && (
        <p className="mt-6 rounded-md border border-dashed border-line-dark p-4 text-sm text-mist">
          Demonstration:{" "}
          <Link
            to="/manager/inquiries/$id"
            params={{ id: inquiryId }}
            className="font-semibold text-teal underline underline-offset-4"
          >
            see how Bob receives this request
          </Link>{" "}
          in his Business Manager (shown with fictional contact details).
        </p>
      )}
      <p className="mt-6 text-sm text-mist">
        Prefer to talk?{" "}
        <ContactAction kind="call" className="font-semibold text-teal underline underline-offset-4">
          Call
        </ContactAction>{" "}
        or{" "}
        <ContactAction kind="text" className="font-semibold text-teal underline underline-offset-4">
          text
        </ContactAction>{" "}
        {business.phoneDisplay}.
      </p>
    </div>
  );
}
