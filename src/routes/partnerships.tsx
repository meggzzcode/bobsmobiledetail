import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Building2, Home, Briefcase, Check } from "lucide-react";
import { business, partnerships } from "@/content";
import { buildPartnerMessage, validatePartner, type PartnerState } from "@/features/quote/message";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { Bubbles } from "@/components/site/Bubbles";
import { CopyButton } from "@/components/site/CopyBox";
import { ContactAction } from "@/components/site/contact";
import { Photo } from "@/components/site/Photo";
import { SectionHead } from "@/components/site/Section";
import { FAQList } from "@/components/site/blocks";
import { pageHead } from "@/components/site/seo";

export const Route = createFileRoute("/partnerships")({
  head: () => pageHead("Partnerships", "Explore an on-site mobile detailing day for your residential community, apartment community or workplace.", "/partnerships"),
  component: PartnershipsPage,
});

const ICONS = [Home, Building2, Briefcase];
const EMPTY: PartnerState = { org: "", location: "", type: "", arrangement: "", timeframe: "", notes: "" };
const field = "mt-1.5 block min-h-12 w-full rounded-md border border-line-dark bg-ink px-3 text-base text-white placeholder:text-mist/60 focus:border-teal";

function PartnershipsPage() {
  const [p, setP] = useState<PartnerState>(EMPTY);
  const [errors, setErrors] = useState<ReturnType<typeof validatePartner>>({});
  const [ready, setReady] = useState(false);
  const set = (k: keyof PartnerState) => (e: { target: { value: string } }) => { setP((v) => ({ ...v, [k]: e.target.value })); setReady(false); };
  const message = buildPartnerMessage(p);

  function prepare(e: React.FormEvent) {
    e.preventDefault();
    const errs = validatePartner(p);
    setErrors(errs);
    const first = Object.keys(errs)[0];
    if (first) { document.getElementById(`p-${first}`)?.focus(); setReady(false); return; }
    setReady(true);
  }

  return (
    <>
      <section className="bg-ink text-white">
        <div className="wrap grid gap-10 py-14 lg:grid-cols-[1fr_1.1fr] lg:items-center lg:py-20">
          <div className="min-w-0">
            <p className="eyebrow text-teal">Communities &amp; local businesses</p>
            <h1 className="h-display mt-4">Bring convenient car care to your community.</h1>
            <p className="mt-5 max-w-xl text-lg text-mist">Explore the possibility of an on-site mobile detailing day for your residents, employees or customers.</p>
            <a href="#inquiry" className={btn({ variant: "teal", size: "lg", className: "mt-7" })}>Discuss a partnership <Arrow /></a>
          </div>
          <Photo src={business.partnershipImage} alt="A residential community with homes, driveways and attached garages" ratio="4 / 3" className="rounded-lg" />
        </div>
      </section>

      <section className="bg-paper section-y" aria-labelledby="aud-h">
        <div className="wrap">
          <SectionHead id="aud-h" eyebrow="Who it could suit" title="A potential amenity, arranged together.">
            This is an option we're exploring with interested properties — not an established program.
          </SectionHead>
          <ul className="mt-10 grid gap-4 md:grid-cols-3">
            {partnerships.audiences.map((a, i) => {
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
          <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {partnerships.benefits.map((b) => (
              <li key={b} className="flex gap-2 text-ink"><Check className="mt-0.5 size-5 shrink-0 text-teal-deep" aria-hidden="true" />{b}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="border-t border-line-light bg-white section-y" aria-labelledby="trial-h">
        <div className="wrap">
          <SectionHead id="trial-h" eyebrow="How it could work" title="Start with one service day." />
          <ol className="mt-12 grid gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
            {partnerships.steps.map((s, i) => (
              <li key={s.title} className="border-t-2 border-ink pt-6">
                <span className="font-display text-5xl font-extrabold text-teal-deep">{String(i + 1).padStart(2, "0")}</span>
                <h3 className="mt-3 text-[1.6rem] font-bold text-ink">{s.title}</h3>
                <p className="mt-2 text-slate/80">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="bg-paper section-y" aria-labelledby="cfaq-h">
        <div className="wrap grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
          <SectionHead id="cfaq-h" eyebrow="Questions" title="Commercial FAQ." />
          <FAQList items={partnerships.faq} />
        </div>
      </section>

      <section id="inquiry" className="relative scroll-mt-24 overflow-hidden bg-ink section-y text-white" aria-labelledby="inq-h">
        <Bubbles className="absolute -right-6 top-6 size-36 opacity-70" />
        <div className="wrap relative grid gap-10 lg:grid-cols-[1fr_1fr]">
          <div className="min-w-0">
            <SectionHead id="inq-h" eyebrow="Partnership inquiry" title="Let's explore what could work for your community." tone="dark">
              Fill in a few details to prepare a message you can send to Bob. Nothing is sent automatically.
            </SectionHead>
            <form noValidate onSubmit={prepare} className="mt-8 grid gap-5">
              <div>
                <label htmlFor="p-org" className="font-semibold">Community or business name</label>
                <input id="p-org" value={p.org} onChange={set("org")} className={field} aria-invalid={!!errors.org} aria-describedby={errors.org ? "p-org-err" : undefined} />
                {errors.org && <p id="p-org-err" className="mt-1.5 text-sm font-semibold text-pink">⚠ {errors.org}</p>}
              </div>
              <div>
                <label htmlFor="p-location" className="font-semibold">City or location</label>
                <input id="p-location" value={p.location} onChange={set("location")} className={field} aria-invalid={!!errors.location} aria-describedby={errors.location ? "p-location-err" : undefined} />
                {errors.location && <p id="p-location-err" className="mt-1.5 text-sm font-semibold text-pink">⚠ {errors.location}</p>}
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="p-type" className="font-semibold">Type of property</label>
                  <select id="p-type" value={p.type} onChange={set("type")} className={field} aria-invalid={!!errors.type} aria-describedby={errors.type ? "p-type-err" : undefined}>
                    <option value="">Choose one</option>
                    {partnerships.propertyTypes.map((t) => <option key={t}>{t}</option>)}
                  </select>
                  {errors.type && <p id="p-type-err" className="mt-1.5 text-sm font-semibold text-pink">⚠ {errors.type}</p>}
                </div>
                <div>
                  <label htmlFor="p-arr" className="font-semibold">Preferred arrangement <span className="font-normal text-mist">(optional)</span></label>
                  <select id="p-arr" value={p.arrangement} onChange={set("arrangement")} className={field}>
                    <option value="">Choose one</option>
                    {partnerships.arrangements.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="p-time" className="font-semibold">Timeframe <span className="font-normal text-mist">(optional)</span></label>
                <input id="p-time" value={p.timeframe} onChange={set("timeframe")} placeholder="e.g. this spring" className={field} />
              </div>
              <div>
                <label htmlFor="p-notes" className="font-semibold">Notes <span className="font-normal text-mist">(optional)</span></label>
                <textarea id="p-notes" value={p.notes} onChange={set("notes")} rows={3} className={`${field} py-3`} />
              </div>
              <button type="submit" className={btn({ variant: "teal", size: "lg", className: "sm:justify-self-start" })}>Prepare partnership inquiry <Arrow /></button>
            </form>
          </div>
          <div className="min-w-0 lg:pt-28">
            <div className="rounded-lg border border-line-dark bg-surface p-6 lg:sticky lg:top-28">
              <p className="eyebrow text-teal">Message preview</p>
              <pre className="mt-3 whitespace-pre-wrap font-sans text-[0.95rem] text-white" aria-live="polite">{message}</pre>
              {ready ? (
                <div className="mt-6 space-y-3 border-t border-line-dark pt-6">
                  <p className="font-semibold text-teal" role="status">Your inquiry is ready to copy. Nothing has been sent.</p>
                  <CopyButton text={message} label="Copy partnership inquiry" />
                  <ContactAction kind="email" body={message} className={btn({ variant: "outlineDark", className: "w-full" })}>Email Bob — demonstration preview</ContactAction>
                  <button type="button" onClick={() => { setP(EMPTY); setReady(false); setErrors({}); }} className="w-full py-2 text-sm text-mist underline underline-offset-4 hover:text-white">Start over</button>
                </div>
              ) : (
                <p className="mt-6 border-t border-line-dark pt-6 text-sm text-mist">Complete the required fields and choose “Prepare partnership inquiry”.</p>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
