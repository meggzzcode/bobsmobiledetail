import { createFileRoute, Link } from "@tanstack/react-router";
import { MapPin, Mail, Phone } from "lucide-react";
import { business } from "@/content";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { ContactAction } from "@/components/site/contact";
import { Photo } from "@/components/site/Photo";
import { SectionHead } from "@/components/site/Section";
import { FinalCTA, RatingBadge } from "@/components/site/blocks";
import { Reveal } from "@/components/site/motion";
import { pageHead } from "@/components/site/seo";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

export const Route = createFileRoute("/about")({
  head: () =>
    pageHead(
      "About & Service Areas",
      `Appointment-based mobile car care across ${business.serviceAreaPhrase} and surrounding areas in Georgia.`,
      "/about",
    ),
  component: AboutPage,
});

/** How the mobile model works: existing practical points, grouped into three short ideas. */
const MODEL = [
  {
    t: "Bob comes to you",
    b: "Mobile-only service. There is no shop to visit: Bob brings the detail to your home or workplace.",
  },
  {
    t: "By appointment",
    b: "Arranged by appointment. Pricing and availability are discussed directly with Bob.",
  },
  {
    t: "A suitable spot",
    b: "Your location needs to be suitable for detailing. Water and power requirements are confirmed beforehand, and property permission may be needed for apartments or workplaces.",
  },
];

