import { createFileRoute, Link } from "@tanstack/react-router";
import { business, gallery, galleryIntro, home, isApprovedImage, services } from "@/content";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { ContactAction } from "@/components/site/contact";
import { HeroSettle, Reveal } from "@/components/site/motion";
import { Photo, imageSrcSet } from "@/components/site/Photo";
import { SectionHead } from "@/components/site/Section";
import { FinalCTA, Reviews, ServicePanel } from "@/components/site/blocks";
import { localBusinessJsonLd, pageHead } from "@/components/site/seo";
import { PRIVATE_PREVIEW } from "@/config/demo";

const HERO_SIZES = "(min-width: 1024px) 55vw, 100vw";

export const Route = createFileRoute("/")({
  head: () => {
    const h = pageHead("Home", business.seo.homeDescription, "/");
    const hero = business.heroImage;
    // The hero photograph is the largest element on screen: start fetching the right size early.
    const preload =
      hero && isApprovedImage(hero)
        ? [
            {
              rel: "preload",
              as: "image",
              href: hero,
              imageSrcSet: imageSrcSet(hero),
              imageSizes: imageSrcSet(hero) ? HERO_SIZES : undefined,
              fetchPriority: "high",
            },
          ]
        : [];
    return {
      ...h,
      links: [...(h.links ?? []), ...preload],
      // Structured data only once the site is live (the demo stays noindex and claims nothing).
      scripts: PRIVATE_PREVIEW
        ? []
        : [{ type: "application/ld+json", children: JSON.stringify(localBusinessJsonLd()) }],
    };
  },
  component: Home,
});

/** "Life gets messy. Your car doesn't have to." -> two lines, one h1, same words. */
function splitTagline(t: string): [string, string] {
  const m = /^(.+?[.!?])\s+(.+)$/.exec(t.trim());
  return m ? [m[1] ?? t, m[2] ?? ""] : [t, ""];
}

