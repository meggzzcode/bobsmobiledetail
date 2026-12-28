import { createFileRoute, Link } from "@tanstack/react-router";
import {
  business,
  comparisons,
  featuredPhotos,
  gallery,
  galleryIntro,
  home,
  isApprovedImage,
  services,
} from "@/content";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { BeforeAfter, canShowComparison } from "@/components/site/BeforeAfter";
import { ScrubStory, type Beat } from "@/components/site/ScrubStory";
import { ContactAction } from "@/components/site/contact";
import { QUOTE_TEXT } from "@/features/quote/message";
import { QuickPrice } from "@/components/site/quick-price";
import { HeroSettle, Reveal } from "@/components/site/motion";
import { Photo, imageSrcSet } from "@/components/site/Photo";
import { SectionHead } from "@/components/site/Section";
import { FinalCTA, Reviews, ServicePanel } from "@/components/site/blocks";
import { localBusinessJsonLd, pageHead } from "@/components/site/seo";
import { PRIVATE_PREVIEW } from "@/config/demo";

/** Prototype beats (private preview only: every image must be approved and these are labelled samples). Move to
 *  content JSON + Pages CMS once the owner has his own large photographs (his uploads are under 400 px wide). */
const SCRUB_BEATS: Beat[] = [
  {
    image: "/demo-assets/foam-truck.webp",
    alt: "A pickup truck covered in white foam while a detailer sprays it down in a driveway",
    caption: "A thick foam wash, by hand",
  },
  {
    image: "/demo-assets/interior-refresh.webp",
    alt: "A gloved hand wiping the dashboard and centre console of a car with a blue microfiber cloth",
    caption: "Inside, wiped down by hand",
  },
  {
    image: "/demo-assets/truck-driveway.webp",
    alt: "A clean, glossy dark blue pickup truck on a wet driveway at sunset",
    caption: "Finished, right in your driveway",
  },
];

/** Sample wording so Bob can see the idea; he replaces it with his own words (Business > Meet Bob in the CMS).
 *  Shown only in a private preview, always labelled, and never when his own text is filled in. */
