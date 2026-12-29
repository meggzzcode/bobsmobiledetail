import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, MapPin, MessageSquare, Phone } from "lucide-react";
import { business } from "@/content";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { ContactAction } from "@/components/site/contact";
import { Photo } from "@/components/site/Photo";
import { SectionHead } from "@/components/site/Section";
import { FinalCTA, RatingBadge } from "@/components/site/blocks";
import { Reveal } from "@/components/site/motion";
import { pageHead } from "@/components/site/seo";
import { PRIVATE_PREVIEW } from "@/config/demo";
import { SEARCH_TOWN } from "@/content/search-town";

export const Route = createFileRoute("/about")({
  head: () =>
    pageHead(
      `About Bob, Mobile Detailer in ${SEARCH_TOWN}`,
      `Appointment-based mobile car care across ${business.serviceAreaPhrase} and surrounding areas in Georgia.`,
      "/about",
    ),
  component: AboutPage,
});

/** Draft wording so Bob can see the idea and rewrite it in his own words (Business > About page story in the CMS).
 *  Shown only in a private preview, never on the live site, and never when his own text is filled in.
 *  It states no facts about Bob's history; every line is something he can confirm or change. */
const SAMPLE_STORY = {
  heading: "Why I do this.",
  passion:
    "I love cleaning cars. I like the moment a vehicle goes from tired and messy to something its owner is glad to climb into again.",
  whatWeDo:
    "Bob's Mobile Detail Service brings that care to you. I come to your driveway, workplace or apartment community, so you don't have to give up an afternoon at a shop.",
  mission:
    "My aim is simple: careful work, plain talk about what I can do and what it will cost, and a vehicle you're proud of.",
};

/** Practical points, from the owner's existing configured wording (no new policies). */
const GOOD_TO_KNOW = [
  "Mobile-only service: there is no shop to visit. Bob brings the detail to you.",
  "Arranged by appointment. Pricing and availability are discussed directly with Bob.",
  "Your location needs to be suitable for detailing. Water and power requirements are confirmed beforehand.",
  "Property permission may be needed for apartments or workplaces.",
];

function AboutPage() {
  const ownerPhoto = business.meetBob.image;
  const meet = business.meetBob;
  const own = business.story;
  const ownShown = own.show && (own.passion.trim() || own.whatWeDo.trim() || own.mission.trim());
  const story = ownShown ? own : PRIVATE_PREVIEW ? SAMPLE_STORY : null;
  return (
    <>
      <section className="on-dark under-header ink-glow text-white">
        <div className="wrap grid gap-8 pt-8 pb-10 sm:pt-14 sm:pb-14 lg:grid-cols-[7fr_5fr] lg:items-end lg:gap-16 lg:pt-20 lg:pb-20">
          <div className="min-w-0">
            <p className="eyebrow text-teal">About Bob</p>
            <h1 className="h-display mt-3">Mobile detailing that comes to you.</h1>
            <p className="text-lead mt-4 max-w-xl text-mist sm:mt-6">{business.description}</p>
            {meet.show && meet.body && <p className="mt-3 max-w-xl">{meet.body}</p>}
            <div className="mt-4">
              <RatingBadge />
            </div>
            <div className="mt-5 flex flex-col gap-3 sm:mt-7 sm:flex-row sm:items-center sm:gap-6">
              <Link
                to="/request-quote/"
                className={btn({ variant: "teal", size: "lg", className: "sm:w-auto" })}
              >
                Book your detail <Arrow />
              </Link>
              <p className="flex flex-wrap items-center gap-x-1 text-base text-mist">
                Prefer to call or text Bob?
                <ContactAction
                  kind="call"
                  className="inline-flex min-h-11 items-center gap-1 px-1.5 font-semibold text-white underline decoration-teal/60 underline-offset-4"
                >
                  <Phone className="size-4 text-teal" aria-hidden="true" /> Call
                </ContactAction>
                <ContactAction
                  kind="text"
                  className="inline-flex min-h-11 items-center gap-1 px-1.5 font-semibold text-white underline decoration-teal/60 underline-offset-4"
                >
                  <MessageSquare className="size-4 text-teal" aria-hidden="true" /> Text
                </ContactAction>
              </p>
            </div>
          </div>
          {ownerPhoto && (
            <Photo
              src={ownerPhoto}
              alt="Bob, owner of Bob's Mobile Detail Service"
              ratio=""
              priority
              sizes="(min-width: 1024px) 40vw, 100vw"
              className="aspect-[4/5] w-full max-w-sm rounded-3xl"
            />
          )}
        </div>
      </section>

      {story && (
        <section className="bg-warm section-y" aria-labelledby="story-h" data-testid="about-story">
          <div className="wrap grid gap-6 lg:grid-cols-[5fr_7fr] lg:gap-16">
            <Reveal>
              <SectionHead
                id="story-h"
                eyebrow="Our story"
                title={(ownShown && own.heading) || SAMPLE_STORY.heading}
              />
              {!ownShown && (
                <p className="mt-3 text-sm font-semibold text-muted-ink">
                  Draft wording for Bob to rewrite. Not shown on the live site.
                </p>
              )}
            </Reveal>
            <Reveal delay={80}>
              <div className="max-w-xl space-y-5 text-lg text-ink">
                {story.passion && <p>{story.passion}</p>}
                {story.whatWeDo && <p>{story.whatWeDo}</p>}
                {story.mission && (
                  <p className="border-l-4 border-teal-deep pl-4 font-semibold">{story.mission}</p>
                )}
              </div>
            </Reveal>
          </div>
        </section>
      )}

      <section className="bg-stone section-y" aria-labelledby="areas-h">
        <div className="wrap grid gap-6 lg:grid-cols-[5fr_7fr] lg:gap-16">
          <Reveal>
            <SectionHead id="areas-h" eyebrow="Where Bob works" title="Service areas.">
              <p>{business.serviceAreaText}</p>
            </SectionHead>
          </Reveal>
          <Reveal delay={80}>
            <ul className="border-t border-line-light">
              {business.serviceAreas.map((a) => (
                <li key={a.name} className="flex gap-3 border-b border-line-light py-4">
                  <MapPin className="mt-1.5 size-5 shrink-0 text-teal-deep" aria-hidden="true" />
                  <div>
                    <p className="font-display text-2xl font-bold text-ink sm:text-3xl">{a.name}</p>
                    {a.note && <p className="text-muted-ink">{a.note}</p>}
                  </div>
                </li>
              ))}
              <li className="border-b border-line-light py-4 text-muted-ink">
                …and surrounding areas in Georgia.
              </li>
            </ul>
            <Link
              to="/areas/"
              className="mt-2 inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
            >
              See service areas
            </Link>
            <p className="mt-4 max-w-lg text-base text-ink">
              Not sure whether Bob comes to you? Ask first: call or text Bob, or put your city or
              ZIP code in your booking request.
            </p>
          </Reveal>
        </div>
      </section>

      <section className="bg-paper section-y" aria-labelledby="practical-h">
        <div className="wrap grid gap-6 lg:grid-cols-[5fr_7fr] lg:gap-16">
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
              <p className="mt-4 font-semibold text-ink">{business.appointmentText}</p>
            )}
          </div>
          <ul className="border-t border-line-light">
            {GOOD_TO_KNOW.map((t) => (
              <li key={t} className="flex gap-3 border-b border-line-light py-3.5 text-ink">
                <Check className="mt-1 size-5 shrink-0 text-teal-deep" aria-hidden="true" />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <FinalCTA title="Let's talk about your vehicle." />
    </>
  );
}
