import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Building2, Home, Briefcase, Check } from "lucide-react";
import { business, partnerships } from "@/content";
import { validatePartner, type PartnerState } from "@/features/quote/message";
import { inquirySubmitter, newSubmissionId, toPartnerInput } from "@/features/inquiry/submit";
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
  const [demoId, setDemoId] = useState<string | null>(null);
  const submissionId = useRef(newSubmissionId());
  const [token, setToken] = useState("");
  const [tokenResets, setTokenResets] = useState(0);
  const [reference, setReference] = useState<string | undefined>(undefined);
  const set = (k: keyof PartnerState) => (e: { target: { value: string } }) => {
    setP((v) => ({ ...v, [k]: e.target.value }));
    if (status === "failed") setStatus("idle");
  };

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
      <section className="bg-ink text-white">
        <div className="wrap grid gap-10 py-14 lg:grid-cols-[1fr_1.1fr] lg:items-center lg:py-20">
          <div className="min-w-0">
            <p className="eyebrow text-teal">{partnerships.hero.eyebrow}</p>
            <h1 className="h-display mt-4">{partnerships.hero.heading}</h1>
            <p className="mt-5 max-w-xl text-lg text-mist">{partnerships.hero.supporting}</p>
            <a href="#inquiry" className={btn({ variant: "teal", size: "lg", className: "mt-7" })}>
              {partnerships.hero.cta} <Arrow />
            </a>
          </div>
          <Photo
            src={business.partnershipImage}
            alt="A residential community with homes, driveways and attached garages"
            ratio="4 / 3"
            className="rounded-lg"
          />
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
          <ul className="mt-10 grid gap-4 md:grid-cols-3">
            {partnerships.audiences.items.map((a, i) => {
              const Icon = ICONS[i] ?? Home;
              return (
                <li key={a.title} className="rounded-lg border border-line-light bg-white p-7">
                  <Icon className="size-7 text-teal-deep" aria-hidden="true" />
                  <h3 className="mt-4 text-[1.9rem] font-bold text-ink">{a.title}</h3>
                  <p className="mt-2 text-slate/80">{a.body}</p>
                </li>
              );
            })}
          </ul>
          <ul className="mt-12 grid gap-8 border-t border-line-light pt-10 md:grid-cols-3">
            {partnerships.benefits.map((b) => (
              <li key={b.title} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
                <Check className="mt-1 size-6 shrink-0 text-teal-deep" aria-hidden="true" />
                <div className="min-w-0">
                  <h3 className="text-[1.6rem] font-bold text-ink">{b.title}</h3>
                  <p className="mt-1 text-slate/80">{b.body}</p>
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
          <ol className="mt-12 grid gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
            {partnerships.process.steps.map((s, i) => (
              <li key={s.title} className="border-t-2 border-ink pt-6">
                <span className="font-display text-5xl font-extrabold text-teal-deep">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3 className="mt-3 text-[1.6rem] font-bold text-ink">{s.title}</h3>
                <p className="mt-2 text-slate/80">{s.body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-12 flex flex-col gap-5 border-t border-line-light pt-8 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-xl font-display text-2xl font-bold text-ink sm:text-3xl">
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
        <div className="wrap grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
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
            <form noValidate onSubmit={send} className="mt-8 grid gap-5">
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
              <div>
                <label htmlFor="p-org" className="font-semibold">
                  Community or business name
                </label>
                <input
                  id="p-org"
                  value={p.org}
                  onChange={set("org")}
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
                    Preferred arrangement <span className="font-normal text-mist">(optional)</span>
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
              {status === "failed" && (
                <p role="alert" className="font-semibold text-pink">
                  We couldn't send your inquiry. Please try again, or call or text Bob directly.
                </p>
              )}
              <Turnstile onToken={setToken} resetKey={tokenResets} />
              <button
                type="submit"
                disabled={status === "sending" || (!DEMO_MODE && !token)}
                className={btn({ variant: "teal", size: "lg", className: "sm:justify-self-start" })}
              >
                {status === "sending" ? "Sending…" : "Send partnership inquiry"}{" "}
                {status !== "sending" && <Arrow />}
              </button>
            </form>
          </div>
          <div className="min-w-0 lg:pt-28">
            <div className="rounded-lg border border-line-dark bg-surface p-6 lg:sticky lg:top-28">
              {status === "done" ? (
                <div role="status">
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
