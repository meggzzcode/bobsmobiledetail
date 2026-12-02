import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Camera, ChevronDown, Info } from "lucide-react";
import { business, getService, services } from "@/content";
import { CONCERNS, VEHICLES, isConcern, photoTips } from "@/features/quote/options";
import { EMPTY_QUOTE, buildQuoteMessage, validateQuote, type QuoteErrors, type QuoteState } from "@/features/quote/message";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { CopyButton } from "@/components/site/CopyBox";
import { ContactAction } from "@/components/site/contact";
import { pageHead } from "@/components/site/seo";

type Search = { service?: string; concern?: string; focus?: string };

export const Route = createFileRoute("/request-quote")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const out: Search = {};
    if (typeof s["service"] === "string") out.service = s["service"];
    if (typeof s["concern"] === "string") out.concern = s["concern"];
    if (typeof s["focus"] === "string") out.focus = s["focus"];
    return out;
  },
  head: () => pageHead("Request a Quote", "Three quick questions help Bob understand what your vehicle needs. No account required.", "/request-quote"),
  component: QuotePage,
});

const STORE = "bobs-quote-draft";

function Choice({ name, value, label, checked, onChange }: { name: string; value: string; label: string; checked: boolean; onChange: (v: string) => void }) {
  return (
    <label className={`relative flex min-h-14 cursor-pointer items-center gap-2.5 rounded-md border-2 px-3 py-3 text-[0.95rem] leading-snug sm:gap-3 sm:px-4 font-medium transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-teal ${checked ? "border-ink bg-ink text-white" : "border-line-light bg-white text-ink hover:border-ink/50"}`}>
      <input type="radio" name={name} value={value} checked={checked} onChange={() => onChange(value)} className="sr-only" />
      <span aria-hidden="true" className={`grid size-5 shrink-0 place-items-center rounded-full border-2 ${checked ? "border-teal" : "border-ink/30"}`}>
        {checked && <span className="size-2.5 rounded-full bg-teal" />}
      </span>
      {label}
    </label>
  );
}