const SAMPLE_MEET = {
  heading: "Hi, I'm Bob.",
  body: "I love cleaning cars, and I bring that care to you: your driveway, your workplace or your apartment community. Tell me what bugs you about the vehicle, whether that's dog hair, spills or a dull finish, and I'll tell you plainly what I can do and what it will cost.",
};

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
  const featured = featuredPhotos(gallery);
  const [lead] = featured;
  const [h1a, h1b] = splitTagline(business.tagline);
  const meet = business.meetBob;
  const meetShown = meet.show && meet.body.trim();
  const meetSample = PRIVATE_PREVIEW && !meetShown;
  const meetImage = meetShown && meet.image && isApprovedImage(meet.image) ? meet.image : "";
  const trust = home.trust.items;
  const showScrub = PRIVATE_PREVIEW && SCRUB_BEATS.every((b) => isApprovedImage(b.image));
  // One big visual moment per page: the scroll story when it is shown, otherwise the verified before/after.
  const pair = showScrub ? undefined : comparisons.find(canShowComparison);
  const r = business.rating;
  return (
    <>
      {/* A. Hero: editorial split on the neutral canvas. Phones: headline and action first, photograph directly beneath. */}
      <section className="bg-paper">
        <div className="grid [--gutter:clamp(1rem,5vw,4rem)] max-lg:px-(--gutter) lg:grid-cols-[45fr_55fr]">
          <div className="min-w-0 pt-5 pb-6 sm:pt-10 sm:pb-8 lg:flex lg:flex-col lg:justify-center lg:py-14 lg:pr-8 xl:pr-12 lg:pl-[max(var(--gutter),calc((100vw-1240px)/2+var(--gutter)))]">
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
            <p className="text-lead mt-4 max-w-md text-muted-ink">{home.hero.lead}</p>
            <p className="mt-2 text-base text-ink">Serving {business.serviceAreaPhrase}, GA.</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-3 lg:mt-7">
              <Link
                to="/request-quote"
                data-hero-cta
                className={btn({ variant: "primary", size: "lg", className: "w-full sm:w-auto" })}
              >
                {home.hero.primaryCta} <Arrow />
              </Link>
              <Link
                to="/services"
                className={btn({
                  variant: "outlineLight",
                  size: "lg",
                  className: "hidden lg:inline-flex",
                })}
              >
                {home.hero.secondaryCta}
              </Link>
            </div>
            <QuickPrice />
            {r.show && r.value && (
              <p className="mt-3 text-sm text-ink lg:hidden">
                <strong className="font-semibold">
                  {r.value} / 5 on {r.source}, {r.count} reviews.
                </strong>{" "}
                <span className="text-muted-ink">{r.note}</span>
              </p>
            )}
            <p className="mt-2 flex flex-wrap items-center gap-x-1 text-base text-muted-ink">
              Prefer to call or text Bob?
              <ContactAction
                kind="call"
                className="inline-flex min-h-11 items-center px-1.5 font-semibold text-ink underline decoration-teal-deep/50 underline-offset-4 hover:decoration-teal-deep"
              >
                Call
              </ContactAction>
              <span aria-hidden="true">·</span>
              <ContactAction
                kind="text"
                body={QUOTE_TEXT}
                ariaLabel="Text Bob a photo of your vehicle"
                className="inline-flex min-h-11 items-center px-1.5 font-semibold text-ink underline decoration-teal-deep/50 underline-offset-4 hover:decoration-teal-deep"
              >
                Text a photo
              </ContactAction>
            </p>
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
              <span className="mt-0.5 block text-muted-ink">{r.count} reviews</span>
            </p>
          )}
        </div>
      </section>

      {/* C2. From foam to finish: a short scroll-driven story, private preview only (see SCRUB_BEATS). */}
      {showScrub && (
        <section className="on-dark bg-ink section-y text-white" aria-labelledby="scrub-h">
          <div className="wrap-wide">
            <Reveal className="mb-8 flex flex-col items-start gap-3 sm:mb-10">
              <SectionHead
                id="scrub-h"
                eyebrow="How a visit goes"
                title="From foam to finish"
                tone="dark"
                rule
              >
                <p>From the first rinse to the finished driveway.</p>
              </SectionHead>
            </Reveal>
            <ScrubStory beats={SCRUB_BEATS} sample />
          </div>
        </section>
      )}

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
            className={`mt-8 grid items-stretch gap-x-6 gap-y-6 divide-y divide-line-light sm:mt-12 md:gap-y-12 md:divide-y-0 lg:gap-x-10 ${services.length === 4 ? "md:grid-cols-2 lg:grid-cols-4" : services.length >= 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}
          >
            {services.map((s, i) => (
              <Reveal key={s.id} delay={i * 80} className="h-full max-md:pt-6 max-md:first:pt-0">
                <ServicePanel s={s} />
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* D2. See the difference: the owner's own before/after pair, only when one is verified (or a labelled
          sample in a private preview). The slider sweeps once when it scrolls into view. */}
      {pair && (
        <section className="relative overflow-hidden bg-paper section-y" aria-labelledby="diff-h">
          <div className="wrap-wide grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,36rem)] lg:gap-16">
            <Reveal className="flex flex-col items-start gap-5">
              <SectionHead
                id="diff-h"
                eyebrow="The difference"
                title="See what a visit changes"
                rule
              >
                <p>Drag the handle to compare before and after.</p>
              </SectionHead>
              <Link
                to="/our-work"
                className="group inline-flex min-h-11 items-center gap-2 font-semibold text-teal-deep underline decoration-teal-deep/40 underline-offset-4 hover:decoration-teal-deep"
              >
                See more of our work <Arrow />
              </Link>
            </Reveal>
            <Reveal>
              <BeforeAfter c={pair} sweep />
            </Reveal>
          </div>
        </section>
      )}

      {/* E. Workmanship (charcoal). Photo-forward: the heading sits above one aligned row of the owner's
          photographs, each shown at its own proportions (never cropped, never blown past its pixels). */}
      <section className="on-dark bg-ink section-y text-white" aria-labelledby="gal-h">
        <div className="wrap-wide xl:grid xl:grid-cols-[minmax(0,1fr)_53rem] xl:items-center xl:gap-16">
          <Reveal className="flex flex-col items-start gap-5">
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
              className="group inline-flex min-h-11 items-center gap-2 font-semibold text-teal underline decoration-teal/40 underline-offset-4 hover:decoration-teal"
            >
              {home.workmanship.cta} <Arrow />
            </Link>
          </Reveal>
          {lead && (
            // One even row: every photo gets the same frame (the subject stays centred), so the tops and bottoms line up.
            <div
              className={`mt-8 grid gap-x-4 gap-y-5 sm:mt-10 lg:gap-x-6 xl:mt-0 ${
                featured.length >= 3
                  ? "grid-cols-2 sm:grid-cols-3"
                  : featured.length === 2
                    ? "grid-cols-2"
                    : "grid-cols-1"
              }`}
            >
              {featured.map((g, i) => (
                <div
                  key={g.image}
                  className={`min-w-0 ${featured.length === 3 && i === 0 ? "max-sm:col-span-2" : ""}`}
                >
                  <Reveal delay={i * 90}>
                    <Photo
                      src={g.image}
                      alt={g.alt}
                      sample={g.illustrative || undefined}
                      ratio=""
                      sizes="(min-width: 1280px) 280px, (min-width: 640px) 30vw, 50vw"
                      className="photo-lift aspect-[4/3] w-full rounded-sm"
                    />
                    {g.caption && <p className="mt-2 text-sm text-mist">{g.caption}</p>}
                  </Reveal>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* F. How it works */}
      <section className="bg-stone section-y" aria-labelledby="how-h">
        <div className="wrap grid gap-8 lg:grid-cols-[4fr_8fr] lg:gap-16">
          <Reveal className="lg:self-start">
            <SectionHead
              id="how-h"
              eyebrow={home.howItWorks.eyebrow}
              title={home.howItWorks.heading}
            />
            <p className="mt-6 hidden max-w-xs text-base text-muted-ink lg:block">
              {home.howItWorks.notice}
            </p>
          </Reveal>
          <div>
            <Reveal
              as="ol"
              className="visit-line grid gap-6 border-l-2 border-teal-deep/35 pl-4 md:gap-8 md:pl-8"
            >
              {home.howItWorks.steps.map((s, i) => (
                <li
                  key={s.title}
                  className="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-4 border-t border-ink/30 pt-4 md:grid-cols-[4.5rem_minmax(0,1fr)] md:pt-6"
                >
                  <span className="font-display text-[1.6rem] leading-none font-bold text-teal-deep md:text-[2.6rem]">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div>
                    <h3 className="h-sub text-ink">{s.title}</h3>
                    <p className="mt-1.5 text-base text-muted-ink">{s.body}</p>
                  </div>
                </li>
              ))}
            </Reveal>
            <p className="mt-8 max-w-2xl text-base text-muted-ink lg:hidden">
              {home.howItWorks.notice}
            </p>
          </div>
        </div>
      </section>

      {/* G. Customer feedback */}
      <Reviews />

      {/* H. Meet Bob and service areas */}
      <section className="bg-warm section-y" aria-labelledby="area-h">
        <div className="wrap grid gap-8 lg:grid-cols-2 lg:gap-16">
          <Reveal className="rounded-sm border-l-4 border-teal-deep bg-paper p-6 sm:p-8 lg:self-start">
            {meetImage && (
              <Photo
                src={meetImage}
                alt={`${meet.heading}`}
                ratio="4 / 3"
                sizes="(min-width: 1024px) 40vw, 100vw"
                className="mb-6 rounded-sm"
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
                  <p className="font-display text-3xl leading-none font-bold tracking-wide text-ink uppercase sm:text-4xl">
                    {a.name}
                  </p>
                  {a.note && <p className="mt-1 text-sm text-muted-ink">{a.note}</p>}
                </li>
              ))}
              <li className="py-3 text-sm text-muted-ink sm:py-4">
                …and surrounding areas in Georgia.
              </li>
            </ul>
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
