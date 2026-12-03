import { createFileRoute, Link } from "@tanstack/react-router";
import { business, capabilities, priceLabel, priceNote, services } from "@/content";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { SectionHead } from "@/components/site/Section";
import { FinalCTA, ServicePanel } from "@/components/site/blocks";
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
      <section className="relative overflow-hidden bg-ink text-white">
        <div className="wrap py-8 sm:py-14 lg:py-20">
          <p className="eyebrow text-teal">Our detailing services</p>
          <h1 className="h-display mt-2 max-w-3xl sm:mt-4">Find the right clean.</h1>
          <p className="mt-3 max-w-xl text-base text-mist sm:mt-5 sm:text-lg">
            Every vehicle is different. Explore Bob's detailing services and tell us what needs the
            most attention.
          </p>
          <nav
            aria-label="Services on this page"
            className="bleed mt-5 flex gap-2 overflow-x-auto sm:mx-0 sm:mt-8 sm:flex-wrap sm:overflow-visible sm:px-0"
          >
            {services.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className="inline-flex min-h-11 max-w-full shrink-0 items-center rounded-full border border-line-dark px-4 text-sm font-medium whitespace-nowrap text-white hover:border-teal hover:text-teal"
              >
                {s.name}
              </a>
            ))}
          </nav>
          <Link
            to="/request-quote"
            search={{ concern: "unsure" }}
            className="mt-3 inline-flex min-h-11 items-center gap-1 font-semibold text-teal underline underline-offset-4 sm:mt-6"
          >
            Not sure? Help me choose <Arrow />
          </Link>
        </div>
      </section>

      <section className="bg-paper section-y">
        <div className="wrap space-y-0 divide-y divide-line-light sm:space-y-20 sm:divide-y-0 lg:space-y-28 [&>article]:py-5 sm:[&>article]:py-0 [&>article:first-child]:pt-0">
          {services.map((s, i) => (
            <ServicePanel key={s.id} s={s} index={i} layout="row" />
          ))}
        </div>
      </section>

      <section className="border-y border-line-light bg-white section-y" aria-labelledby="cmp-h">
        <div className="wrap">
          <SectionHead id="cmp-h" eyebrow="Compare" title="What each service focuses on." />
          <div className="mt-10 hidden gap-px overflow-hidden rounded-lg border border-line-light bg-line-light md:grid md:grid-cols-3">
            {services.map((s) => (
              <div key={s.id} className="min-w-0 bg-white p-6">
                <p className="font-display text-2xl font-bold text-ink">{s.name}</p>
                <p className="eyebrow mt-3 text-teal-deep">Focus</p>
                <p className="mt-1 text-ink">{s.focus}</p>
                <p className="eyebrow mt-4 text-teal-deep">Best for</p>
                <p className="mt-1 text-slate/80">{s.bestFor}</p>
                <p className="eyebrow mt-4 text-teal-deep">Price</p>
                <p className="mt-1 font-semibold text-ink">{priceLabel(s)}</p>
                <Link
                  to="/request-quote"
                  search={{ service: s.id }}
                  className="mt-5 inline-flex min-h-11 items-center gap-1 font-semibold text-teal-deep underline underline-offset-4"
                >
                  Request {s.name} <Arrow />
                </Link>
              </div>
            ))}
          </div>
          {priceNote && <p className="mt-4 text-sm text-slate/70">{priceNote}</p>}
          <div className="mt-8 grid gap-6 sm:mt-16 sm:gap-10 lg:grid-cols-2">
            <div>
              <h3 className="text-[1.6rem] font-bold text-ink sm:text-[2rem]">
                Examples of available detailing work
              </h3>
              <p className="mt-3 text-slate/80">
                Bob will confirm which services and inclusions are appropriate for your vehicle.
              </p>
            </div>
            <ul className="grid gap-x-8 sm:grid-cols-2">
              {capabilities.map((c) => (
                <li key={c} className="flex gap-3 border-b border-line-light py-3 text-ink">
                  <span className="mt-2 size-2 shrink-0 rounded-full bg-teal" aria-hidden="true" />{" "}
                  {c}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="bg-ink section-y text-white" aria-labelledby="price-h">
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
          <div className="rounded-lg border border-line-dark bg-surface p-5 sm:p-7">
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
          <ul className="mt-6 grid grid-cols-2 gap-2 sm:mt-10 sm:gap-3 lg:grid-cols-5">
            {CONCERNS.map((c) => (
              <li key={c.t}>
                <Link
                  to="/request-quote"
                  search={{ concern: c.id }}
                  className="group flex h-full flex-col rounded-lg border border-line-light bg-white p-3.5 transition-colors hover:border-ink sm:p-5"
                >
                  <span className="grow font-display text-xl leading-tight font-bold text-ink sm:grow-0 sm:text-2xl">
                    {c.t}
                  </span>
                  <span className="mt-2 hidden grow text-sm text-slate/80 sm:block">{c.b}</span>
                  <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-teal-deep sm:mt-4">
                    Ask about this <Arrow />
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
