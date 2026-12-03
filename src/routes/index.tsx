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
import { localBusinessJsonLd, pageHead } from "@/components/site/seo";
import { PRIVATE_PREVIEW } from "@/config/demo";

export const Route = createFileRoute("/")({
  head: () => {
    const h = pageHead("Home", business.seo.homeDescription, "/");
    return {
      ...h,
      // Structured data only once the site is live (the demo stays noindex and claims nothing).
      scripts: PRIVATE_PREVIEW
        ? []
        : [{ type: "application/ld+json", children: JSON.stringify(localBusinessJsonLd()) }],
    };
  },
  component: Home,
});

function Home() {
  const story = home.customerStory;
  const featured = gallery.filter((g) => g.featured).slice(0, 3);
  const firstComparison = comparisons[0];
  return (
    <>
      {/* Hero: on phones the photo sits behind the headline (one image element, no duplicate download);
          from lg up it returns to the two-column desktop layout. */}
      <section className="relative overflow-hidden bg-ink text-white">
        <div className="relative lg:static">
          <div className="wrap grid pt-0 pb-0 lg:grid-cols-[45fr_55fr] lg:items-center lg:gap-12 lg:py-16">
            <div className="relative z-10 flex min-h-[min(33rem,calc(100svh-10rem))] min-w-0 flex-col justify-end pt-[clamp(3rem,16svh,10rem)] pb-6 lg:block lg:min-h-0 lg:py-6">
              <p className="eyebrow text-teal">
                <span className="lg:hidden">Mobile detailing · we come to you</span>
                <span className="hidden lg:inline">
                  Mobile car detailing · {business.areaLabel}
                </span>
              </p>
              <h1 className="mt-2 text-[clamp(2.3rem,1.1rem+3.9vw,4.4rem)] max-lg:leading-[0.95] font-extrabold lg:mt-4">
                Life gets messy.
                <span className="block text-teal">Your car doesn't have to.</span>
              </h1>
              <p className="mt-3 text-base text-white/90 lg:hidden">
                Bob comes to you in {business.areaLabel}. By appointment.
              </p>
              <p className="mt-5 hidden max-w-lg text-lg text-mist lg:block">
                Professional mobile detailing for busy families, pet owners and everyday drivers. We
                bring the convenience of car care to you.
              </p>
              <div className="mt-5 flex flex-col gap-3 sm:flex-row lg:mt-7">
                <Link
                  to="/request-quote"
                  className={btn({ variant: "teal", size: "lg", className: "w-full sm:w-auto" })}
                >
                  Get my quote <Arrow />
                </Link>
                <Link
                  to="/services"
                  className={btn({
                    variant: "outlineDark",
                    size: "lg",
                    className: "hidden sm:inline-flex",
                  })}
                >
                  Explore services
                </Link>
                <Link
                  to="/services"
                  className="inline-flex min-h-11 items-center justify-center gap-1 text-sm font-semibold text-white underline decoration-teal decoration-2 underline-offset-4 sm:hidden"
                >
                  See our services
                </Link>
              </div>
              <div className="mt-5 hidden flex-wrap items-center gap-x-4 gap-y-2 text-sm text-mist lg:flex">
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
              <p className="mt-2 hidden text-xs text-mist/80 lg:block">
                Mobile service. By appointment. No website account required.
              </p>
            </div>
            <div className="absolute inset-0 lg:relative lg:inset-auto">
              {/* One image element, resized with CSS: no duplicate download. */}
              <Photo
                src={business.heroImage}
                alt={business.heroImageAlt}
                priority
                ratio=""
                sizes="(min-width: 1024px) 55vw, 100vw"
                className="h-full lg:aspect-square lg:h-auto lg:rounded-lg"
                imgClassName="object-[50%_28%] lg:object-center"
                tagClassName="top-3 right-3 lg:top-auto lg:right-auto lg:bottom-3 lg:left-3"
              />
              <div
                className="absolute inset-0 bg-linear-to-t from-ink from-[40%] via-ink/80 via-[68%] to-ink/25 lg:hidden"
                aria-hidden="true"
              />
            </div>
          </div>
        </div>
        {/* Trust strip */}
        <div className="border-t border-line-dark bg-ink-2">
          <div className="wrap flex flex-wrap items-center gap-x-5 gap-y-1.5 py-3 text-[13px] md:grid md:grid-cols-4 md:gap-x-4 md:gap-y-4 md:py-5 md:text-sm">
            {business.rating.show && business.rating.value && (
              <div className="w-full md:col-span-1 md:w-auto">
                <RatingBadge />
                <p className="mt-0.5 text-[11px] text-mist md:mt-1 md:text-xs">
                  Google rating observed {business.rating.observed}.
                </p>
              </div>
            )}
            <p className="flex items-center gap-1.5 text-white md:gap-2">
              <Truck className="size-4 shrink-0 text-teal md:size-5" aria-hidden="true" /> Mobile
              detailing
            </p>
            <p className="flex items-center gap-1.5 text-white md:gap-2">
              <CalendarCheck className="size-4 shrink-0 text-teal md:size-5" aria-hidden="true" />{" "}
              Local, by appointment
            </p>
            <p className="flex items-center gap-1.5 text-white md:gap-2">
              <MapPin className="size-4 shrink-0 text-teal md:size-5" aria-hidden="true" />{" "}
              {business.areaLabelShort}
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
            className={`mt-8 grid gap-x-8 gap-y-6 divide-y divide-line-light sm:mt-12 sm:gap-y-14 sm:divide-y-0 sm:grid-cols-2 ${services.length >= 3 ? "lg:grid-cols-3" : ""}`}
          >
            {services.map((s, i) => (
              <ServicePanel key={s.id} s={s} index={i} />
            ))}
          </div>
        </div>
      </section>

      {/* Problem feature */}
      <section className="relative bg-ink section-y text-white" aria-labelledby="mess-h">
        <div className="wrap grid gap-6 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-7">
            <Photo
              src={story.lead.image}
              alt={story.lead.imageAlt}
              ratio="3 / 2"
              className="rounded-lg"
            />
          </div>
          <div className="min-w-0 lg:col-span-5 lg:pt-6">
            <p className="eyebrow text-pink">{story.lead.eyebrow}</p>
            <h2 id="mess-h" className="h-section mt-3">
              {story.lead.heading}
            </h2>
            <p className="mt-3 text-base text-mist sm:mt-5 sm:text-lg">{story.lead.body}</p>
            <p className="mt-4 hidden text-mist sm:block">{story.lead.note}</p>
            <Link
              to="/request-quote"
              search={{ concern: story.lead.concern }}
              className={btn({ variant: "teal", className: "mt-7" })}
            >
              {story.lead.cta} <Arrow />
            </Link>
          </div>
          <div className="grid items-center gap-5 border-t border-line-dark pt-6 sm:gap-8 sm:pt-10 sm:grid-cols-[1fr_1.2fr] lg:col-span-12 lg:grid-cols-[5fr_7fr]">
            <div className="min-w-0 sm:order-2 lg:order-1">
              <h3 className="text-[1.6rem] font-bold sm:text-[2rem]">{story.secondary.heading}</h3>
              <p className="mt-3 text-mist">{story.secondary.body}</p>
              <Link
                to="/request-quote"
                search={{ concern: story.secondary.concern }}
                className="mt-5 inline-flex min-h-11 items-center gap-2 font-semibold text-teal underline underline-offset-4"
              >
                {story.secondary.cta} <Arrow />
              </Link>
            </div>
            <Photo
              src={story.secondary.image}
              alt={story.secondary.imageAlt}
              ratio="16 / 9"
              sizes="(min-width: 1024px) 55vw, (min-width: 640px) 50vw, 100vw"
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
            <div
              data-count={featured.length}
              tabIndex={0}
              role="group"
              aria-label="Featured photos. Scroll sideways to see more."
              className={`bleed mt-6 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 sm:mx-0 sm:mt-10 sm:grid sm:overflow-visible sm:px-0 sm:pb-0 ${
                featured.length === 1
                  ? "sm:mx-auto sm:max-w-3xl"
                  : featured.length === 2
                    ? "sm:grid-cols-2"
                    : "sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr] lg:grid-rows-2"
              }`}
            >
              {featured.map((g, i) => {
                const lead = featured.length >= 3 && i === 0;
                return (
                  <Photo
                    key={g.image}
                    src={g.image}
                    alt={g.alt}
                    sample={g.illustrative}
                    ratio={featured.length === 1 ? "16 / 10" : lead ? "4 / 3" : "3 / 2"}
                    sizes="(min-width: 1024px) 40vw, (min-width: 640px) 50vw, 72vw"
                    className={`w-[72%] shrink-0 snap-center rounded-lg sm:w-auto sm:shrink ${lead ? "sm:col-span-2 lg:col-span-1 lg:row-span-2 lg:aspect-auto! lg:h-full" : ""}`}
                  />
                );
              })}
            </div>
          )}
          {firstComparison && (
            <div className="mt-10 grid items-center gap-5 sm:mt-14 sm:gap-8 lg:grid-cols-[1fr_1.4fr]">
              <div>
                <p className="eyebrow text-teal-deep">Before &amp; after</p>
                <h3 className="mt-2 text-[1.8rem] font-bold text-ink sm:text-[2.2rem]">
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
          <ol className="mt-6 grid gap-4 sm:mt-12 md:grid-cols-3 md:gap-8">
            {home.howItWorks.steps.map((s, i) => (
              <li
                key={s.title}
                className="relative grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 border-t-2 border-ink pt-3 md:block md:pt-6"
              >
                <span className="row-span-2 font-display text-5xl max-sm:leading-none font-extrabold text-teal-deep md:text-6xl">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3 className="text-[1.4rem] font-bold text-ink md:mt-3 md:text-[1.75rem]">
                  {s.title}
                </h3>
                <p className="mt-1 text-sm text-slate/80 md:mt-2 md:text-base">{s.body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-6 flex flex-col gap-4 border-t border-line-light pt-6 sm:mt-12 sm:pt-8 sm:flex-row sm:items-center sm:justify-between">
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
            <p>{business.serviceAreaText}</p>
            <p className="mt-3 hidden text-base sm:block">
              Not sure whether you're within the service area? Include your city or ZIP code in your
              quote request.
            </p>
          </SectionHead>
          <div>
            <ul className="divide-y divide-line-light border-y border-line-light max-sm:mt-2">
              {business.serviceAreas.map((a) => (
                <li key={a.name} className="flex items-baseline gap-3 py-3 sm:gap-4 sm:py-5">
                  <MapPin
                    className="size-5 shrink-0 translate-y-0.5 text-teal-deep sm:size-6 sm:translate-y-1"
                    aria-hidden="true"
                  />
                  <p className="font-display text-[1.8rem] font-bold leading-none text-ink sm:text-[2.4rem]">
                    {a.name}
                  </p>
                  <p className="ml-auto text-sm text-slate/70">Georgia</p>
                </li>
              ))}
              <li className="flex items-baseline gap-3 py-3 text-slate/80 sm:gap-4 sm:py-5">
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
            ratio="16 / 9"
            sizes="(min-width: 1024px) 50vw, 100vw"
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
