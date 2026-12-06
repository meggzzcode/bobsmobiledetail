import { createFileRoute, Link } from "@tanstack/react-router";
import { business, capabilities, priceNote, services } from "@/content";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { SectionHead } from "@/components/site/Section";
import { FinalCTA } from "@/components/site/blocks";
import { ServiceCompare, ServiceEntry } from "@/components/site/service-catalogue";
import { Reveal } from "@/components/site/motion";
import { pageHead } from "@/components/site/seo";

export const Route = createFileRoute("/services")({
  head: () =>
    pageHead(
      "Services",
      `${services.map((s) => s.name).join(", ")} — mobile detailing services with personalized quotes in ${business.serviceAreaPhrase}, GA.`,
      "/services",
    ),
  component: ServicesPage,
});

const CONCERNS = [
  { id: "pet-hair", t: "Pet hair", b: "Embedded hair on seats, carpets and cargo areas." },
  {
    id: "stains",
    t: "Stains and spills",
    b: "Drinks, food and everyday marks on fabric and carpet.",
  },
  {
    id: "stains",
    t: "Family-vehicle mess",
    b: "Crumbs, car seats and the back-seat buildup of busy weeks.",
  },
  { id: "everyday", t: "Everyday dirt", b: "Dust, mud and the general wear of daily driving." },
  {
    id: "both",
    t: "Trucks and larger SUVs",
    b: "Bigger cabins and exteriors that need more time and attention.",
  },
];

function ServicesPage() {
  return (
    <>
      <section className="bg-paper pt-8 pb-6 sm:pt-14 sm:pb-8 lg:pt-20">
        <div className="wrap">
          <p className="eyebrow text-teal-deep">Our detailing services</p>
          <h1 className="h-display mt-2 max-w-3xl text-ink sm:mt-4">Find the right clean.</h1>
          <p className="text-lead mt-3 max-w-xl text-muted-ink sm:mt-5">
            Every vehicle is different. Explore Bob's detailing services and tell us what needs the
            most attention.
          </p>
          <div className="mt-5 flex flex-col gap-x-8 gap-y-1 sm:mt-7 sm:flex-row sm:flex-wrap sm:items-center">
            {services.length > 1 && (
              <nav aria-label="Services on this page" className="flex flex-wrap gap-x-5">
                {services.map((s) => (
                  <a
                    key={s.id}
                    href={`#${s.id}`}
                    className="inline-flex min-h-11 items-center font-semibold text-ink underline decoration-line-light decoration-2 underline-offset-[6px] hover:decoration-teal-deep"
                  >
                    {s.name}
                  </a>
                ))}
              </nav>
            )}
            <Link
              to="/request-quote"
              search={{ concern: "unsure" }}
              className="inline-flex min-h-11 items-center gap-1 font-semibold text-teal-deep underline underline-offset-4"
            >
              Not sure? Help me choose <Arrow />
            </Link>
          </div>
        </div>
      </section>

      <section className="bg-paper pb-10 sm:pb-14" aria-label="Services">
        <div className="wrap divide-y divide-line-light border-t border-line-light">
          {services.map((s, i) => (
            <ServiceEntry key={s.id} s={s} index={i} />
          ))}
        </div>
      </section>

      {services.length > 1 && (
        <section className="bg-stone section-y" aria-labelledby="cmp-h">
          <div className="wrap">
            <SectionHead id="cmp-h" eyebrow="Compare" title="What each service focuses on." />
            <ServiceCompare list={services} />
            {priceNote && <p className="mt-4 text-sm text-muted-ink">{priceNote}</p>}
          </div>
        </section>
      )}

      <section className="bg-paper section-y" aria-labelledby="cap-h">
        <div className="wrap grid gap-8 lg:grid-cols-[5fr_7fr] lg:gap-16">
          <Reveal>
            <h2 id="cap-h" className="h-section text-ink">
              Examples of available detailing work
            </h2>
            <p className="text-lead mt-3 text-muted-ink">
              Bob will confirm which services and inclusions are appropriate for your vehicle.
            </p>
          </Reveal>
          <ul className="grid gap-x-10 border-t border-line-light sm:grid-cols-2">
            {capabilities.map((c) => (
              <li key={c} className="border-b border-line-light py-3.5 text-ink">
                {c}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="on-dark bg-ink section-y text-white" aria-labelledby="price-h">
        <div className="wrap grid gap-10 lg:grid-cols-2 lg:items-center">
          <SectionHead
            id="price-h"
            eyebrow="Pricing"
            title="A quote tailored to your vehicle."
            tone="dark"
          >
            Tell Bob what you drive, your location and what needs attention. Discuss the appropriate
            service, pricing and availability before confirming an appointment.
          </SectionHead>
          <div className="border-t border-line-dark pt-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-12">
            <p className="font-display text-3xl font-bold">A short, simple form.</p>
            <p className="mt-2 text-mist">
              Your vehicle, what needs attention, your city or ZIP and how to reach you. A preferred
              date is optional. No account required.
            </p>
            <Link to="/request-quote" className={btn({ variant: "teal", className: "mt-6" })}>
              Get my quote <Arrow />
            </Link>
          </div>
        </div>
      </section>

      <section className="bg-paper section-y" aria-labelledby="concern-h">
        <div className="wrap">
          <SectionHead
            id="concern-h"
            eyebrow="What needs attention?"
            title="Start with the mess you're dealing with."
          />
          <ul className="mt-6 grid border-t border-line-light sm:mt-10 sm:grid-cols-2 sm:gap-x-12 lg:grid-cols-3">
            {CONCERNS.map((c) => (
              <li key={c.t} className="border-b border-line-light">
                <Link
                  to="/request-quote"
                  search={{ concern: c.id }}
                  className="group flex min-h-11 items-start justify-between gap-4 py-4"
                >
                  <span>
                    <span className="block font-display text-xl leading-tight font-bold text-ink sm:text-2xl">
                      {c.t}
                    </span>
                    <span className="mt-1 block text-sm text-muted-ink">{c.b}</span>
                  </span>
                  <span className="mt-1 inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-teal-deep">
                    <span className="max-sm:sr-only">Ask about this</span>
                    <Arrow />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <FinalCTA
        title="Not sure where to start?"
        body="Tell us about your vehicle and Bob can help you choose."
        cta="Help me choose"
        search={{ concern: "unsure" }}
      />
    </>
  );
}
