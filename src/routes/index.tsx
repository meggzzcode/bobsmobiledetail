import { createFileRoute, Link } from "@tanstack/react-router";
import {
  business,
  comparisons,
  gallery,
  galleryIntro,
  home,
  isApprovedImage,
  services,
} from "@/content";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { BeforeAfter, canShowComparison } from "@/components/site/BeforeAfter";
import { HeroSettle, Reveal } from "@/components/site/motion";
import { Photo, imageSrcSet } from "@/components/site/Photo";
import { SectionHead } from "@/components/site/Section";
import { FinalCTA, RatingBadge, Reviews, ServicePanel } from "@/components/site/blocks";
import { RecentWork } from "@/components/site/RecentWork";
import { localBusinessJsonLd, pageHead } from "@/components/site/seo";
import { PRIVATE_PREVIEW } from "@/config/demo";
import { heroPhoto } from "@/components/site/hero";
import { REVIEW_PHOTOS } from "@/content/review-photos";
import { Instagram } from "lucide-react";

/** Sample wording so Bob can see the idea; he replaces it with his own words (Business > Meet Bob in the CMS).
 *  Shown only in a private preview, always labelled, and never when his own text is filled in. */
const SAMPLE_MEET = {
  heading: "Hi, I'm Bob.",
  body: "I love cleaning cars, and I bring that care to you: your driveway, your workplace or your apartment community. Tell me what bugs you about the vehicle, whether that's dog hair, spills or a dull finish, and I'll tell you plainly what I can do and what it will cost.",
};

const HERO_SIZES = "100vw";

