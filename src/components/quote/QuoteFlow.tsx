import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AlertCircle, ArrowLeft, Check, Loader2 } from "lucide-react";
import { quoteContent, services as contentServices } from "@/content";
import { DEMO_MODE } from "@/config/demo";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { Turnstile } from "@/components/site/Turnstile";
import { EarlierRequest } from "@/features/inquiry/EarlierRequest";
import { SubmitFailure, TroubleSending } from "@/features/inquiry/SubmitFailure";
import { canRetry, useRetryWait, type FailedOutcome } from "@/features/inquiry/errors";
import {
  cleanPartnerRef,
  inquirySubmitter,
  newSubmissionId,
  type InquirySubmitter,
  type PricingChangedInfo,
  type SubmitOutcome,
} from "@/features/inquiry/submit";
import { recordQuoteDemo } from "@/features/manager/from-website";
import { EMPTY_QUOTE, isoToLocalDate } from "@/features/quote/message";
import type { QuoteInquiryInput } from "@/shared/inquiry";
import {
  EMPTY_FORM,
  FIELD_LABELS,
  FIELD_STEP,
  STEPS,
  STEP_FIELDS,
  STEP_SHORT,
  STEP_STATE_KEY,
  STEP_TITLES,
  estimateDisplay,
  firstInvalidStep,
  reconcile,
  serverFieldErrors,
  toPricedInput,
  validateStep,
  visibleUpgrade,
  vehicleLabel,
  type FieldId,
  type FormErrors,
  type QuoteForm,
  type StepId,
} from "@/features/quote/flow";
import {
  fetchLivePricing,
  fetchTravelMiles,
  getPublicPricing,
  quoteView,
  selectableServices,
  type PublicPricing,
} from "@/features/quote/pricing-client";
import {
  HELP_ME_CHOOSE,
  isServiceChosen,
  isZip,
  type Estimate,
  type EstimateSeen,
  type PricingConfig,
} from "@/shared/pricing";
import { PHOTO_TOKEN_RE } from "@/shared/photo";
import { usePhotos, type PhotoOptions } from "@/features/photos/use-photos";
import { EstimatePanel } from "./Estimate";
import { PhotoUploader } from "./PhotoUploader";
import { StepAddress } from "./StepAddress";
import { StepTime } from "./StepTime";
import { FinalSummary } from "./FinalSummary";
import { StepDetail } from "./StepDetail";
import { StepDetails } from "./StepDetails";
import { StepVehicle } from "./StepVehicle";
import { Success, type SuccessData } from "./Success";
import { Notices } from "./ui";

export interface QuoteFlowProps {
  /** Stable service id from a service link (?service=...). Preselects, never forces. */
  initialService?: string | undefined;
  /** Partner quote-link code from the address (?ref=...): sent with the request, never shown. */
  partnerRef?: string | undefined;
  /** "Send a friend" code from the address (?fr=...): sent with the request, never shown. */
  friendCode?: string | undefined;
  /** Injection points for tests. Defaults are the real build-time pricing and submitter. */
  pricing?: PublicPricing;
  submitter?: InquirySubmitter;
  fetchLive?: typeof fetchLivePricing;
  /** Injection points for the photo upload in tests. */
  photoOptions?: Pick<PhotoOptions, "api" | "compress">;
  /** Lets the page shell show its full heading on step 1 and a compact one afterwards. */
  onStepChange?: (step: StepId) => void;
}

type Status = { kind: "idle" } | { kind: "sending" } | { kind: "failed"; outcome: FailedOutcome };

/** Set after a `pricing_changed` answer: the customer must review the updated estimate before resending. */
interface PriceChange {
  reviewed: boolean;
  /** The Worker's own answer, used only while the live pricing could not be loaded. */
  fallback: PricingChangedInfo | null;
}

const useMediaQuery = (query: string) => {
  const [m, setM] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return m;
};

const PATCH_FIELD: Partial<Record<keyof QuoteForm, FieldId>> = {
  vehicle: "vehicle",
  makeModel: "makeModel",
  serviceId: "service",
  extraIds: "extras",
  additionalVehicle: "additionalVehicle",
  vehicle2: "vehicle2",
  makeModel2: "makeModel2",
  time: "time",
  notes: "notes",
  street: "street",
  city: "city",
  zip: "zip",
  date: "date",
  firstName: "firstName",
  lastName: "lastName",
  phone: "phone",
  contactPreference: "contactPreference",
  email: "email",
};

/**
 * Moves focus to the field's input (or its first input for a group). Returns false when the field is not in
 * the page (yet), so the caller can retry once the step has rendered.
 */
