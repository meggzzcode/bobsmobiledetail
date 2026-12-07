/**
 * Safe defaults ("shapes") for every src/content/*.json file.
 *
 * Pages CMS omits empty values when it saves a file (an empty text box, an empty list, an empty
 * optional date all disappear from the JSON). A shape says what each key means when it is absent:
 * "" for text, 0 for numbers, false for switches, [] for lists. `fill` lays the stored content over
 * its shape, so site code can always rely on the full structure and never crashes on a missing key.
 *
 * Defaults are deliberately the SAFE value: a missing "visible" is hidden, never published; a missing
 * price is "request a quote"; a missing expiry never expires.
 *
 * Keep in step with the files: src/test/cms-serialization.test.ts fails if a content key is missing
 * here. Plain .mjs so scripts/check-cms-config.mjs (Node) and the site (Vite) share one definition.
 */

const LIST = Symbol("list");
/** A list of objects shaped like `item`. */
export const list = (item) => ({ [LIST]: item });

export const SHAPES = {
  business: {
    name: "",
    logoWording: "",
    tagline: "",
    positioning: "",
    description: "",
    phone: "",
    email: "",
    instagram: "",
    facebook: "",
    bookingUrl: "",
    serviceAreaText: "",
    serviceAreas: list({ name: "", note: "" }),
    appointmentText: "",
    showHours: false,
    hours: list({ days: "", time: "" }),
    rating: { show: false, value: "", count: 0, observed: "", source: "", note: "" },
    aboutIntro: "",
    meetBob: { show: false, heading: "", body: "" },
    areaLabel: "",
    areaLabelShort: "",
    serviceAreaPhrase: "",
    seo: { homeDescription: "", shareImage: "", shareImageAlt: "" },
  },
  photos: {
    logo: "",
    logoAlt: "",
    heroImage: "",
    heroImageAlt: "",
    aboutImage: "",
    partnershipImage: "",
    meetBobImage: "",
    // Owner's permission box for the four photos above. Off until Bob ticks it.
    photosConfirmed: false,
  },
  services: {
    pricesConfirmed: false,
    priceNote: "",
    services: list({
      id: "",
      name: "",
      visible: false,
      tagline: "",
      description: "",
      bestFor: "",
      focus: "",
      image: "",
      imageAlt: "",
      inclusions: [],
      priceMode: "",
      price: "",
      // Per-vehicle prices (src/shared/pricing-content.ts). Money is TEXT dollars ("125"), parsed to integer cents.
      prices: {
        samePrice: "",
        car: { status: "", amount: "" },
        suv: { status: "", amount: "" },
        truck: { status: "", amount: "" },
        "large-suv": { status: "", amount: "" },
      },
      // Safe defaults: no upgrade link, may NOT be requested without a price, available, prices not hidden.
      upgradeTo: "",
      customQuote: false,
      unavailable: false,
      hidePrice: false,
    }),
    capabilities: [],
  },
  extras: {
    extras: list({
      id: "",
      name: "",
      description: "",
      active: false,
      amount: "",
      vehicleAmounts: { car: "", suv: "", truck: "", "large-suv": "" },
      appliesTo: [],
      includedIn: [],
    }),
  },
  travel: {
    // "" / "confirm" = travel confirmed individually (the safe default: never assumed free or charged).
    policy: "",
    flatAmount: "",
    zones: list({ name: "", zips: [], amount: "", included: false }),
    perMileAmount: "",
    includedMiles: 0,
    basis: "",
    note: "",
  },
  gallery: {
    intro: "",
    items: list({
      image: "",
      alt: "",
      caption: "",
      category: "",
      service: "",
      featured: false,
      visible: false,
      illustrative: false,
      ownerConfirmed: false,
      video: "",
    }),
  },
  comparisons: {
    items: list({
      title: "",
      before: "",
      beforeAlt: "",
      after: "",
      afterAlt: "",
      service: "",
      visible: false,
      illustrative: false,
      verified: false,
      ownerConfirmed: false,
    }),
  },
  reviews: {
    heading: "",
    sourceUrl: "",
    items: list({ quote: "", theme: "", attribution: "", visible: false }),
  },
  faq: { items: list({ q: "", a: "" }) },
  partnerships: {
    hero: { eyebrow: "", heading: "", supporting: "" },
    direct: {
      eyebrow: "",
      heading: "",
      body: "",
      call: "",
      email: "",
      noForm: "",
      formLink: "",
    },
    audiences: {
      eyebrow: "",
      heading: "",
      body: "",
      items: list({ title: "", body: "" }),
    },
    benefits: list({ title: "", body: "" }),
    serviceDay: { eyebrow: "", heading: "", body: "", points: [] },
    pilot: { eyebrow: "", heading: "", body: "", points: [] },
    process: {
      eyebrow: "",
      heading: "",
      supporting: "",
      steps: list({ title: "", body: "" }),
      closing: "",
      cta: "",
    },
    faq: { eyebrow: "", heading: "", items: list({ q: "", a: "" }) },
    inquiry: {
      eyebrow: "",
      heading: "",
      body: "",
      nextTitle: "",
      nextSteps: [],
      optionalNote: "",
    },
    propertyTypes: [],
    arrangements: [],
  },
  announcements: {
    items: list({ title: "", description: "", visible: false, expires: "" }),
  },
  media: { demoShowUploads: false, approvedUploads: [] },
  quote: {
    contactNote: "",
    timeWindows: list({ id: "", label: "", range: "" }),
    timeWindowsNote: "",
    appointmentNotice: "",
    photoFollowUp: "",
    demoHeading: "",
    demoBody: "",
    successHeading: "",
    successBody: "",
    failureMessage: "",
  },
  home: {
    hero: { eyebrow: "", lead: "", primaryCta: "", secondaryCta: "" },
    trust: { items: list({ title: "", text: "" }) },
    servicesIntro: { eyebrow: "", heading: "", body: "", cta: "" },
    workmanship: { eyebrow: "", heading: "", cta: "" },
    meet: { eyebrow: "", heading: "", cta: "" },
    finalCta: { heading: "", body: "", cta: "" },
    howItWorks: {
      eyebrow: "",
      heading: "",
      steps: list({ title: "", body: "" }),
      notice: "",
      cta: "",
    },
    partnershipTeaser: { eyebrow: "", heading: "", body: "", cta: "" },
    customerStory: {
      lead: {
        image: "",
        imageAlt: "",
        eyebrow: "",
        heading: "",
        body: "",
        note: "",
        cta: "",
        concern: "",
      },
      secondary: { image: "", imageAlt: "", heading: "", body: "", cta: "", concern: "" },
    },
  },
};

const isPlain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** Item shape of a `list()` value, or undefined. */
export const listItemShape = (shape) =>
  isPlain(shape) && shape[LIST] !== undefined ? shape[LIST] : undefined;

/** Lays `raw` (what is stored in the file, possibly with empty values omitted) over `shape`. */
export function fill(raw, shape) {
  const item = listItemShape(shape);
  if (item !== undefined)
    return Array.isArray(raw) ? raw.filter(isPlain).map((i) => fill(i, item)) : [];
  if (Array.isArray(shape))
    return Array.isArray(raw) ? raw.filter((x) => typeof x === "string") : [];
  if (isPlain(shape)) {
    const src = isPlain(raw) ? raw : {};
    const out = { ...src };
    for (const k of Object.keys(shape)) out[k] = fill(src[k], shape[k]);
    return out;
  }
  return typeof raw === typeof shape && !(typeof raw === "number" && Number.isNaN(raw))
    ? raw
    : shape;
}

/** Fills one content area ("services", "announcements", ...) from its raw JSON. */
export const fillFile = (name, raw) => fill(raw, SHAPES[name]);