function QuotePage() {
  const search = Route.useSearch();
  const [q, setQ] = useState<QuoteState>(EMPTY_QUOTE);
  const [errors, setErrors] = useState<QuoteErrors>({});
  const [ready, setReady] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const locRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  // Restore the draft from this tab, then apply incoming selections from other pages.
  useEffect(() => {
    let base = EMPTY_QUOTE;
    try {
      const raw = sessionStorage.getItem(STORE);
      if (raw) base = { ...EMPTY_QUOTE, ...(JSON.parse(raw) as Partial<QuoteState>) };
    } catch { /* ignore */ }
    const svc = getService(search.service);
    if (svc) base = { ...base, service: svc.name };
    if (isConcern(search.concern)) base = { ...base, concern: search.concern };
    // Drop a stored service that is no longer offered.
    if (base.service && !services.some((s) => s.name === base.service)) base = { ...base, service: "" };
    setQ(base);
    if (svc || base.name || base.makeModel || base.notes || base.times || base.condition) setMoreOpen(true);
    setLoaded(true);
    if (search.focus === "location") window.setTimeout(() => locRef.current?.focus(), 50);
  }, [search.service, search.concern, search.focus]);

  useEffect(() => {
    if (!loaded) return;
    try { sessionStorage.setItem(STORE, JSON.stringify(q)); } catch { /* ignore */ }
  }, [q, loaded]);

  const update = <K extends keyof QuoteState>(k: K, v: QuoteState[K]) => {
    setQ((s) => ({ ...s, [k]: v }));
    setReady(false);
    if (k in errors) setErrors((e) => { const n = { ...e }; delete n[k as keyof QuoteErrors]; return n; });
  };

  const message = buildQuoteMessage(q);
  const tips = photoTips(q.concern === "exterior" ? "exterior" : q.concern === "stains" ? "stains" : q.concern === "pet-hair" ? "pet-hair" : "default");

  function prepare(e: React.FormEvent) {
    e.preventDefault();
    const errs = validateQuote(q);
    setErrors(errs);
    if (errs.vehicle) return document.querySelector<HTMLInputElement>('input[name="vehicle"]')?.focus();
    if (errs.concern) return document.querySelector<HTMLInputElement>('input[name="concern"]')?.focus();
    if (errs.location) return locRef.current?.focus();
    setReady(true);
    window.setTimeout(() => previewRef.current?.focus(), 0);
  }

  function reset() {
    setQ(EMPTY_QUOTE);
    setErrors({});
    setReady(false);
    setMoreOpen(false);
    try { sessionStorage.removeItem(STORE); } catch { /* ignore */ }
  }

  const input = "mt-1.5 block min-h-12 w-full rounded-md border-2 border-line-light bg-white px-3 text-base text-ink focus:border-ink";

  return (
    <>
      <section className="bg-ink text-white">
        <div className="wrap py-10 lg:py-14">
          <p className="eyebrow text-teal">Your detail starts here</p>
          <h1 className="mt-3 text-[clamp(2.3rem,1.4rem+3.5vw,4.25rem)] font-extrabold">Get a personalized quote.</h1>
          <p className="mt-3 max-w-xl text-lg text-mist">Three quick questions help Bob understand what your vehicle needs.</p>
          <p className="mt-2 text-sm font-medium text-teal">No website account required.</p>
        </div>
      </section>

      <section className="bg-paper py-10 lg:py-16">
        <div className="wrap grid gap-10 lg:grid-cols-[1.25fr_1fr] lg:gap-14">
          <form noValidate onSubmit={prepare} className="min-w-0 space-y-10" aria-describedby="quote-note">
            <fieldset aria-describedby={errors.vehicle ? "err-vehicle" : undefined}>
              <legend className="flex items-baseline gap-3 font-display text-[1.9rem] font-bold text-ink">
                <span className="text-teal-deep">1</span> What do you drive?
              </legend>
              {errors.vehicle && <p id="err-vehicle" className="mt-2 font-semibold text-destructive">⚠ {errors.vehicle}</p>}
              <div className="mt-4 grid grid-cols-2 gap-2">
                {VEHICLES.map((v) => <Choice key={v.id} name="vehicle" value={v.id} label={v.label} checked={q.vehicle === v.id} onChange={(x) => update("vehicle", x)} />)}
              </div>
            </fieldset>

            <fieldset aria-describedby={errors.concern ? "err-concern" : undefined}>
              <legend className="flex items-baseline gap-3 font-display text-[1.9rem] font-bold text-ink">
                <span className="text-teal-deep">2</span> What needs the most attention?
              </legend>
              {errors.concern && <p id="err-concern" className="mt-2 font-semibold text-destructive">⚠ {errors.concern}</p>}
              <div className="mt-4 grid grid-cols-2 gap-2">
                {CONCERNS.map((c) => <Choice key={c.id} name="concern" value={c.id} label={c.label} checked={q.concern === c.id} onChange={(x) => update("concern", x)} />)}
              </div>
            </fieldset>

            <div>
              <label htmlFor="q-location" className="flex items-baseline gap-3 font-display text-[1.9rem] font-bold text-ink">
                <span className="text-teal-deep">3</span> Where is the vehicle?
              </label>
              <p id="loc-hint" className="mt-1 text-slate/70">City or ZIP code only — no street address needed.</p>
              <input
                id="q-location"
                ref={locRef}
                value={q.location}
                onChange={(e) => update("location", e.target.value)}
                placeholder="e.g. Hiram, GA or 30141"
                autoComplete="address-level2"
                aria-invalid={!!errors.location}
                aria-describedby={`loc-hint${errors.location ? " err-location" : ""}`}
                className={`${input} max-w-md ${errors.location ? "border-destructive" : ""}`}
              />
              {errors.location && <p id="err-location" className="mt-2 font-semibold text-destructive">⚠ {errors.location}</p>}
            </div>

            <div className="rounded-lg border border-line-light bg-white">
              <button type="button" onClick={() => setMoreOpen((o) => !o)} aria-expanded={moreOpen} aria-controls="more-details" className="flex min-h-14 w-full items-center justify-between gap-3 px-5 text-left font-semibold text-ink">
                <span>Add details <span className="font-normal text-slate/70">(optional)</span></span>
                <ChevronDown className={`size-5 shrink-0 transition-transform ${moreOpen ? "rotate-180" : ""}`} aria-hidden="true" />
              </button>
              {moreOpen && (
                <div id="more-details" className="grid gap-5 border-t border-line-light p-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="q-name" className="font-medium text-ink">Your first name</label>
                    <input id="q-name" value={q.name} onChange={(e) => update("name", e.target.value)} autoComplete="given-name" className={input} />
                  </div>
                  <div>
                    <label htmlFor="q-make" className="font-medium text-ink">Vehicle make and model</label>
                    <input id="q-make" value={q.makeModel} onChange={(e) => update("makeModel", e.target.value)} placeholder="e.g. Honda Pilot" className={input} />
                  </div>
                  <div>
                    <label htmlFor="q-service" className="font-medium text-ink">Preferred service</label>
                    <select id="q-service" value={q.service} onChange={(e) => update("service", e.target.value)} className={input}>
                      <option value="">Not sure yet</option>
                      {services.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="q-times" className="font-medium text-ink">Preferred days or times</label>
                    <input id="q-times" value={q.times} onChange={(e) => update("times", e.target.value)} placeholder="e.g. weekday mornings" className={input} />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="q-cond" className="font-medium text-ink">Vehicle condition</label>
                    <input id="q-cond" value={q.condition} onChange={(e) => update("condition", e.target.value)} placeholder="e.g. lots of dog hair in the back" className={input} />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="q-notes" className="font-medium text-ink">Additional notes</label>
                    <textarea id="q-notes" value={q.notes} onChange={(e) => update("notes", e.target.value)} rows={3} className={`${input} py-3`} />
                  </div>
                  <label className="flex min-h-12 items-center gap-3 text-ink sm:col-span-2">
                    <input type="checkbox" checked={q.recurring} onChange={(e) => update("recurring", e.target.checked)} className="size-5 accent-[var(--ink)]" />
                    I'm interested in recurring service
                  </label>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <button type="submit" className={btn({ variant: "ink", size: "lg" })}>Prepare my quote request <Arrow /></button>
              <button type="button" onClick={reset} className="min-h-12 px-2 text-sm font-medium text-slate/70 underline underline-offset-4 hover:text-ink">Start over</button>
            </div>
            <p id="quote-note" className="flex gap-2 text-sm text-slate/70"><Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> A quote request does not confirm pricing, availability or an appointment.</p>
          </form>

          <aside className="min-w-0" aria-label="Your quote request">
            <div className="space-y-5 lg:sticky lg:top-28">
              <div ref={previewRef} tabIndex={-1} className="rounded-lg bg-ink p-6 text-white outline-none sm:p-7">
                <p className="eyebrow text-teal">Message preview</p>
                <pre className="mt-4 whitespace-pre-wrap font-sans text-[0.98rem] leading-relaxed" aria-live="polite">{message}</pre>
                {ready ? (
                  <div className="mt-6 space-y-3 border-t border-line-dark pt-6">
                    <p role="status" className="font-display text-2xl font-bold text-teal">Your request is ready to copy.</p>
                    <p className="text-sm text-mist">Nothing has been sent. A quote request does not confirm pricing, availability or an appointment.</p>
                    <CopyButton text={message} />
                    <div className="grid gap-2 sm:grid-cols-2">
                      <ContactAction kind="text" body={message} className={btn({ variant: "outlineDark", size: "sm", className: "min-h-12 whitespace-normal" })}>Text Bob — demo preview</ContactAction>
                      <ContactAction kind="call" className={btn({ variant: "outlineDark", size: "sm", className: "min-h-12 whitespace-normal" })}>Call Bob — demo preview</ContactAction>
                    </div>
                    <button type="button" onClick={reset} className="w-full py-2 text-sm text-mist underline underline-offset-4 hover:text-white">Start a new request</button>
                  </div>
                ) : (
                  <p className="mt-6 border-t border-line-dark pt-6 text-sm text-mist">Answer the three questions, then choose “Prepare my quote request”.</p>
                )}
              </div>
              <div className="rounded-lg border border-line-light bg-white p-6">
                <p className="flex items-center gap-2 font-display text-2xl font-bold text-ink"><Camera className="size-5 text-teal-deep" aria-hidden="true" /> Helpful photos to include</p>
                <ul className="mt-3 space-y-1.5">
                  {tips.map((t) => <li key={t} className="flex gap-2 text-slate"><span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-teal-deep" />{t}</li>)}
                </ul>
                <p className="mt-3 text-sm text-slate/70">You can attach photos directly to your text message to {business.phoneDisplay}.</p>
              </div>
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}
