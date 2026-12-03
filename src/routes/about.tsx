import { createFileRoute, Link } from "@tanstack/react-router";
import { MapPin, Check } from "lucide-react";
import { business } from "@/content";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { Photo } from "@/components/site/Photo";
import { SectionHead } from "@/components/site/Section";
import { FinalCTA, RatingBadge } from "@/components/site/blocks";
import { pageHead } from "@/components/site/seo";

export const Route = createFileRoute("/about")({
  head: () =>
    pageHead(
      "About & Service Areas",
      `Appointment-based mobile car care across ${business.serviceAreaPhrase} and surrounding areas in Georgia.`,
      "/about",
    ),
  component: AboutPage,
});

const PRACTICAL = [
  "Mobile-only service — Bob comes to you.",
  "Arranged by appointment.",
  "Your location needs to be suitable for detailing.",
  "Property permission where necessary, such as apartments or workplaces.",
  "Water and power requirements are confirmed beforehand.",
  "Pricing and availability are discussed directly with Bob.",
];

function AboutPage() {
  return (
    <>
      <section className="bg-ink text-white">
        <div className="wrap grid gap-5 pb-8 sm:gap-10 sm:py-14 lg:grid-cols-[1fr_1fr] lg:items-center lg:py-20">
          <div className="min-w-0">
            <p className="eyebrow text-teal">About &amp; service areas</p>
            <h1 className="h-display mt-2 sm:mt-4">Your local mobile detailing service.</h1>
            <p className="mt-3 max-w-xl text-base text-mist sm:mt-5 sm:text-lg">
              {business.name} provides appointment-based mobile car care across{" "}
              {business.serviceAreaPhrase} and surrounding areas in Georgia.
            </p>
            <div className="mt-4 sm:mt-6">
              <RatingBadge />
            </div>
          </div>
          <Photo
            src={business.aboutImage}
            alt="White Wagoneer after a detail by Bob"
            ratio=""
            sizes="(min-width: 1024px) 50vw, 100vw"
            className="bleed aspect-[16/10] rounded-none p-0 max-sm:order-first sm:mx-0 sm:aspect-[4/3] sm:rounded-lg"
          />
        </div>
      </section>

      <section className="bg-paper section-y">
        <div className="wrap grid gap-5 sm:gap-10 lg:grid-cols-[1fr_1.2fr]">
          <SectionHead eyebrow="Our approach" title="Car care with a personal touch." />
          <div className="space-y-4 text-base text-slate/85 sm:text-lg">
            <p>{business.aboutIntro}</p>
            <p className="hidden sm:block">
              Historical customer feedback highlights thorough cleaning, pet hair, stains and
              positive service experiences.
            </p>
            {business.meetBob.show && business.meetBob.body && (
              <div className="mt-5 rounded-lg border border-line-light bg-white p-4 sm:mt-8 sm:p-6">
                <h3 className="text-2xl font-bold text-ink sm:text-3xl">
                  {business.meetBob.heading}
                </h3>
                <p className="mt-3">{business.meetBob.body}</p>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="border-t border-line-light bg-white section-y" aria-labelledby="areas-h">
        <div className="wrap">
          <SectionHead id="areas-h" eyebrow="Service areas" title="We come to you.">
            Nearby? Send your city or ZIP code to confirm whether mobile service is available in
            your area.
          </SectionHead>
          <ul className="mt-6 grid grid-cols-2 gap-2 sm:mt-10 sm:gap-4">
            {business.serviceAreas.map((a) => (
              <li
                key={a.name}
                className="relative overflow-hidden rounded-lg bg-ink p-4 text-white sm:p-8"
              >
                <MapPin className="size-5 text-teal sm:size-7" aria-hidden="true" />
                <p className="mt-3 font-display text-[1.7rem] font-extrabold leading-none sm:mt-4 sm:text-[2.6rem]">
                  {a.name}
                </p>
                <p className="mt-2 text-xs text-mist sm:text-base">
                  Georgia · and surrounding areas
                </p>
                <span
                  className="absolute -right-6 -bottom-6 size-28 rounded-full border border-teal/30"
                  aria-hidden="true"
                />
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="bg-paper section-y" aria-labelledby="practical-h">
        <div className="wrap grid gap-6 sm:gap-10 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <SectionHead id="practical-h" eyebrow="Before your appointment" title="Good to know." />
            {business.showHours ? (
              <dl className="mt-6 space-y-1">
                {business.hours.map((h) => (
                  <div
                    key={h.days}
                    className="flex justify-between gap-4 border-b border-line-light py-2"
                  >
                    <dt>{h.days}</dt>
                    <dd className="font-semibold text-ink">{h.time}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-6 font-semibold text-ink">{business.appointmentText}</p>
            )}
            <Link
              to="/request-quote"
              search={{ focus: "location" }}
              className={btn({ variant: "ink", className: "mt-6" })}
            >
              Check my location <Arrow />
            </Link>
          </div>
          <ul className="grid gap-0 divide-y divide-line-light border-y border-line-light sm:grid-cols-2 sm:gap-3 sm:divide-y-0 sm:border-0">
            {PRACTICAL.map((p) => (
              <li
                key={p}
                className="flex gap-3 py-3 text-ink sm:rounded-lg sm:border sm:border-line-light sm:bg-white sm:p-5"
              >
                <Check className="mt-0.5 size-5 shrink-0 text-teal-deep" aria-hidden="true" /> {p}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <FinalCTA title="Let's talk about your vehicle." />
    </>
  );
}