function AboutPage() {
  const ownerPhoto = business.meetBob.image;
  return (
    <>
      <section className="bg-paper pt-8 pb-10 sm:pt-14 sm:pb-14 lg:pt-20 lg:pb-20">
        <div className="wrap grid gap-8 lg:grid-cols-[7fr_5fr] lg:items-end lg:gap-16">
          <div className="min-w-0">
            <p className="eyebrow text-teal-deep">About &amp; service areas</p>
            <h1 className="h-display mt-2 text-ink sm:mt-4">
              Your local mobile detailing service.
            </h1>
            <p className="text-lead mt-4 max-w-xl text-muted-ink sm:mt-6">
              {business.name} provides appointment-based mobile car care across{" "}
              {business.serviceAreaPhrase} and surrounding areas in Georgia.
            </p>
            <div className="mt-5 flex flex-col gap-3 sm:mt-7 sm:flex-row sm:items-center sm:gap-6">
              <ContactAction
                kind="call"
                className={btn({ variant: "primary", size: "lg", className: "sm:w-auto" })}
              >
                <Phone className="size-5" aria-hidden="true" /> Call Bob
              </ContactAction>
              <Link
                to="/request-quote"
                className="inline-flex min-h-11 items-center gap-1 font-semibold text-teal-deep underline underline-offset-4"
              >
                Request a quote <Arrow />
              </Link>
            </div>
          </div>
          {ownerPhoto ? (
            <Photo
              src={ownerPhoto}
              alt="Bob, owner of Bob's Mobile Detail Service"
              ratio=""
              fit="smart"
              fitFrame="4 / 5"
              priority
              sizes="(min-width: 1024px) 40vw, 100vw"
              className="aspect-[4/5] w-full max-w-sm rounded-sm"
            />
          ) : (
            <figure className="border-l-2 border-teal-deep pl-5 sm:pl-7">
              <blockquote className="font-display text-[clamp(1.6rem,1.1rem+2vw,2.6rem)] leading-[1.08] font-bold text-ink">
                {business.positioning}
              </blockquote>
              <figcaption className="mt-3 text-sm text-muted-ink">{business.areaLabel}</figcaption>
            </figure>
          )}
        </div>
      </section>

      <section className="bg-stone section-y" aria-labelledby="approach-h">
        <div className="wrap grid gap-6 sm:gap-10 lg:grid-cols-[5fr_7fr] lg:gap-16">
          <Reveal>
            <SectionHead
              id="approach-h"
              eyebrow="Our approach"
              title="Car care with a personal touch."
            />
            <div className="mt-5">
              <RatingBadge tone="light" />
            </div>
          </Reveal>
          <Reveal delay={80}>
            <div className="max-w-2xl space-y-4 text-base text-slate sm:text-lg">
              <p>{business.aboutIntro}</p>
              <p className="text-muted-ink max-sm:hidden">
                Historical customer feedback highlights thorough cleaning, pet hair, stains and
                positive service experiences.
              </p>
              {business.meetBob.show && business.meetBob.body && (
                <div className="border-t border-line-light pt-5">
                  <h3 className="font-display text-2xl font-bold text-ink sm:text-3xl">
                    {business.meetBob.heading}
                  </h3>
                  <p className="mt-2">{business.meetBob.body}</p>
                </div>
              )}
            </div>
          </Reveal>
        </div>
      </section>

      <section className="bg-paper section-y" aria-labelledby="model-h">
        <div className="wrap">
          <SectionHead id="model-h" eyebrow="How it works" title="A detail that comes to you." />
          <div className="mt-8 grid gap-0 border-t border-ink sm:mt-12 md:grid-cols-3 md:gap-10">
            {MODEL.map((m, i) => (
              <div key={m.t} className="border-b border-line-light py-5 md:border-b-0 md:py-6">
                <p className="font-display text-4xl leading-none font-bold text-teal-deep">
                  {String(i + 1).padStart(2, "0")}
                </p>
                <h3 className="h-sub mt-3 text-ink">{m.t}</h3>
                <p className="mt-2 text-muted-ink">{m.b}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="on-dark bg-ink section-y text-white" aria-labelledby="areas-h">
        <div className="wrap grid gap-8 lg:grid-cols-[5fr_7fr] lg:gap-16">
          <SectionHead id="areas-h" eyebrow="Service areas" title="We come to you." tone="dark">
            Nearby? Send your city or ZIP code to confirm whether mobile service is available in
            your area.
          </SectionHead>
          <div>
            <Accordion
              type="multiple"
              defaultValue={business.serviceAreas.slice(0, 2).map((a) => a.name)}
              className="border-t border-line-dark"
            >
              {business.serviceAreas.map((a) => (
                <AccordionItem key={a.name} value={a.name} className="border-line-dark">
                  <AccordionTrigger className="py-4 text-left font-display text-2xl font-bold hover:no-underline sm:text-4xl">
                    <span className="flex items-center gap-3">
                      <MapPin className="size-5 shrink-0 text-teal" aria-hidden="true" />
                      {a.name}
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="pb-5 text-base text-mist">
                    <p>{a.note}</p>
                    <p className="mt-1">Georgia, and surrounding areas.</p>
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
            <Link
              to="/request-quote"
              search={{ focus: "location" }}
              className={btn({ variant: "teal", className: "mt-6" })}
            >
              Check my location <Arrow />
            </Link>
          </div>
        </div>
      </section>

      <section className="bg-paper section-y" aria-labelledby="practical-h">
        <div className="wrap grid gap-8 lg:grid-cols-[5fr_7fr] lg:gap-16">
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
              <p className="mt-5 font-semibold text-ink">{business.appointmentText}</p>
            )}
          </div>
          <div className="border-t border-line-light pt-6 lg:border-t-0 lg:pt-0">
            <p className="font-display text-3xl font-bold text-ink">Talk to Bob directly.</p>
            <p className="mt-2 max-w-lg text-muted-ink">
              Pricing and availability are discussed directly with Bob. Call, email or send a short
              quote request.
            </p>
            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              <ContactAction kind="call" className={btn({ variant: "primary", size: "lg" })}>
                <Phone className="size-5" aria-hidden="true" /> {business.phoneDisplay}
              </ContactAction>
              <ContactAction kind="email" className={btn({ variant: "outlineLight", size: "lg" })}>
                <Mail className="size-5" aria-hidden="true" /> Email Bob
              </ContactAction>
            </div>
          </div>
        </div>
      </section>

      <FinalCTA title="Let's talk about your vehicle." />
    </>
  );
}