export const Route = createFileRoute("/")({
  head: () => {
    const h = pageHead("Home", business.seo.homeDescription, "/");
    const { src: hero, crops } = heroPhoto(business.heroImage, business.heroImageAlt);
    // The hero photograph is the largest element on screen: start fetching the right size early.
    const preload =
      hero && isApprovedImage(hero)
        ? (crops
            ? [
                { media: "(max-width: 1023.98px)", set: crops.narrow },
                { media: "(min-width: 1024px)", set: crops.wide },
              ]
            : [{ media: undefined, set: imageSrcSet(hero) }]
          ).map(({ media, set }) => ({
            rel: "preload",
            as: "image",
            // With crops there is no href: each screen fetches only its own candidate.
            href: crops ? undefined : hero,
            media,
            imageSrcSet: set,
            imageSizes: set ? HERO_SIZES : undefined,
            fetchPriority: "high" as const,
          }))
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
  // Real work only: sample pictures never appear in a row that says it is Bob's.
  // The photos Bob marked "Show on homepage" come first.
  const recent = gallery
    .filter((g) => g.visible !== false && !g.illustrative && isApprovedImage(g.image))
    .sort((a, b) => Number(!!b.featured) - Number(!!a.featured));
  const hero = heroPhoto(business.heroImage, business.heroImageAlt);
  const row = [...(REVIEW_PHOTOS?.work.filter((w) => !w.image.includes("audi")) ?? []), ...recent];
  const [h1a, h1b] = splitTagline(business.tagline);
  const meet = business.meetBob;
  const meetShown = meet.show && meet.body.trim();
  const meetSample = PRIVATE_PREVIEW && !meetShown;
  const meetImage = meetShown && meet.image && isApprovedImage(meet.image) ? meet.image : "";
  const trust = home.trust.items;
  const pair = comparisons.find(canShowComparison);
  const r = business.rating;
  return (
    <>
      {/* A. Hero: one full-width photograph, a short headline, one action and the real rating. */}
      <section className="on-dark under-header relative isolate flex min-h-[27rem] items-end overflow-hidden bg-ink-2 text-white sm:min-h-[38rem] lg:min-h-[min(92svh,54rem)]">
        <HeroSettle className="hero-drift absolute inset-0 -z-10">
          <Photo
            src={hero.src}
            alt={hero.alt}
            crops={hero.crops}
            priority
            ratio=""
            sizes={HERO_SIZES}
            className="size-full"
            imgClassName="object-[50%_40%]"
            tagClassName="right-3 bottom-3 max-sm:top-[calc(var(--header-h)+0.25rem)] max-sm:bottom-auto"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-ink-2 via-ink-2/55 to-ink-2/10 lg:bg-gradient-to-tr lg:via-ink-2/60"
          />
        </HeroSettle>
        <div className="hero-rise wrap w-full pt-12 pb-7 max-[359px]:pt-4 max-[359px]:pb-4 sm:pt-24 sm:pb-16 lg:pb-24">
          <h1 className="h-display max-w-5xl max-[359px]:text-[2.1rem]">
            {/* The search wording is part of the heading, styled as the small label above the tagline. */}
            <span className="eyebrow mb-3 block leading-normal text-teal max-[359px]:mb-2">
              {home.hero.eyebrow}
            </span>{" "}
            {h1a}
            {h1b && (
              <>
                {" "}
                <span className="block text-teal">{h1b}</span>
              </>
            )}
          </h1>
          <div>
            <p className="text-lead mt-4 max-w-md text-white/90 max-[359px]:hidden">
              {home.hero.lead}
            </p>
            <p className="mt-1 text-base text-mist">Serving {business.serviceAreaPhrase}, GA.</p>
          </div>
          <div className="mt-5 flex flex-col gap-4 max-[359px]:mt-3 sm:mt-8 sm:flex-row sm:items-center sm:gap-8">
            <Link
              to="/request-quote/"
              data-hero-cta
              className={btn({
                variant: "teal",
                size: "lg",
                className: "w-full sm:w-auto sm:px-10",
              })}
            >
              {home.hero.primaryCta} <Arrow />
            </Link>
            {r.show && r.value && (
              <div>
                <RatingBadge />
                {r.note && <p className="mt-1 text-sm text-mist">{r.note}</p>}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* C. Trust and convenience strip */}
      <section
        aria-label="At a glance"
        className="on-dark border-b border-line-dark bg-ink-2 text-white"
      >
        <div className="wrap flex flex-wrap items-center justify-center gap-x-5 gap-y-1 py-3 text-sm sm:grid sm:grid-cols-3 sm:gap-0 sm:py-0 lg:grid-cols-4">
          {trust.map((t) => (
            <p
              key={t.title}
              className="sm:border-l sm:border-line-dark sm:py-6 sm:pl-6 sm:first:border-l-0 sm:first:pl-0"
            >
              <strong className="font-semibold">{t.title}</strong>
              <span className="hidden text-mist sm:mt-0.5 sm:block">{t.text}</span>
            </p>
          ))}
          {r.show && r.value && (
            <p className="hidden sm:block sm:border-l sm:border-line-dark sm:py-6 sm:pl-6 max-lg:sm:hidden">
              <strong className="font-semibold">
                {r.value} / 5 on {r.source}
              </strong>
              <span className="mt-0.5 block text-mist">{r.count} reviews</span>
            </p>
          )}
        </div>
      </section>

      {/* E. Recent work first: one swipeable row of Bob's own photographs. */}
      {row.length > 0 && (
        <section className="on-dark bg-ink section-y text-white" aria-labelledby="gal-h">
          <div className="wrap">
            <Reveal className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <SectionHead
                id="gal-h"
                eyebrow={home.workmanship.eyebrow}
                title={home.workmanship.heading}
                tone="dark"
              >
                {galleryIntro && <p>{galleryIntro}</p>}
              </SectionHead>
              <Link
                to="/our-work/"
                className="group inline-flex min-h-11 items-center gap-2 self-start font-semibold underline underline-offset-4 text-teal decoration-teal/40 hover:decoration-teal lg:self-auto"
              >
                {home.workmanship.cta} <Arrow />
              </Link>
            </Reveal>
            <RecentWork items={row} />
            {business.instagram && (
              <a
                href={business.instagram}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="see-instagram"
                className={btn({ variant: "outlineDark", className: "mt-4 max-sm:w-full" })}
              >
                <Instagram className="size-5" aria-hidden="true" /> See more on Instagram
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            )}
          </div>
        </section>
      )}

      {/* D. Services */}
      <section className="bg-paper section-y" aria-labelledby="svc-h">
        <div className="wrap">
          <Reveal className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <SectionHead
              id="svc-h"
              eyebrow={home.servicesIntro.eyebrow}
              title={home.servicesIntro.heading}
            >
              {home.servicesIntro.body}
            </SectionHead>
            <Link
              to="/services/"
              className="group inline-flex min-h-11 items-center gap-2 self-start font-semibold underline underline-offset-4 text-teal-deep decoration-teal-deep/40 hover:decoration-teal-deep lg:self-auto"
            >
              {home.servicesIntro.cta} <Arrow />
            </Link>
          </Reveal>
          <div
            className={`mt-8 grid items-stretch gap-5 sm:mt-12 sm:grid-cols-2 ${services.length >= 4 ? "lg:grid-cols-4" : services.length === 3 ? "lg:grid-cols-3" : ""}`}
          >
            {services.map((s) => (
              <ServicePanel key={s.id} s={s} />
            ))}
          </div>
        </div>
      </section>

      {/* D2. See the difference: the owner's own before/after pair, only when one is verified (or a labelled
          sample in a private preview). Nothing moves until the visitor drags it. */}
      {pair && (
        <section
          className="on-dark relative overflow-hidden bg-ink section-y text-white"
          aria-labelledby="diff-h"
        >
          <div className="wrap grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)] lg:gap-16">
            <Reveal className="flex flex-col items-start gap-5">
              <SectionHead
                id="diff-h"
                eyebrow="The difference"
                title="See what a visit changes"
                tone="dark"
              >
                <p>Drag the handle to compare before and after.</p>
              </SectionHead>
              <Link
                to="/our-work/"
                className="group inline-flex min-h-11 items-center gap-2 self-start font-semibold underline underline-offset-4 text-teal decoration-teal/40 hover:decoration-teal lg:self-auto"
              >
                {"See more of our work"} <Arrow />
              </Link>
            </Reveal>
            <div className="rounded-3xl bg-white p-3 text-ink shadow-lift sm:p-5">
              <BeforeAfter c={pair} />
            </div>
          </div>
        </section>
      )}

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
          <ol className="mt-8 grid gap-7 sm:mt-12 md:grid-cols-3 md:gap-8">
            {home.howItWorks.steps.map((s, i) => (
              <li key={s.title} className="grid grid-cols-[auto_1fr] gap-x-5 md:block">
                <span
                  aria-hidden="true"
                  className="font-display text-6xl leading-none font-extrabold text-teal-deep md:block md:text-8xl"
                >
                  {i + 1}
                </span>
                <div className="border-t-2 border-ink pt-3 md:mt-3 md:pt-4">
                  <h3 className="h-sub text-ink">{s.title}</h3>
                  <p className="mt-2 max-w-xs text-base text-muted-ink">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-8 text-base font-semibold text-ink">{home.howItWorks.notice}</p>
        </div>
      </section>

      {/* G. Customer feedback */}
      <Reviews />

      {/* H. Meet Bob and service areas */}
      <section className="bg-warm section-y" aria-labelledby="area-h">
        <div className="wrap grid gap-10 lg:grid-cols-[7fr_5fr] lg:gap-16">
          <Reveal className="lg:self-center">
            {meetImage && (
              <Photo
                src={meetImage}
                alt={`${meet.heading}`}
                ratio="4 / 3"
                sizes="(min-width: 1024px) 40vw, 100vw"
                className="mb-6 rounded-3xl"
              />
            )}
            <SectionHead
              id="area-h"
              eyebrow={home.meet.eyebrow}
              title={
                meetShown ? meet.heading : meetSample ? SAMPLE_MEET.heading : home.meet.heading
              }
            >
              <p>{meetShown ? meet.body : meetSample ? SAMPLE_MEET.body : business.aboutIntro}</p>
              {!meetShown && meetSample && (
                <p className="mt-2 text-sm text-muted-ink" data-testid="meet-sample-label">
                  Draft wording for Bob to rewrite. Not shown on the live site.
                </p>
              )}
            </SectionHead>
            <Link
              to="/about/"
              className="group mt-5 inline-flex min-h-11 items-center gap-2 font-semibold text-teal-deep underline decoration-teal-deep/40 underline-offset-4 hover:decoration-teal-deep"
            >
              {home.meet.cta} <Arrow />
            </Link>
          </Reveal>
          <Reveal
            delay={80}
            className="on-dark ink-glow self-start rounded-3xl p-6 text-white shadow-lift sm:p-9"
          >
            <p className="eyebrow text-teal">Where Bob works</p>
            <ul className="mt-3 divide-y divide-line-dark">
              {business.serviceAreas.map((a) => (
                <li key={a.name} className="py-4 sm:py-5">
                  <p className="font-display text-3xl leading-none font-extrabold uppercase sm:text-4xl">
                    {a.name}
                  </p>
                  {a.note && <p className="mt-1.5 text-sm text-mist">{a.note}</p>}
                </li>
              ))}
              <li className="pt-4 text-sm text-mist">…and surrounding areas in Georgia.</li>
            </ul>
            <Link
              to="/areas/"
              className="group mt-4 inline-flex min-h-11 items-center gap-2 font-semibold text-teal underline decoration-teal/40 underline-offset-4 hover:decoration-teal"
            >
              See service areas <Arrow />
            </Link>
          </Reveal>
        </div>
      </section>

      {/* I. Partnerships preview */}
      <section className="bg-paper section-y" aria-labelledby="part-h">
        <div className="wrap grid grid-cols-1 items-center lg:grid-cols-12">
          <Photo
            src={business.partnershipImage}
            alt="A quiet residential street with homes and driveways"
            ratio="4 / 3"
            sizes="(min-width: 1024px) 65vw, 100vw"
            className="photo-lift rounded-3xl shadow-lift lg:col-start-1 lg:col-end-9 lg:row-start-1"
            tagClassName="top-3 left-3"
          />
          <Reveal className="relative mx-3 -mt-12 rounded-3xl bg-white p-6 shadow-lift sm:mx-8 sm:p-9 lg:col-start-7 lg:col-end-13 lg:row-start-1 lg:m-0">
            <p className="eyebrow text-teal-deep">{home.partnershipTeaser.eyebrow}</p>
            <h2 id="part-h" className="h-section mt-3 text-ink lg:text-[3rem]">
              {home.partnershipTeaser.heading}
            </h2>
            <p className="text-lead mt-4 text-muted-ink">{home.partnershipTeaser.body}</p>
            <Link
              to="/partnerships/"
              className={btn({ variant: "outlineLight", className: "mt-6 max-sm:w-full" })}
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
