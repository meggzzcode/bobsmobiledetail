import { createFileRoute, Link } from "@tanstack/react-router";
import { MapPin, Info, Truck, CalendarCheck, Phone, MessageSquare } from "lucide-react";
import { business, comparisons, faq, gallery, home, services } from "@/content";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { ContactAction } from "@/components/site/contact";
import { Photo } from "@/components/site/Photo";
import { SectionHead } from "@/components/site/Section";
import {
  BeforeAfter,
  FAQList,
  FinalCTA,
  RatingBadge,
  Reviews,
  ServicePanel,
} from "@/components/site/blocks";
import { pageHead } from "@/components/site/seo";

export const Route = createFileRoute("/")({
  head: () =>
    pageHead(
      "Home",
      "Professional mobile car detailing for busy families, pet owners and everyday drivers in Paulding and Cobb counties, Georgia. Request a personalized quote.",
      "/",
    ),
  component: Home,
});

function Home() {
  const featured = gallery.filter((g) => g.featured).slice(0, 3);
  const firstComparison = comparisons[0];
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden bg-ink text-white">
        <div className="wrap grid gap-8 pt-8 pb-10 lg:grid-cols-[45fr_55fr] lg:items-center lg:gap-12 lg:py-16">
          <div className="relative min-w-0 lg:py-6">
            <p className="eyebrow text-teal">
              Mobile car detailing · Paulding &amp; Cobb County, GA
            </p>
            <h1 className="mt-4 text-[clamp(2.35rem,1.1rem+3.9vw,4.4rem)] font-extrabold">
              Life gets messy.
              <span className="block text-teal">Your car doesn't have to.</span>
            </h1>
            <p className="mt-5 max-w-lg text-lg text-mist">
              Professional mobile detailing for busy families, pet owners and everyday drivers. We
              bring the convenience of car care to you.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link to="/request-quote" className={btn({ variant: "teal", size: "lg" })}>
                Get my quote <Arrow />
              </Link>
              <Link to="/services" className={btn({ variant: "outlineDark", size: "lg" })}>
                Explore services
              </Link>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-mist">
              <span>Prefer to talk? {business.phoneDisplay}</span>
              <span className="flex gap-2">
                <ContactAction
                  kind="call"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line-dark px-3 font-semibold text-white hover:border-teal"
                >
                  <Phone className="size-4 text-teal" aria-hidden="true" /> Call
                </ContactAction>
                <ContactAction
                  kind="text"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line-dark px-3 font-semibold text-white hover:border-teal"
                >
                  <MessageSquare className="size-4 text-teal" aria-hidden="true" /> Text
                </ContactAction>
              </span>
            </div>
            <p className="mt-2 text-xs text-mist/80">
              Mobile service. By appointment. No website account required.
            </p>
          </div>
          <div className="relative -mx-4 sm:mx-0">
            <Photo
              src={business.heroImage}
              alt={business.heroImageAlt}
              priority
              ratio="16 / 11"
              className="sm:rounded-lg lg:hidden"
            />
            <Photo
              src={business.heroImage}
              alt={business.heroImageAlt}
              priority
              ratio="1 / 1"
              className="hidden rounded-lg lg:block"
              tagClassName="bottom-3 left-3"
            />
          </div>
        </div>
        {/* Trust strip */}
        <div className="border-t border-line-dark bg-ink-2">
          <div className="wrap grid grid-cols-2 gap-x-4 gap-y-4 py-5 text-sm md:grid-cols-4">
            {business.rating.show && (
              <div className="col-span-2 md:col-span-1">
                <RatingBadge />
                <p className="mt-1 text-xs text-mist">
                  Google rating observed {business.rating.observed}.
                </p>
              </div>
            )}
            <p className="flex items-center gap-2 text-white">
              <Truck className="size-5 shrink-0 text-teal" aria-hidden="true" /> Mobile detailing
            </p>
            <p className="flex items-center gap-2 text-white">
              <CalendarCheck className="size-5 shrink-0 text-teal" aria-hidden="true" /> Local, by
              appointment
            </p>
            <p className="flex items-center gap-2 text-white">
              <MapPin className="size-5 shrink-0 text-teal" aria-hidden="true" /> Paulding &amp;
              Cobb, GA
            </p>
          </div>
        </div>
      </section>

      {/* Services */}
      <section className="bg-paper section-y" aria-labelledby="svc-h">
        <div className="wrap">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <SectionHead
              id="svc-h"
              eyebrow="Find your detail"
              title="A little refresh or some extra attention?"
            >
              From exterior care to a more thorough interior clean, choose what your vehicle needs
              and Bob will help confirm the right service.
            </SectionHead>
            <Link
              to="/services"
              className={btn({ variant: "outlineLight", className: "self-start lg:self-auto" })}
            >
              Compare our services <Arrow />
            </Link>
          </div>
          <div
            className={`mt-12 grid gap-x-8 gap-y-14 sm:grid-cols-2 ${services.length >= 3 ? "lg:grid-cols-3" : ""}`}
          >
            {services.map((s, i) => (
              <ServicePanel key={s.id} s={s} index={i} />
            ))}
          </div>
        </div>
      </section>

      {/* Problem feature */}
      <section className="relative bg-ink section-y text-white" aria-labelledby="mess-h">
        <div className="wrap grid gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-7">
            <Photo
              src="/demo-assets/pet-hair-seat.webp"
              alt="Lifting embedded dog hair from a fabric back seat"
              ratio="3 / 2"
              className="rounded-lg"
            />
          </div>
          <div className="min-w-0 lg:col-span-5 lg:pt-6">
            <p className="eyebrow text-pink">The messy stuff</p>
            <h2 id="mess-h" className="h-section mt-3">
              Love your dog. Not the hair.
            </h2>
            <p className="mt-5 text-lg text-mist">
              Pet hair, spills, crumbs and everyday buildup can be difficult to tackle with an
              ordinary car wash. Bob's customers have highlighted his attention to stubborn interior
              messes and hard-to-reach areas.
            </p>
            <p className="mt-4 text-mist">
              Every vehicle is different. Share a few details and photographs so Bob can recommend
              the appropriate service.
            </p>
            <Link
              to="/request-quote"
              search={{ concern: "pet-hair" }}
              className={btn({ variant: "teal", className: "mt-7" })}
            >
              Tell us what needs attention <Arrow />
            </Link>
          </div>
          <div className="grid items-center gap-8 border-t border-line-dark pt-10 sm:grid-cols-[1fr_1.2fr] lg:col-span-12 lg:grid-cols-[5fr_7fr]">
            <div className="min-w-0 sm:order-2 lg:order-1">
              <h3 className="text-[2rem] font-bold">Life happens in the back seat.</h3>
              <p className="mt-3 text-mist">
                From road trips to everyday family life, give your vehicle the attention it needs.
              </p>
              <Link
                to="/request-quote"
                search={{ concern: "stains" }}
                className="mt-5 inline-flex min-h-11 items-center gap-2 font-semibold text-teal underline underline-offset-4"
              >
                Ask about crumbs, spills and stains <Arrow />
              </Link>
            </div>
            <Photo
              src="/demo-assets/family-backseat.webp"
              alt="Vacuuming crumbs between the back seats of a family vehicle"
              ratio="16 / 9"
              className="rounded-lg sm:order-1 lg:order-2"
            />
          </div>
        </div>
      </section>

      {/* Gallery */}
      <section className="bg-paper section-y" aria-labelledby="gal-h">
        <div className="wrap">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <SectionHead id="gal-h" eyebrow="Our work" title="The difference is in the details.">
              Explore the types of interior and exterior results professional detailing can deliver.
            </SectionHead>
            <Link
              to="/our-work"
              className={btn({ variant: "outlineLight", className: "self-start lg:self-auto" })}
            >
              Explore the gallery <Arrow />
            </Link>
          </div>
          {featured.length > 0 && (
            <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr] lg:grid-rows-2">
              {featured.map((g, i) => (
                <Photo
                  key={g.image}
                  src={g.image}
                  alt={g.alt}
                  sample={g.illustrative}
                  ratio={i === 0 ? "4 / 3" : "3 / 2"}
                  className={`rounded-lg ${i === 0 ? "sm:col-span-2 lg:col-span-1 lg:row-span-2 lg:aspect-auto! lg:h-full" : ""}`}
                />
              ))}
            </div>
          )}
          {firstComparison && (
            <div className="mt-14 grid items-center gap-8 lg:grid-cols-[1fr_1.4fr]">
              <div>
                <p className="eyebrow text-teal-deep">Before &amp; after</p>
                <h3 className="mt-2 text-[2.2rem] font-bold text-ink">
                  From everyday mess to a fresh start.
                </h3>
                <p className="mt-3 text-slate/80">
                  Drag the handle, or use your arrow keys, to compare.
                </p>
              </div>
              <BeforeAfter c={firstComparison} />
            </div>
          )}
        </div>
      </section>

      {/* How it works */}
      <section className="border-t border-line-light bg-white section-y" aria-labelledby="how-h">
        <div className="wrap">
          <SectionHead
            id="how-h"
            eyebrow={home.howItWorks.eyebrow}
            title={home.howItWorks.heading}
          />
          <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
            {home.howItWorks.steps.map((s, i) => (
              <li key={s.title} className="relative border-t-2 border-ink pt-6">
                <span className="font-display text-6xl font-extrabold text-teal-deep">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3 className="mt-3 text-[1.75rem] font-bold text-ink">{s.title}</h3>
                <p className="mt-2 text-slate/80">{s.body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-12 flex flex-col gap-4 border-t border-line-light pt-8 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-2 text-sm text-slate/80">
              <Info className="size-5 shrink-0 text-teal-deep" aria-hidden="true" />{" "}
              {home.howItWorks.notice}
            </p>
            <Link to="/request-quote" className={btn({ variant: "ink" })}>
              {home.howItWorks.cta} <Arrow />
            </Link>
          </div>
        </div>
      </section>

      <Reviews />

      {/* Areas */}
      <section className="bg-paper section-y" aria-labelledby="area-h">
        <div className="wrap grid gap-10 lg:grid-cols-2 lg:items-center">
          <SectionHead
            id="area-h"
            eyebrow="Service areas"
            title="Local car care that comes to you."
          >
            <p>
              {business.name} serves Paulding and Cobb counties and surrounding areas in Georgia.
            </p>
            <p className="mt-3 text-base">
              Not sure whether you're within the service area? Include your city or ZIP code in your
              quote request.
            </p>
          </SectionHead>
          <div>
            <ul className="divide-y divide-line-light border-y border-line-light">
              {business.serviceAreas.map((a) => (
                <li key={a.name} className="flex items-baseline gap-4 py-5">
                  <MapPin
                    className="size-6 shrink-0 translate-y-1 text-teal-deep"
                    aria-hidden="true"
                  />
                  <p className="font-display text-[2.4rem] font-bold leading-none text-ink">
                    {a.name}
                  </p>
                  <p className="ml-auto text-sm text-slate/70">Georgia</p>
                </li>
              ))}
              <li className="flex items-baseline gap-4 py-5 text-slate/80">
                <span className="size-6 shrink-0" aria-hidden="true" />
                <p>…and surrounding areas in Georgia.</p>
              </li>
            </ul>
            <Link
              to="/request-quote"
              search={{ focus: "location" }}
              className={btn({ variant: "ink", className: "mt-5" })}
            >
              Check my location <Arrow />
            </Link>
          </div>
        </div>
      </section>

      {/* Partnerships teaser */}
      <section className="relative overflow-hidden bg-ink text-white" aria-labelledby="part-h">
        <div className="grid lg:grid-cols-2">
          <Photo
            src={business.partnershipImage}
            alt="A quiet residential street with homes and driveways"
            ratio="16 / 10"
            className="lg:aspect-auto! lg:h-full"
          />
          <div className="wrap max-w-none section-y lg:max-w-[620px] lg:pl-16 lg:mr-auto lg:ml-0">
            <p className="eyebrow text-teal">{home.partnershipTeaser.eyebrow}</p>
            <h2 id="part-h" className="h-section mt-3">
              {home.partnershipTeaser.heading}
            </h2>
            <p className="mt-5 text-lg text-mist">{home.partnershipTeaser.body}</p>
            <Link to="/partnerships" className={btn({ variant: "teal", className: "mt-7" })}>
              {home.partnershipTeaser.cta} <Arrow />
            </Link>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="bg-paper section-y" aria-labelledby="faq-h">
        <div className="wrap grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
          <SectionHead id="faq-h" eyebrow="FAQ" title="Good to know before your detail." />
          <FAQList items={faq} />
        </div>
      </section>

      <FinalCTA />
    </>
  );
}