function focusField(f: FieldId): boolean {
  const el =
    document.querySelector<HTMLElement>(`#quote-form [data-field="${f}"]`) ??
    // A collapsed optional section: focus the control that opens it.
    document.querySelector<HTMLElement>(`#quote-form [data-field="${f}-toggle"]`);
  if (!el) return false;
  const target = el.matches("input,select,textarea,button,[tabindex]")
    ? el
    : el.querySelector<HTMLElement>("input:not(:disabled),button,select,textarea");
  if (!target) return false;
  target.focus({ preventScroll: true });
  if (document.activeElement !== target) return false;
  // Keep the field visible: below the sticky header (about 5rem) and above the bottom edge / keyboard.
  const r = target.getBoundingClientRect();
  const top = headerBottom() + 12;
  if (r.top < top || r.bottom > window.innerHeight - 24)
    window.scrollBy({
      top: r.top - top - Math.max(0, (window.innerHeight - top - r.height) / 3),
      behavior: "instant",
    });
  return true;
}

/** Bottom edge of the sticky site header, so scrolled-to content is never hidden under it. */
function headerBottom(): number {
  const h = document.querySelector<HTMLElement>("header");
  const r = h?.getBoundingClientRect();
  return r && r.bottom > 0 ? r.bottom : 0;
}

/** Native history entries per step, so the browser Back button moves between steps (no personal data in them). */
const STEP_KEY = STEP_STATE_KEY;
/** The step of the entry each step entry was pushed from, so the in-page Back only uses history.back() when it lands on the right step. */
const PREV_KEY = "bmdQuotePrev";
function pushStepEntry(s: StepId, prev: StepId) {
  try {
    const st = (window.history.state ?? {}) as Record<string, unknown>;
    const idx =
      typeof st["__TSR_index"] === "number" ? (st["__TSR_index"] as number) + 1 : undefined;
    const key = Math.random().toString(36).slice(2, 8);
    window.history.pushState(
      {
        ...st,
        key,
        __TSR_key: key,
        ...(idx !== undefined ? { __TSR_index: idx } : {}),
        [STEP_KEY]: s,
        [PREV_KEY]: prev,
      },
      "",
    );
  } catch {
    /* history unavailable: the in-page Back button still works */
  }
}
function stepFromHistory(): StepId {
  const v = (window.history.state as Record<string, unknown> | null)?.[STEP_KEY];
  return STEPS.find((s) => s === v) ?? 1;
}
/** The step of the entry before this one (what history.back() would show), or null when unknown. */
function prevStepFromHistory(): StepId | null {
  const v = (window.history.state as Record<string, unknown> | null)?.[PREV_KEY];
  return STEPS.find((s) => s === v) ?? null;
}
/** Marks the current entry as step 1 with nothing before it (a fresh flow, whatever an earlier visit left here). */
function resetStepEntry() {
  try {
    const st = window.history.state as Record<string, unknown> | null;
    if (st && (st[STEP_KEY] !== undefined || st[PREV_KEY] !== undefined)) {
      const { [PREV_KEY]: _prev, ...rest } = st;
      window.history.replaceState({ ...rest, [STEP_KEY]: 1 }, "");
    }
  } catch {
    /* ignore */
  }
}

function initialForm(config: PricingConfig, service?: string): QuoteForm {
  const ok = service && selectableServices(config).some((s) => s.id === service);
  return { ...EMPTY_FORM, ...(ok ? { serviceId: service } : {}) };
}