function Home() {
  const featured = gallery.filter((g) => g.featured).slice(0, 3);
  const [lead] = featured;
  const [h1a, h1b] = splitTagline(business.tagline);
  const meet = business.meetBob;
  const meetShown = meet.show && meet.body.trim();
  const meetImage = meetShown && meet.image && isApprovedImage(meet.image) ? meet.image : "";
  const trust = home.trust.items;
  const r = business.rating;
  return (
    <>
      {/* A. Hero: editorial split on ivory. Phones: headline and action first, photograph directly beneath. */}
      <section className="bg-paper">
        <div className="grid [--gutter:clamp(1rem,5vw,4rem)] max-lg:px-(--gutter) lg:grid-cols-[45fr_55fr]">
          <div className="min-w-0 pt-6 pb-6 sm:pt-10 lg:flex lg:flex-col lg:justify-center lg:py-14 lg:pr-8 xl:pr-12 lg:pl-[max(var(--gutter),calc((100vw-1240px)/2+var(--gutter)))]">
            <p className="eyebrow text-teal-deep">{home.hero.eyebrow}</p>
            <h1 className="h-display mt-3 text-ink">
              {h1a}
              {h1b && (
                <>
                  {" "}
                  <span className="block text-teal-deep">{h1b}</span>
                </>
              )}
            </h1>
            <p className="mt-3 text-base text-muted-ink lg:hidden">
              Bob comes to you in {business.areaLabel}. By appointment.
            </p>
            <p className="text-lead mt-5 hidden max-w-md text-muted-ink lg:block">
              {home.hero.lead}
            </p>
            <div className="mt-5 flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3 lg:mt-8">
              <Link
                to="/request-quote"
                className={btn({ variant: "primary", size: "lg", className: "w-full sm:w-auto" })}
              >
                {home.hero.primaryCta} <Arrow />
              </Link>
              <Link
                to="/services"
                className={btn({
                  variant: "outlineLight",
                  size: "lg",
                  className: "hidden sm:inline-flex",
                })}
              >
                {home.hero.secondaryCta}
              </Link>
              <Link
                to="/services"
                className="group inline-flex min-h-11 items-center justify-center gap-1.5 text-sm font-semibold text-teal-deep underline decoration-teal-deep/40 underline-offset-4 sm:hidden"
              >
                {home.hero.secondaryCta} <Arrow />
              </Link>
            </div>
            <div className="mt-8 hidden border-t border-line-light pt-5 text-sm text-muted-ink lg:block">
              <p>{business.serviceAreaText}</p>
              <p className="mt-1">
                Prefer to talk?{" "}
                <ContactAction
                  kind="call"
                  className="font-semibold text-ink underline decoration-teal-deep/50 underline-offset-4 hover:decoration-teal-deep"
                >
                  {business.phoneDisplay}
                </ContactAction>{" "}
                or{" "}
                <ContactAction
                  kind="text"
                  className="font-semibold text-ink underline decoration-teal-deep/50 underline-offset-4 hover:decoration-teal-deep"
                >
                  text
                </ContactAction>
                .
              </p>
            </div>
          </div>
          <HeroSettle className="-mx-(--gutter) sm:mx-0 lg:min-h-[32rem]">
            <Photo
              src={business.heroImage}
              alt={business.heroImageAlt}
              priority
              ratio=""
              sizes={HERO_SIZES}
              className="aspect-[5/4] sm:aspect-[16/9] sm:rounded-sm lg:aspect-auto lg:h-full lg:rounded-none"
              imgClassName="object-[50%_30%] lg:object-center"
              tagClassName="top-3 right-3 lg:top-auto lg:right-auto lg:bottom-3 lg:left-3"
            />
          </HeroSettle>
        </div>
      </section>

      {/* C. Trust and convenience strip */}
      <section aria-label="At a glance" className="border-y border-line-light bg-stone">
        <div className="wrap flex flex-wrap items-center justify-center gap-x-5 gap-y-1 py-3 text-sm sm:grid sm:grid-cols-3 sm:gap-0 sm:py-0 lg:grid-cols-4">
          {trust.map((t) => (
            <p
              key={t.title}
              className="text-ink sm:border-l sm:border-line-light sm:py-5 sm:pl-6 sm:first:border-l-0 sm:first:pl-0"
            >
              <strong className="font-semibold">{t.title}</strong>
              <span className="hidden text-muted-ink sm:mt-0.5 sm:block">{t.text}</span>
            </p>
          ))}
          {r.show && r.value && (
            <p className="hidden text-ink sm:block sm:border-l sm:border-line-light sm:py-5 sm:pl-6 max-lg:sm:hidden">
              <strong className="font-semibold">
                {r.value} / 5 on {r.source}
              </strong>
              <span className="mt-0.5 block text-muted-ink">
                {r.count} historical reviews, observed {r.observed}
              </span>
            </p>
          )}
        </div>
      </section>

      {/* D. Services */}
      <section className="bg-paper section-y" aria-labelledby="svc-h">
        <div className="wrap">
          <Reveal className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <SectionHead
              id="svc-h"
              eyebrow={home.servicesIntro.eyebrow}
              title={home.servicesIntro.heading}
            >
              {home.servicesIntro.body}
            </SectionHead>
            <Link
              to="/services"
              className="group inline-flex min-h-11 items-center gap-2 self-start font-semibold text-teal-deep underline decoration-teal-deep/40 underline-offset-4 hover:decoration-teal-deep lg:self-auto"
            >
              {home.servicesIntro.cta} <Arrow />
            </Link>
          </Reveal>
          <div
            className={`mt-7 grid gap-x-6 gap-y-5 divide-y divide-line-light sm:mt-12 md:gap-y-12 md:divide-y-0 lg:gap-x-10 ${services.length >= 3 ? "md:grid-cols-3 lg:[&>*:nth-child(2)]:mt-14" : "md:grid-cols-2"}`}
          >
            {services.map((s, i) => (
              <Reveal key={s.id} delay={i * 80} className="max-md:pt-5 max-md:first:pt-0">
                <ServicePanel s={s} index={i} />
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* E. Workmanship (charcoal). The owner's photographs are small portraits, so they are shown near
          their native size as a staggered strip rather than blown up. */}
      <section className="on-dark bg-ink section-y text-white" aria-labelledby="gal-h">
        <div className="wrap grid gap-8 lg:grid-cols-[4fr_8fr] lg:items-start lg:gap-14">
          <Reveal className="lg:pt-4">
            <SectionHead
              id="gal-h"
              eyebrow={home.workmanship.eyebrow}
              title={home.workmanship.heading}
              tone="dark"
              rule
            >
              {lead && galleryIntro && <p>{galleryIntro}</p>}
            </SectionHead>
            <Link
              to="/our-work"
              className="group mt-5 inline-flex min-h-11 items-center gap-2 font-semibold text-teal underline decoration-teal/40 underline-offset-4 hover:decoration-teal"
            >
              {home.workmanship.cta} <Arrow />
            </Link>
          </Reveal>
          {lead && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:gap-5">
              {featured.map((g, i) => (
                <Reveal
                  key={g.image}
                  delay={i * 90}
                  className={`min-w-0 ${i === 0 ? "col-span-2 sm:col-span-1" : ""} ${i === 1 ? "sm:mt-6 lg:mt-10" : ""} ${i === 2 ? "sm:mt-12 lg:mt-20" : ""}`}
                >
                  <Photo
                    src={g.image}
                    alt={g.alt}
                    sample={g.illustrative || undefined}
                    ratio=""
                    fit="smart"
                    fitFrame={i === 0 ? { base: "16 / 10", sm: "4 / 5" } : "4 / 5"}
                    sizes="(min-width: 1024px) 24vw, (min-width: 640px) 48vw, 100vw"
                    className={`photo-lift rounded-sm ${i === 0 ? "aspect-[16/10] sm:aspect-[4/5]" : "aspect-[4/5]"}`}
                  />
                  {g.caption && <p className="mt-2 text-sm text-mist">{g.caption}</p>}
                </Reveal>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* F. How it works */}
      <section className="bg-stone section-y" aria-labelledby="how-h">
        <div className="wrap">
          <Reveal>
            <SectionHead
              id="how-h"
              eyebrow={home.howItWorks.eyebrow}
              title={home.howItWorks.heading}
            />
          </Reveal>
          <Reveal as="ol" className="mt-7 grid gap-6 sm:mt-12 md:grid-cols-3 md:gap-10">
            {home.howItWorks.steps.map((s, i) => (
              <li
                key={s.title}
                className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 border-t border-ink/30 pt-4 md:block md:pt-5"
              >
                <span className="font-display text-[1.6rem] leading-none font-bold text-teal-deep md:text-[2rem]">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div>
                  <h3 className="h-sub text-ink md:mt-4">{s.title}</h3>
                  <p className="mt-1.5 text-base text-muted-ink">{s.body}</p>
                </div>
              </li>
            ))}
          </Reveal>
          <div className="mt-8 flex flex-col gap-4 sm:mt-12 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-ink sm:text-base">{home.howItWorks.notice}</p>
            <Link to="/request-quote" className={btn({ variant: "primary" })}>
              {home.howItWorks.cta} <Arrow />
            </Link>
          </div>
        </div>
      </section>

      {/* G. Customer feedback */}
      <Reviews />

      {/* H. Meet Bob and service areas */}
      <section className="bg-stone section-y" aria-labelledby="area-h">
        <div className="wrap grid gap-8 lg:grid-cols-2 lg:gap-16">
          <Reveal>
            {meetImage && (
              <Photo
                src={meetImage}
                alt={`${meet.heading}`}
                ratio="4 / 3"
                fit="smart"
                sizes="(min-width: 1024px) 40vw, 100vw"
                className="mb-6 rounded-sm"
              />
            )}
            <SectionHead
              id="area-h"
              eyebrow={home.meet.eyebrow}
              title={meetShown ? meet.heading : home.meet.heading}
            >
              <p>{meetShown ? meet.body : business.aboutIntro}</p>
            </SectionHead>
            <Link
              to="/about"
              className="group mt-5 inline-flex min-h-11 items-center gap-2 font-semibold text-teal-deep underline decoration-teal-deep/40 underline-offset-4 hover:decoration-teal-deep"
            >
              {home.meet.cta} <Arrow />
            </Link>
          </Reveal>
          <Reveal delay={80}>
            <p className="eyebrow text-muted-ink">Where Bob works</p>
            <ul className="mt-3 divide-y divide-line-light border-y border-line-light">
              {business.serviceAreas.map((a) => (
                <li key={a.name} className="py-4 sm:py-5">
                  <p className="h-sub font-display text-ink">{a.name}</p>
                  {a.note && <p className="mt-1 text-sm text-muted-ink">{a.note}</p>}
                </li>
              ))}
              <li className="py-3 text-sm text-muted-ink sm:py-4">
                …and surrounding areas in Georgia.
              </li>
            </ul>
            <Link
              to="/request-quote"
              search={{ focus: "location" }}
              className="group mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-teal-deep underline decoration-teal-deep/40 underline-offset-4 hover:decoration-teal-deep"
            >
              Check my location <Arrow />
            </Link>
          </Reveal>
        </div>
      </section>

      {/* I. Partnerships preview */}
      <section className="bg-paper section-y" aria-labelledby="part-h">
        <div className="wrap grid items-center gap-8 lg:grid-cols-[6fr_5fr] lg:gap-16">
          <Reveal>
            <Photo
              src={business.partnershipImage}
              alt="A quiet residential street with homes and driveways"
              ratio="16 / 10"
              sizes="(min-width: 1024px) 55vw, 100vw"
              className="photo-lift rounded-sm"
            />
          </Reveal>
          <Reveal delay={80}>
            <p className="eyebrow text-teal-deep">{home.partnershipTeaser.eyebrow}</p>
            <h2 id="part-h" className="h-section mt-3 text-ink">
              {home.partnershipTeaser.heading}
            </h2>
            <p className="text-lead mt-4 text-muted-ink">{home.partnershipTeaser.body}</p>
            <Link
              to="/partnerships"
              className={btn({ variant: "outlineLight", className: "mt-6" })}
            >
              {home.partnershipTeaser.cta} <Arrow />
            </Link>
          </Reveal>
        </div>
      </section>

      {/* J. Final call to action */}
      <FinalCTA title={home.finalCta.heading} body={home.finalCta.body} cta={home.finalCta.cta} />
    </>
  );
}
