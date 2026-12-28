import { createFileRoute, Link } from "@tanstack/react-router";
import { business, capabilities, priceNote, services } from "@/content";
import { getPublicPricing } from "@/features/quote/pricing-client";
import { advertisedExtras } from "@/shared/pricing";
import { FinalCTA } from "@/components/site/blocks";
import { AddOns, ServiceMenuEntry } from "@/components/site/service-menu";
import { TravelNote } from "@/components/site/travel-note";
import { MaintenancePlans } from "@/components/site/plans";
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

function ServicesPage() {
  return (
    <>
      <section className="bg-paper pt-8 pb-4 sm:pt-14 sm:pb-6 lg:pt-20">
        <div className="wrap">
          <p className="eyebrow text-teal-deep">Services</p>
          <h1 className="h-display mt-2 max-w-3xl text-ink sm:mt-4">Find the right clean.</h1>
          <p className="text-lead mt-3 max-w-xl text-muted-ink sm:mt-5">
            Choose the service that fits your vehicle. Bob confirms the details and price with you
            before anything is booked.
          </p>
          {services.length > 1 && (
            <nav
              aria-label="Services on this page"
              className="mt-4 flex flex-wrap items-center gap-x-2 sm:mt-6"
            >
              <span className="eyebrow mr-2 text-muted-ink">Jump to</span>
              {services.map((s) => (
                <a
                  key={s.id}
                  href={`#${s.id}`}
                  className="inline-flex min-h-11 items-center px-2 font-semibold text-ink underline decoration-line-light decoration-2 underline-offset-[6px] hover:decoration-teal-deep"
                >
                  {s.name}
                </a>
              ))}
              {advertisedExtras(getPublicPricing().config).length > 0 && (
                <a
                  href="#add-ons"
                  className="inline-flex min-h-11 items-center px-2 font-semibold text-ink underline decoration-line-light decoration-2 underline-offset-[6px] hover:decoration-teal-deep"
                >
                  Add-ons
                </a>
              )}
            </nav>
          )}
        </div>
      </section>

      <section className="bg-paper pb-8 sm:pb-12" aria-label="Services">
        <div className="wrap grid items-start gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
          {services.map((s) => (
            <ServiceMenuEntry key={s.id} s={s} />
          ))}
        </div>
        <div className="wrap mt-6 space-y-1">
          {priceNote && <p className="text-sm text-muted-ink">{priceNote}</p>}
          <TravelNote />
          <Link
            to="/questions"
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

      <FinalCTA
        title="Not sure what you need?"
        body="Tell Bob about your vehicle and what needs attention, and he will help you choose."
        cta="Help me choose"
        search={{ concern: "unsure" }}
      />
    </>
  );
}
