import { createFileRoute } from "@tanstack/react-router";
import { MapPin, MessageSquare, Phone } from "lucide-react";
import { business } from "@/content";
import { SEARCH_TOWN } from "@/content/search-town";
import { DRAFT_AREAS, type AreaCounty } from "@/content/service-areas";
import { REVIEW_PHOTOS } from "@/content/review-photos";
import { FinalCTA } from "@/components/site/blocks";
import { ContactAction } from "@/components/site/contact";
import { Photo } from "@/components/site/Photo";
import { PageHero, SectionHead } from "@/components/site/Section";
import { TravelNote } from "@/components/site/travel-note";
import { localBusinessJsonLd, pageHead } from "@/components/site/seo";

const town = SEARCH_TOWN;
const nearTowns = DRAFT_AREAS ? `${town} & ${DRAFT_AREAS.nearTown}` : town;

export const Route = createFileRoute("/areas")({
  head: () => ({
    ...pageHead(
      `Service Areas: ${nearTowns}, GA`,
      `Where Bob's mobile car detailing comes to you: ${nearTowns} and ${business.serviceAreaPhrase}, Georgia.`,
      "/areas",
    ),
    scripts: [{ type: "application/ld+json", children: JSON.stringify(localBusinessJsonLd()) }],
  }),
  component: AreasPage,
});

function Towns({ places }: { places: AreaCounty["places"] }) {
  return places.map((p, i) => (
    <span key={p.name}>
      {i > 0 && ", "}
      <span className="whitespace-nowrap">{p.name}</span>
    </span>
  ));
}

function Counties({ list }: { list: AreaCounty[] }) {
  return (
    <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {list.map((c) => (
        <li key={c.county} className="rounded-2xl bg-white p-5 shadow-soft">
          <h3 className="font-display text-2xl font-bold text-ink">{c.county} County</h3>
          {c.places.some((p) => !p.fee) && (
            <p className="mt-2 text-base text-slate">
              <Towns places={c.places.filter((p) => !p.fee)} />
            </p>
          )}
          {c.places.some((p) => p.fee) && (
            <p className="mt-2 text-base text-slate">
              Travel fee may apply: <Towns places={c.places.filter((p) => p.fee)} />
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

function AreasPage() {
  const inner = DRAFT_AREAS?.counties.filter((c) => c.ring === 1) ?? [];
  const outer = DRAFT_AREAS?.counties.filter((c) => c.ring === 2) ?? [];
  const image = REVIEW_PHOTOS?.areasImage;
  return (
    <>
      <PageHero eyebrow="Service areas" title={`Mobile detailing near ${town}, GA.`}>
        <p className="text-lead max-w-md">
          {DRAFT_AREAS
            ? `Bob comes to you around ${town}, from Paulding and Cobb out to nearby counties.`
            : business.serviceAreaText}
        </p>
        {DRAFT_AREAS && (
          <p className="mt-2 text-sm" data-testid="areas-draft">
            Draft town list.
          </p>
        )}
      </PageHero>

      <section className="bg-paper section-y" aria-labelledby="inner-h">
        <div className="wrap">
          <SectionHead id="inner-h" title={DRAFT_AREAS ? "Main service area" : "Where Bob works"} />
          {DRAFT_AREAS ? (
            <Counties list={inner} />
          ) : (
            <ul className="mt-6 border-t border-line-light">
              {business.serviceAreas.map((a) => (
                <li key={a.name} className="flex gap-3 border-b border-line-light py-4">
                  <MapPin className="mt-1.5 size-5 shrink-0 text-teal-deep" aria-hidden="true" />
                  <div>
                    <p className="font-display text-2xl font-bold text-ink">{a.name}</p>
                    {a.note && <p className="text-muted-ink">{a.note}</p>}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <TravelNote className="mt-3" />
        </div>
      </section>

      {outer.length > 0 && (
        <section className="bg-stone section-y" aria-labelledby="outer-h">
          <div className="wrap">
            <SectionHead id="outer-h" title="Farther out" />
            <Counties list={outer} />
          </div>
        </section>
      )}

      <section className="bg-warm section-y" aria-labelledby="ask-h">
        <div className="wrap grid items-center gap-8 lg:grid-cols-2 lg:gap-16">
          <div>
            <SectionHead id="ask-h" title="Don't see your town?">
              <p>Call or text Bob, or put your city or ZIP code in your booking request.</p>
            </SectionHead>
            <div className="mt-4 flex flex-wrap gap-x-6">
              <ContactAction
                kind="call"
                className="inline-flex min-h-11 items-center gap-2 font-semibold text-teal-deep underline underline-offset-4"
              >
                <Phone className="size-4" aria-hidden="true" /> Call
              </ContactAction>
              <ContactAction
                kind="text"
                className="inline-flex min-h-11 items-center gap-2 font-semibold text-teal-deep underline underline-offset-4"
              >
                <MessageSquare className="size-4" aria-hidden="true" /> Text
              </ContactAction>
            </div>
          </div>
          {image && (
            <Photo
              src={image.image}
              alt={image.alt}
              ratio="3 / 2"
              className="rounded-3xl"
              tagClassName="top-2 left-2"
            />
          )}
        </div>
      </section>

      <FinalCTA title="Book a detail where you are." />
    </>
  );
}