export function QuoteFlow({
  initialService,
  partnerRef,
  friendCode,
  pricing: pricingProp,
  submitter = inquirySubmitter,
  fetchLive = fetchLivePricing,
  onStepChange,
  photoOptions,
}: QuoteFlowProps) {
  const [pricing, setPricing] = useState<PublicPricing>(() => pricingProp ?? getPublicPricing());
  const config = pricing.config;
  const [form, setForm] = useState<QuoteForm>(() => initialForm(pricing.config, initialService));
  const [step, setStep] = useState<StepId>(1);
  // The step count leads the tab title so screen-reader users and tab switchers know where they are.
  const baseTitle = useRef("");
  useEffect(() => {
    if (!baseTitle.current) baseTitle.current = document.title;
    document.title = `Step ${step} of 5: ${STEP_TITLES[step]} | ${baseTitle.current}`;
    return () => {
      document.title = baseTitle.current;
    };
  }, [step]);
  const [errors, setErrors] = useState<FormErrors>({});
  const [notices, setNotices] = useState<string[]>([]);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [change, setChange] = useState<PriceChange | null>(null);
  const [done, setDone] = useState<SuccessData | null>(null);
  const [token, setToken] = useState("");
  const [tokenResets, setTokenResets] = useState(0);
  // Starting a photo upload spends the spam-check token; the widget then fetches a fresh one for sending.
  const tokenRef = useRef("");
  tokenRef.current = token;
  const takeToken = useCallback(() => {
    if (DEMO_MODE) return "";
    const t = tokenRef.current;
    if (!t) return null;
    tokenRef.current = "";
    setToken("");
    setTokenResets((n) => n + 1);
    return t;
  }, []);
  const photos = usePhotos({ ...photoOptions, takeToken });
  const [announce, setAnnounce] = useState("");
  const [focusReq, setFocusReq] = useState<{ field: FieldId; n: number; landing: boolean } | null>(
    null,
  );
  /**
   * The random id of this request (no personal data; held in memory only). It stays the same while the outcome
   * of a send is uncertain, so the server recognises a resend of the same request and answers with the original
   * reference instead of storing a second one. It changes only after success, or when the customer deliberately
   * chooses to send their changes as a new request.
   */
  const submissionId = useRef(newSubmissionId());
  /** What was shown for the FIRST send under the current id, kept to acknowledge that request if it was stored. */
  const firstSent = useRef<{
    id: string;
    /** The exact request sent first (kept in memory only, like the form), so it can be acknowledged by replaying it. */
    input: QuoteInquiryInput;
    data: Omit<SuccessData, "reference" | "demo" | "inquiryId">;
  } | null>(null);
  const [separate, setSeparate] = useState(false);
  const [keeping, setKeeping] = useState(false);
  /** True while the customer is changing an earlier answer from the summary: Continue becomes "back to summary". */
  const [fromSummary, setFromSummary] = useState(false);
  const sending = useRef(false);
  const doneRef = useRef(false);
  // The address (?service=) is only known in the browser, so anything that depends on it is shown after hydration.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(true);
    // A fresh flow always starts at step 1, whatever step a previous visit left in this history entry.
    resetStepEntry();
  }, []);
  const topRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);
  const focusPending = useRef(false);
  const desktop = useMediaQuery("(min-width: 1024px)");

  /* ---------------------------------------------------------------- derived pricing view */
  const zipOk = isZip(form.zip.trim());
  // The full address, once typed, gives a closer distance than the ZIP (live site only).
  const street = form.street.trim();
  const city = form.city.trim();
  const addressKey =
    !DEMO_MODE && config.travel.kind === "mileage" && street.length >= 3 && city && zipOk
      ? JSON.stringify([street, city, form.zip.trim()])
      : "";
  const [byAddress, setByAddress] = useState<{ key: string; miles: number; sig: string } | null>(
    null,
  );
  // Looked up once the address step is done, so the estimate on the service step includes travel.
  const pastAddress = step > 1;
  useEffect(() => {
    if (!addressKey || !pastAddress) return;
    let live = true;
    const t = window.setTimeout(() => {
      const [s, c, z] = JSON.parse(addressKey) as [string, string, string];
      void fetchTravelMiles({ street: s, city: c, zip: z }).then((r) => {
        if (live && r) setByAddress({ key: addressKey, ...r });
      });
    }, 900);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [addressKey, pastAddress]);
  const exact = byAddress && byAddress.key === addressKey ? byAddress : null;
  const view = useMemo(
    () =>
      quoteView(config, {
        oneWayMiles: exact?.miles,
        vehicle: form.vehicle,
        serviceId: form.serviceId,
        extraIds: form.extraIds,
        zip: zipOk ? form.zip.trim() : undefined,
      }),
    [config, form.vehicle, form.serviceId, form.extraIds, form.zip, zipOk, exact?.miles],
  );
  const fallback = change?.fallback ?? null;
  const estimate: Estimate = fallback?.estimate ?? view.estimate;
  const seen: EstimateSeen = fallback?.estimate
    ? { subtotalCents: fallback.estimate.subtotalCents, totalCents: fallback.estimate.totalCents }
    : view.seen;
  const versionToSend = fallback?.pricingVersion ?? pricing.pricingVersion;
  const serviceName =
    config.services.find((s) => s.id === form.serviceId)?.name ??
    (form.serviceId === HELP_ME_CHOOSE ? "Help me choose" : "");
  const extraNames = useMemo(
    () => Object.fromEntries(config.extras.map((e) => [e.id, e.name])),
    [config.extras],
  );
  const display = useMemo(
    () => estimateDisplay(estimate, { vehicle: form.vehicle, serviceName, extraNames }),
    [estimate, form.vehicle, serviceName, extraNames],
  );
  const hasService = !!form.serviceId;
  const blocked = !!fallback && (!fallback.estimate || fallback.problems.length > 0);

  /* ------------------------------------------------------------------------ state updates */
  const clearErrorsFor = (keys: (keyof QuoteForm)[]) =>
    setErrors((e) => {
      const n = { ...e };
      for (const k of keys) {
        const f = PATCH_FIELD[k];
        if (f) delete n[f];
      }
      if (keys.includes("contactPreference")) delete n.email;
      // Unticking the second vehicle hides its fields, so their errors go with them.
      if (keys.includes("additionalVehicle")) {
        delete n.vehicle2;
        delete n.makeModel2;
      }
      if (keys.includes("serviceId")) {
        delete n.extras;
      }
      delete n.request; // a whole-request problem is stale as soon as anything is changed
      return n;
    });

  const patch = useCallback(
    (p: Partial<QuoteForm>) => {
      const keys = Object.keys(p) as (keyof QuoteForm)[];
      const pricingRelevant = keys.some((k) =>
        ["vehicle", "serviceId", "extraIds", "zip"].includes(k),
      );
      let next: QuoteForm = { ...form, ...p };
      if (keys.some((k) => ["vehicle", "serviceId", "extraIds"].includes(k))) {
        const r = reconcile(config, next);
        next = r.form;
        setNotices(r.notices);
      }
      setForm(next);
      clearErrorsFor(keys);
      if (pricingRelevant && change?.fallback) setChange({ ...change, fallback: null });
    },
    [form, config, change],
  );

  const chooseService = (id: string, via?: "upgrade") => {
    // Choosing another service while the upgrade suggestion is showing resolves it (never shown again).
    patch({
      serviceId: id,
      ...(via === "upgrade" || (visibleUpgrade(view, form) && id !== form.serviceId)
        ? { upgradeResolved: true }
        : {}),
    });
  };
  const toggleExtra = (id: string) =>
    patch({
      extraIds: form.extraIds.includes(id)
        ? form.extraIds.filter((x) => x !== id)
        : [...form.extraIds, id],
    });

  /* --------------------------------------------------------------------------- navigation */
  // The page shell resizes its heading in the SAME update as the step, so the scroll below lands on the final layout.
  const stepRef = useRef<StepId>(1);
  const go = useCallback(
    (s: StepId, fromHistory = false) => {
      if (!fromHistory && s !== stepRef.current) pushStepEntry(s, stepRef.current);
      stepRef.current = s;
      onStepChange?.(s);
      setStep(s);
      if (s === 5) setFromSummary(false);
      setStatus((st) => (st.kind === "sending" ? st : { kind: "idle" }));
    },
    [onStepChange],
  );
  /** The in-page Back button: undo our own history entry when there is one, so Back never stacks entries. */
  const goBack = (s: StepId) => {
    // Only when the entry before this one IS the step asked for: after a jump (an "Edit" on the summary, a
    // refused field on an earlier step) the entry before is a different step and history.back() would land there.
    if (stepFromHistory() === stepRef.current && prevStepFromHistory() === s) {
      // Show the step now; the history move afterwards only keeps the browser's entries in step.
      go(s, true);
      window.history.back();
      return;
    }
    go(s);
  };

  // Browser Back/Forward moves between steps; every answer stays in state.
  useEffect(() => {
    const onPop = () => {
      if (sending.current || doneRef.current) return;
      const s = stepFromHistory();
      if (s !== stepRef.current) go(s, true);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [go]);

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    // Instant, never animated: the new step starts at its own heading with the compact progress above it.
    headingRef.current?.focus({ preventScroll: true });
    // A pending field focus (an Edit action or an error) scrolls to its own field: do not scroll away from it.
    if (focusPending.current) return;
    // After the page shell has finished resizing its heading (next frame), so the scroll lands on the final layout.
    const raf = window.requestAnimationFrame(() =>
      topRef.current?.scrollIntoView({ block: "start", behavior: "instant" }),
    );
    return () => window.cancelAnimationFrame(raf);
  }, [step, done]);

  // Focus moves only after the step that holds the field has rendered (this effect runs after the commit that
  // changed `step`, and after the heading effect above, so the field wins). If the field is still not there
  // (a conditional section), try once more on the next frame, then fall back to the error summary.
  useEffect(() => {
    if (!focusReq) return;
    focusPending.current = false;
    // The error summary first (clear of the sticky header), then the field, scrolled only if it is still hidden.
    const summary = summaryRef.current;
    summary?.scrollIntoView({ block: "start", behavior: "instant" });
    // After a refusal with several problems: the summary (with a link to each) is the place to land, so it stays
    // in view even on a short phone screen. One problem, or a field the customer asked for (a summary link, an
    // Edit button): go straight to that field.
    if (focusReq.landing && summary && summary.querySelectorAll("li").length > 1) {
      summary.focus({ preventScroll: true });
      return;
    }
    if (focusField(focusReq.field)) return;
    const raf = window.requestAnimationFrame(() => {
      if (!focusField(focusReq.field)) summaryRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [focusReq]);

  /** `landing`: arriving at errors (Continue or Send refused); not set when the customer chose the field. */
  const requestFocus = (field: FieldId, landing = false) => {
    focusPending.current = true;
    setFocusReq((r) => ({ field, n: (r?.n ?? 0) + 1, landing }));
  };

  function next() {
    const errs = validateStep(step, form, config);
    // Replace this step's errors only: a refusal the server gave for a later step stays until it is fixed.
    setErrors((e) => {
      const keep = { ...e };
      for (const f of STEP_FIELDS[step]) delete keep[f];
      return { ...keep, ...errs };
    });
    const first = STEP_FIELDS[step].find((f) => errs[f]);
    if (first) {
      requestFocus(first, true);
      return;
    }
    go((step + 1) as StepId);
  }

  /**
   * After changing an answer from the summary: check THIS step, then go straight back to the summary. If the
   * change made another earlier answer invalid (for example a new vehicle the chosen service is not offered
   * for), go to that step instead; the notice there says why. Nothing else is asked again.
   */
  function returnToSummary() {
    const errs = validateStep(step, form, config);
    setErrors((e) => {
      const keep = { ...e };
      for (const f of STEP_FIELDS[step]) delete keep[f];
      return { ...keep, ...errs };
    });
    const first = STEP_FIELDS[step].find((f) => errs[f]);
    if (first) {
      requestFocus(first, true);
      return;
    }
    for (const s of STEPS.slice(0, -1)) {
      if (s === step) continue;
      if (Object.keys(validateStep(s, form, config)).length) {
        go(s);
        return;
      }
    }
    go(5);
  }

  /* ----------------------------------------------------------------- polite announcements */
  const announceText = useMemo(
    () => (step < 3 || !hasService ? "" : `${notices.join(" ")} ${display.announcement}`.trim()),
    [step, hasService, notices, display.announcement],
  );
  useEffect(() => {
    if (!announceText) return;
    const t = window.setTimeout(() => setAnnounce(announceText), 700);
    return () => window.clearTimeout(t);
  }, [announceText]);

  /* ----------------------------------------------------------------------------- submit */
  async function send() {
    if (sending.current) return; // duplicate-tap guard: only one request in flight
    const bad = firstInvalidStep(form, config);
    if (bad) {
      setErrors(bad.errors);
      go(bad.step);
      const f = STEP_FIELDS[bad.step].find((x) => bad.errors[x]);
      if (f) requestFocus(f, true);
      return;
    }
    if (blocked || (change && !change.reviewed)) return;
    sending.current = true;
    setStatus({ kind: "sending" });
    const sentData = snapshot();
    const input = {
      ...toPricedInput(form, {
        submissionId: submissionId.current,
        pricingVersion: versionToSend,
        seen,
        // A malformed code is dropped here, never sent (the Worker would reject the whole request).
        partnerRef: cleanPartnerRef(partnerRef),
      }),
      ...(friendCode ? { friendCode } : {}),
      ...(exact ? { travel: { miles: exact.miles, sig: exact.sig } } : {}),
      ...(PHOTO_TOKEN_RE.test(photos.token) ? { photoToken: photos.token } : {}),
    };
    if (firstSent.current?.id !== submissionId.current)
      firstSent.current = { id: submissionId.current, input, data: sentData };
    let res;
    try {
      res = await submitter.submit(input, token);
    } catch {
      res = { ok: false as const, error: "network" as const };
    }
    if (!res.ok) {
      setStatus({ kind: "failed", outcome: res });
      setToken("");
      setTokenResets((n) => n + 1); // Turnstile tokens are single-use
      // The id is KEPT on every failure: after an uncertain result (lost answer) a resend must be recognised as
      // the same request. A `conflict` means the earlier version WAS stored; the customer decides what to do
      // (see EarlierRequest), and a new id is only issued if they choose to send the changes as a new request.
      if (res.error === "invalid_input") {
        // The server refused named fields: nothing was stored, every answer is kept. Show the errors, go to
        // the earliest step that has one and focus its first field once that step has rendered. The same
        // submission id is kept: a refused submission was never stored, so the corrected retry is the first.
        const errs = serverFieldErrors(res.fields, form);
        const bad = (Object.keys(errs) as FieldId[]).map(FIELD_STEP);
        const s = Math.min(...bad) as StepId;
        const first = STEP_FIELDS[s].find((f) => errs[f]);
        setErrors(errs);
        go(s);
        if (first) requestFocus(first, true);
      }
      if (res.error === "pricing_changed") await onPricingChanged(res.pricing);
      sending.current = false;
      return;
    }
    // Success: only after the Worker (or the network-free demo submitter) accepted it.
    const demo = res.mode === "demo";
    const ref =
      res.mode === "live"
        ? (res.reference ?? "")
        : `DEMO-${submissionId.current.slice(0, 4).toUpperCase()}`;
    let inquiryId: string | null = null;
    if (demo) {
      const svc = contentServices.find((s) => s.id === form.serviceId)?.name ?? "";
      inquiryId = recordQuoteDemo(
        {
          ...EMPTY_QUOTE,
          vehicle: form.vehicle,
          location: `${form.city} ${form.zip}`,
          firstName: `${form.firstName} ${form.lastName}`.trim(),
          service: svc,
          date: form.date,
          time: form.time,
          makeModel: form.makeModel,
          notes: form.notes,
          condition: "",
        },
        quoteContent.timeWindows,
      ).id;
    }
    finish({ ...sentData, reference: ref, demo, inquiryId });
    sending.current = false;
  }

  /** Everything the acknowledgment shows about the request being sent (taken at the moment of sending). */
  function snapshot(): Omit<SuccessData, "reference" | "demo" | "inquiryId"> {
    return {
      firstName: form.firstName.trim(),
      vehicle: [vehicleLabel(form.vehicle), form.makeModel.trim()].filter(Boolean).join(" · "),
      vehicle2: form.additionalVehicle
        ? [vehicleLabel(form.vehicle2), form.makeModel2.trim()].filter(Boolean).join(" · ")
        : "",
      service: form.serviceId === HELP_ME_CHOOSE ? "Help me choose" : serviceName,
      location: `${form.street.trim()}, ${form.city.trim()} ${form.zip.trim()}`,
      extras: form.extraIds.map((id) => extraNames[id] ?? id),
      travelStatus:
        estimate.travel.status === "included"
          ? "Included"
          : estimate.travel.status === "fee"
            ? "Estimated charge included"
            : "Confirmed with your price",
      contact: form.contactPreference as SuccessData["contact"],
      display,
      photos: photos.photos.length,
    };
  }

  /** Shows the acknowledgment and clears the request (personal details are dropped once it is accepted). */
  function finish(d: SuccessData) {
    onStepChange?.(5);
    photos.reset();
    setDone(d);
    submissionId.current = newSubmissionId();
    firstSent.current = null;
    setSeparate(false);
    setForm(EMPTY_FORM);
    setStatus({ kind: "idle" });
  }

  /**
   * The customer keeps the earlier request the server already stored. The server tells nothing on a conflict, so
   * the ORIGINAL answers are sent again under the same id: the server's idempotent replay answers with the
   * original reference (no new record), and THAT request is acknowledged.
   */
  async function keepEarlier() {
    const first = firstSent.current;
    if (!first || sending.current) return;
    sending.current = true;
    setKeeping(true);
    let res: SubmitOutcome;
    try {
      res = await submitter.submit(first.input, token);
    } catch {
      res = { ok: false, error: "network" };
    }
    setKeeping(false);
    sending.current = false;
    if (res.ok && res.mode === "live" && res.reference) {
      finish({ ...first.data, reference: res.reference, demo: false, inquiryId: null });
      return;
    }
    setStatus({ kind: "failed", outcome: res.ok ? { ok: false, error: "rejected" } : res });
    setToken("");
    setTokenResets((n) => n + 1);
  }

  /** A deliberate, separate request: a fresh id, so the server stores the changed answers as a new inquiry. */
  function sendAsNew() {
    submissionId.current = newSubmissionId();
    firstSent.current = null;
    setSeparate(true);
    setStatus({ kind: "idle" });
  }

  async function onPricingChanged(info: PricingChangedInfo | undefined) {
    let fb: PricingChangedInfo | null = info ?? null;
    if (!DEMO_MODE) {
      const live = await fetchLive();
      if (live) {
        const cfg = { pricingVersion: live.pricingVersion, config: live.config };
        setPricing(cfg);
        const r = reconcile(cfg.config, form);
        setForm(r.form);
        setNotices(r.notices);
        fb = null;
        // Start again from the ZIP, in case the address distance is what no longer matched.
        setByAddress(null);
        const bad = firstInvalidStep(r.form, cfg.config);
        if (bad && bad.step < 5) {
          setErrors(bad.errors);
          go(bad.step);
        }
      }
    }
    setChange({ reviewed: false, fallback: fb });
  }

  function reset() {
    firstSent.current = null;
    setSeparate(false);
    photos.reset();
    setForm(EMPTY_FORM);
    setErrors({});
    setNotices([]);
    setChange(null);
    setDone(null);
    setStatus({ kind: "idle" });
    onStepChange?.(1);
    stepRef.current = 1;
    resetStepEntry();
    setStep(1);
  }

  doneRef.current = !!done;
  const wait = useRetryWait(status.kind === "failed" ? status.outcome : null);
  const failed = status.kind === "failed" ? status.outcome : null;
  const isSending = status.kind === "sending";
  const closed = failed ? !canRetry(failed) : false;
  const needsToken = !DEMO_MODE && !token;
  const needsReview = !!change && !change.reviewed;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (step < 5) {
      if (fromSummary) returnToSummary();
      else next();
    } else void send();
  };

  /* ------------------------------------------------------------------------------- render */
  if (done)
    return (
      <div ref={topRef} data-testid="quote-flow">
        <Success ref={headingRef} data={done} onNew={reset} />
      </div>
    );

  // In form order (step by step), however the errors arrived.
  const errorKeys = STEPS.flatMap((s) => STEP_FIELDS[s].filter((k) => errors[k]));
  const showAside = desktop && step === 3 && hasService;
  const inlineEstimate = !desktop && hasService ? <EstimatePanel display={display} /> : null;

  return (
    <div
      ref={topRef}
      data-testid="quote-flow"
      className={`relative z-10 mx-auto -mt-7 rounded-3xl bg-white p-3.5 shadow-lift sm:-mt-10 sm:p-8 ${showAside ? "max-w-5xl" : "max-w-3xl"}`}
    >
      <Progress step={step} onBack={(s) => goBack(s)} />
      {/* The single polite live region: estimate changes and removed-extra messages, debounced. */}
      <div role="status" aria-live="polite" className="sr-only" data-testid="estimate-live">
        {announce}
      </div>
      <div
        className={`mt-5 grid gap-6 ${showAside ? "lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-12" : ""}`}
      >
        <form
          id="quote-form"
          noValidate
          onSubmit={submit}
          className="mx-auto w-full min-w-0 max-w-2xl"
        >
          <p className="text-sm font-semibold text-teal-deep" data-testid="step-count">
            Step {step} of 5
          </p>
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="h-section mt-1 text-ink outline-none"
            data-testid="step-heading"
          >
            {STEP_TITLES[step]}
          </h2>
          {errorKeys.length > 0 && (
            <div
              ref={summaryRef}
              tabIndex={-1}
              role="alert"
              data-testid="quote-error-summary"
              className="mt-4 scroll-mt-28 rounded-2xl border-2 border-destructive bg-white p-4 outline-none"
            >
              <p className="flex items-center gap-2 font-semibold text-destructive">
                <AlertCircle className="size-5 shrink-0" aria-hidden="true" />
                {errorKeys.length === 1
                  ? "One answer needs attention"
                  : `${errorKeys.length} answers need attention`}
              </p>
              <ul className="mt-2 space-y-0.5">
                {errorKeys.map((k) => (
                  <li key={k}>
                    <a
                      href={`#${k}`}
                      onClick={(e) => {
                        e.preventDefault();
                        const s = FIELD_STEP(k);
                        if (s !== step) go(s);
                        requestFocus(k);
                      }}
                      className="inline-flex min-h-11 items-center text-ink underline underline-offset-4"
                    >
                      {FIELD_LABELS[k]}: {errors[k]}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Off until the page can hear it: an answer tapped or typed before that would be lost. */}
          <fieldset className="mt-4 min-w-0 step-in" key={step} disabled={!hydrated}>
            {step === 1 && (
              <StepAddress
                form={form}
                set={patch}
                errors={errors}
                requesting={hydrated ? serviceName : ""}
              />
            )}
            {step === 2 && <StepVehicle form={form} set={patch} errors={errors} />}
            {step === 3 && (
              <StepDetail
                form={form}
                set={patch}
                errors={errors}
                config={config}
                view={view}
                notices={notices}
                onService={chooseService}
                onDeclineUpgrade={() => patch({ upgradeResolved: true })}
                onExtra={toggleExtra}
                estimateSlot={inlineEstimate}
              />
            )}
            {step === 4 && <StepTime form={form} set={patch} errors={errors} />}
            {step === 5 && (
              <div className="space-y-6">
                <StepDetails form={form} set={patch} errors={errors} />
                <PhotoUploader state={photos} desktop={desktop} />
                {change && (
                  <div
                    role="alert"
                    data-testid="pricing-changed"
                    className="rounded-2xl border-2 border-teal-deep bg-white p-4"
                  >
                    <p className="font-semibold text-ink">
                      Prices or options changed while you were filling this in.
                    </p>
                    <p className="mt-1 text-slate">
                      {blocked
                        ? "Nothing was sent. Please go back to “Service” and check your choices."
                        : "Nothing was sent. Your estimate below is updated. Please review it, then book again."}
                    </p>
                    {blocked ? (
                      <button
                        type="button"
                        onClick={() => go(3)}
                        className={btn({ variant: "outlineLight", className: "mt-3" })}
                      >
                        Back to your detail
                      </button>
                    ) : (
                      !change.reviewed && (
                        <button
                          type="button"
                          onClick={() => setChange({ ...change, reviewed: true })}
                          className={btn({ variant: "outlineLight", className: "mt-3" })}
                        >
                          I've reviewed the updated estimate
                        </button>
                      )
                    )}
                  </div>
                )}
                <Notices notices={notices} />
                <FinalSummary
                  form={form}
                  serviceName={serviceName}
                  extraNames={form.extraIds.map((id) => extraNames[id] ?? id)}
                  display={display}
                  onEdit={(s, field) => {
                    setFromSummary(true);
                    go(s);
                    requestFocus(field);
                  }}
                />
                {errors.request && (
                  <p
                    id="request-err"
                    tabIndex={-1}
                    data-field="request"
                    data-testid="request-error"
                    className="flex items-start gap-1.5 rounded-2xl border-2 border-destructive bg-white p-4 text-[0.95rem] font-semibold text-destructive outline-none"
                  >
                    <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>
                      <span className="sr-only">Error: </span>
                      {errors.request}
                    </span>
                  </p>
                )}
                <Turnstile onToken={setToken} resetKey={tokenResets} />
                {failed?.error === "conflict" ? (
                  <EarlierRequest
                    onKeep={() => void keepEarlier()}
                    onSendNew={sendAsNew}
                    busy={keeping}
                    waiting={needsToken}
                  />
                ) : (
                  failed &&
                  failed.error !== "pricing_changed" && (
                    <SubmitFailure outcome={failed} secondsLeft={wait} />
                  )
                )}
                {separate && !failed && (
                  <p
                    role="status"
                    data-testid="separate-request"
                    className="rounded-2xl border border-line-light bg-stone p-3 text-[0.95rem] text-ink"
                  >
                    Your changes will be sent as a new, separate request. Bob will also see your
                    earlier one.
                  </p>
                )}
              </div>
            )}
          </fieldset>

          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
            {step > 1 && (
              <button
                type="button"
                onClick={() => goBack((step - 1) as StepId)}
                disabled={isSending}
                className={btn({ variant: "outlineLight", size: "lg" })}
              >
                <ArrowLeft className="size-4" aria-hidden="true" /> Back
              </button>
            )}
            {step < 5 ? (
              fromSummary ? (
                <button
                  key="return"
                  type="button"
                  onClick={returnToSummary}
                  data-testid="return-to-summary"
                  className={btn({ variant: "primary", size: "lg" })}
                >
                  Back to summary <Arrow />
                </button>
              ) : (
                <button
                  key="continue"
                  type="submit"
                  className={btn({ variant: "primary", size: "lg" })}
                >
                  Continue <Arrow />
                </button>
              )
            ) : (
              <button
                key="send"
                type="submit"
                disabled={
                  isSending ||
                  photos.busy ||
                  needsToken ||
                  wait > 0 ||
                  closed ||
                  blocked ||
                  needsReview
                }
                aria-busy={isSending}
                className={btn({ variant: "primary", size: "lg" })}
              >
                {isSending ? (
                  <>
                    <Loader2
                      className="size-5 animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                    Sending…
                  </>
                ) : wait > 0 ? (
                  `Try again in ${wait}s`
                ) : (
                  "Book Your Detail"
                )}
              </button>
            )}
          </div>
          {step === 5 && (
            <p className="mt-3 text-sm text-muted-ink">
              No payment now. This is a booking request. You're booked once you and Bob agree a
              time.
            </p>
          )}
          {step === 5 && (
            <div className="mt-2">
              <TroubleSending />
            </div>
          )}
        </form>
        {showAside && (
          <aside aria-label="Estimate" className="min-w-0">
            <div className="lg:sticky lg:top-28">
              <EstimatePanel display={display} />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

function Progress({ step, onBack }: { step: StepId; onBack: (s: StepId) => void }) {
  return (
    <nav aria-label="Booking progress" className="mx-auto max-w-2xl">
      <p className="sr-only">
        Step {step} of 5: {STEP_TITLES[step]}
      </p>
      <ol className="grid grid-cols-5 gap-1.5" data-testid="progress">
        {STEPS.map((s) => {
          const state = s < step ? "done" : s === step ? "current" : "todo";
          const inner = (
            <>
              <span
                aria-hidden="true"
                className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold ${state === "done" ? "bg-teal-deep text-white" : state === "current" ? "bg-ink text-white" : "border border-input bg-white text-muted-ink"}`}
              >
                {state === "done" ? <Check className="pop-in size-3" strokeWidth={3} /> : s}
              </span>
              <span
                className={`min-w-0 text-[0.75rem] leading-tight min-[360px]:text-[0.8rem] sm:text-sm ${state === "current" ? "font-semibold text-ink" : state === "done" ? "text-ink" : "text-muted-ink"}`}
              >
                {STEP_SHORT[s]}
                {state === "done" && <span className="sr-only"> (done, go back to edit)</span>}
              </span>
            </>
          );
          const box = "flex min-h-11 w-full flex-col items-center justify-center gap-1 sm:flex-row";
          return (
            <li
              key={s}
              aria-current={state === "current" ? "step" : undefined}
              className={`min-w-0 rounded-2xl pt-1 transition-colors duration-(--motion-base) ${state === "current" ? "bg-teal-deep/10" : ""}`}
            >
              {state === "done" ? (
                <button type="button" onClick={() => onBack(s)} className={box}>
                  {inner}
                </button>
              ) : (
                <div className={box}>{inner}</div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
