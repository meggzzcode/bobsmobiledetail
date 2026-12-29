import { createFileRoute, Link } from "@tanstack/react-router";
import { business, capabilities, priceNote, services } from "@/content";
import { getPublicPricing } from "@/features/quote/pricing-client";
import { advertisedExtras } from "@/shared/pricing";
import { FinalCTA } from "@/components/site/blocks";
import { AddOns, ServiceMenuEntry } from "@/components/site/service-menu";
import { TravelNote } from "@/components/site/travel-note";
import { MaintenancePlans } from "@/components/site/plans";
import { Reveal } from "@/components/site/motion";
import { PageHero } from "@/components/site/Section";
import { pageHead } from "@/components/site/seo";
import { SEARCH_TOWN } from "@/content/search-town";

export const Route = createFileRoute("/services")({
  head: () =>
    pageHead(
      `Car Detailing Services, ${SEARCH_TOWN} GA`,
      `${services.map((s) => s.name).join(", ")} — mobile detailing services with personalized quotes in ${business.serviceAreaPhrase}, GA.`,
      "/services",
    ),
  component: ServicesPage,
});

function ServicesPage() {
  return (
    <>
      <PageHero eyebrow="Services" title="Mobile detailing services.">
        <p className="text-lead max-w-xl">
          Choose the service that fits your vehicle. Bob goes over the details and price with you
          before anything is booked.
        </p>
        {services.length > 1 && (
          <nav aria-label="Services on this page" className="mt-5 flex flex-wrap gap-2">
            {services.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className="inline-flex min-h-11 items-center rounded-full border border-white/20 px-4 text-sm font-semibold text-white hover:border-teal hover:text-teal"
              >
                {s.name}
              </a>
            ))}
            {advertisedExtras(getPublicPricing().config).length > 0 && (
              <a
                href="#add-ons"
                className="inline-flex min-h-11 items-center rounded-full border border-white/20 px-4 text-sm font-semibold text-white hover:border-teal hover:text-teal"
              >
                Add-ons
              </a>
            )}
          </nav>
        )}
      </PageHero>

      <section className="bg-paper pt-8 pb-14 sm:pt-12 sm:pb-20" aria-label="Services">
        <div className="wrap grid items-stretch gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {services.map((s) => (
            <ServiceMenuEntry key={s.id} s={s} />
          ))}
        </div>
        <div className="wrap mt-6 space-y-1">
          {priceNote && <p className="text-sm text-muted-ink">{priceNote}</p>}
          <TravelNote />
          <Link
            to="/questions/"
            className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
          >
            Common questions
          </Link>
        </div>
      </section>

      <AddOns />

      <MaintenancePlans />

      <section className="bg-stone section-y" aria-labelledby="cap-h">
        <div className="wrap grid gap-6 lg:grid-cols-[5fr_7fr] lg:gap-16">
          <Reveal>
            <h2 id="cap-h" className="h-section text-ink">
              Examples of available detailing work
            </h2>
            <p className="text-lead mt-3 text-muted-ink">
              Bob will tell you which services and inclusions are appropriate for your vehicle.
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

      <FinalCTA
        title="Not sure what you need?"
        body="Tell Bob about your vehicle and what needs attention, and he will help you choose."
        cta="Help me choose"
        search={{ concern: "unsure" }}
      />
    </>
  );
}
