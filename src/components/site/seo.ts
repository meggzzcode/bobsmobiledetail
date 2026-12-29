import { PRIVATE_PREVIEW } from "@/config/demo";
import { SITE_URL } from "@/config/runtime";
import { business } from "@/content";
import { SEARCH_TOWN } from "@/content/search-town";
import { DRAFT_AREAS } from "@/content/service-areas";

/** Absolute URL when the production site address is configured (VITE_SITE_URL), else the path. */
export function absoluteUrl(path: string): string {
  return SITE_URL ? `${SITE_URL.replace(/\/$/, "")}${path}` : path;
}

export function homeTitle(): string {
  return `Mobile Car Detailing in ${SEARCH_TOWN}, GA | ${business.logoWording}`;
}

export function pageHead(title: string, description: string, path: string) {
  const full = path === "/" ? homeTitle() : `${title} | ${business.logoWording}`;
  const url = absoluteUrl(path === "/" ? "/" : `${path}/`); // trailingSlash: "preserve" prerenders /path/
  const image = SITE_URL ? absoluteUrl(business.seo.shareImage) : undefined;
  return {
    meta: [
      { title: full },
      { name: "description", content: description },
      { property: "og:title", content: full },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:url", content: url },
      { name: "twitter:card", content: "summary_large_image" },
      ...(image
        ? [
            { property: "og:image", content: image },
            { property: "og:image:alt", content: business.seo.shareImageAlt },
            { name: "twitter:image", content: image },
          ]
        : []),
      ...(PRIVATE_PREVIEW ? [{ name: "robots", content: "noindex, nofollow" }] : []),
    ],
    links: [{ rel: "canonical", href: url }],
  };
}

/** Counties, plus on preview builds the draft towns of the main area (src/content/service-areas.ts). */
function areaServed() {
  const county = (name: string) => ({ "@type": "AdministrativeArea", name: `${name}, Georgia` });
  if (!DRAFT_AREAS) return business.serviceAreas.map((a) => county(a.name));
  const towns = DRAFT_AREAS.counties
    .filter((c) => c.ring === 1)
    .flatMap((c) => c.places.filter((p) => !p.fee));
  return [
    ...DRAFT_AREAS.counties.map((c) => county(`${c.county} County`)),
    ...[...new Map(towns.map((p) => [p.name, p])).values()].map((p) => ({
      "@type": p.cdp ? "Place" : "City",
      name: `${p.name}, Georgia`,
    })),
  ];
}

/** Structured business data. No address (home-based), no ratings/reviews, no unsupported claims. */
export function localBusinessJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: business.name,
    description: business.description,
    url: absoluteUrl("/"),
    telephone: business.phoneE164,
    email: business.email,
    areaServed: areaServed(),
    sameAs: [business.instagram, business.facebook].filter(Boolean),
  };
}
