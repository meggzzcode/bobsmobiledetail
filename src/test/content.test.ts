import { describe, expect, it } from "vitest";
import {
  filterComparisons,
  filterGallery,
  filterServices,
  getService,
  priceLabel,
  pricesVisible,
  business,
  isAnnouncementActive,
  isApprovedImage,
  slugify,
  withServiceIds,
  type Service,
  type Comparison,
  type GalleryItem,
} from "@/content";
import { isoToLocalDate, validateQuote, EMPTY_QUOTE } from "@/features/quote/message";
import { quoteToInquiry, partnerToInquiry } from "@/features/manager/from-website";
import { absoluteUrl, localBusinessJsonLd, pageHead } from "@/components/site/seo";
import { SEARCH_TOWN } from "@/content/search-town";

const g = (over: Partial<GalleryItem> = {}): GalleryItem => ({
  image: "/a.webp",
  alt: "a",
  caption: "c",
  category: "interiors",
  service: "",
  featured: false,
  visible: true,
  illustrative: false,
  ...over,
});
const c = (over: Partial<Comparison> = {}): Comparison => ({
  title: "t",
  before: "/b.webp",
  beforeAlt: "before",
  after: "/a.webp",
  afterAlt: "after",
  service: "",
  visible: true,
  illustrative: false,
  ...over,
});

describe("price safety", () => {
  const s = { priceMode: "starting", price: "$75" };
  it("shows provisional prices only in demo or after the owner confirms them", () => {
    expect(priceLabel(s, pricesVisible("demo", false))).toBe("Starting at $75");
    expect(priceLabel(s, pricesVisible("production", true))).toBe("Starting at $75");
    expect(priceLabel(s, pricesVisible("production", false))).toBe("Request a personalized quote");
  });
  it("falls back to quote wording for blank or quote-mode prices", () => {
    expect(priceLabel({ priceMode: "starting", price: " " }, true)).toBe(
      "Request a personalized quote",
    );
    expect(priceLabel({ priceMode: "quote", price: "$1" }, true)).toBe(
      "Request a personalized quote",
    );
  });
  it("ships prices NOT owner-approved for production; staging shows them via its own flag", async () => {
    const mod = await import("@/content");
    expect(mod.pricesConfirmed).toBe(false);
  });
});

describe("content resilience", () => {
  it("drops hidden, blank and duplicate gallery images", () => {
    const out = filterGallery([
      g(),
      g({ visible: false, image: "/h.webp" }),
      g({ image: " " }),
      g(),
      g({ image: "/z.webp" }),
    ]);
    expect(out.map((x) => x.image)).toEqual(["/a.webp", "/z.webp"]);
  });
  it("keeps only complete, distinct, described before/after pairs", () => {
    const out = filterComparisons([
      c(),
      c({ after: "" }),
      c({ before: "" }),
      c({ before: "/same.webp", after: "/same.webp" }),
      c({ visible: false }),
      c({ afterAlt: "" }),
    ]);
    expect(out).toHaveLength(1);
  });
  it("hidden or unknown service ids resolve to nothing instead of crashing", () => {
    expect(getService("does-not-exist")).toBeUndefined();
    expect(getService(undefined)).toBeUndefined();
    expect(getService("")).toBeUndefined();
    const base = {
      name: "X",
      order: 1,
      tagline: "",
      description: "",
      bestFor: "",
      focus: "",
      image: "",
      imageAlt: "",
      inclusions: [],
      priceMode: "quote",
      price: "",
    };
    const list = filterServices([
      { ...base, id: "a", visible: false },
      { ...base, id: "b", visible: true },
    ]);
    expect(list.map((x) => x.id)).toEqual(["b"]);
  });
});

describe("SEO", () => {
  it("has distinct titles/descriptions and canonical per page, noindex while demo", () => {
    const a = pageHead("Services", "d1", "/services");
    const b = pageHead("About", "d2", "/about");
    const t = (h: typeof a) => h.meta.find((m) => "title" in m);
    expect(t(a)).not.toEqual(t(b));
    expect(a.links[0]?.href).toBe("/services/");
    expect(a.meta.some((m) => "name" in m && m.name === "robots")).toBe(true);
  });
  it("home title is derived from business content", () => {
    const h = pageHead("Home", "d", "/");
    expect(JSON.stringify(h.meta)).toContain(`in ${SEARCH_TOWN}, GA`);
  });
  it("structured data has no address, rating or review claims", () => {
    const j = JSON.stringify(localBusinessJsonLd());
    expect(j).not.toMatch(/aggregateRating|review|streetAddress|postalCode/i);
    expect(absoluteUrl("/x")).toBe("/x"); // no SITE_URL configured in tests
  });
});

describe("service identifiers (no technical knowledge needed)", () => {
  const svc = (over: Partial<Service>): Service => ({
    id: "",
    name: "X",
    visible: true,
    order: 1,
    tagline: "",
    description: "",
    bestFor: "",
    focus: "",
    image: "",
    imageAlt: "",
    inclusions: [],
    priceMode: "quote",
    price: "",
    ...over,
  });
  it("a service added without an id is kept but PENDING: its id is never derived from its name", () => {
    const out = filterServices([
      svc({ id: "exterior-shine", name: "Exterior Shine" }),
      svc({ name: "Full Interior & Pet Hair!" }),
      svc({ name: "Full Interior & Pet Hair" }),
    ]);
    expect(out.map((s) => s.id)).toEqual(["exterior-shine", "", ""]);
  });
  it("stored ids are never changed by renaming", () => {
    const out = withServiceIds([svc({ id: "thorough-clean", name: "Deep Clean Plus" })]);
    expect(out[0]?.id).toBe("thorough-clean");
  });
  it("slugify is URL-safe", () => {
    expect(slugify("  Crème brûlée / Wax  ")).toBe("creme-brulee-wax");
    expect(slugify("!!!")).toBe("");
  });
});

describe("announcement expiry (Georgia dates)", () => {
  const a = { title: "Sale", description: "", visible: true, expires: "2026-12-05" };
  it("stays active through the whole expiry day in Georgia, even after UTC midnight", () => {
    expect(isAnnouncementActive(a, "2026-12-05")).toBe(true);
    expect(isAnnouncementActive(a, "2026-12-06")).toBe(false);
    expect(isAnnouncementActive({ ...a, expires: "" }, "2030-01-01")).toBe(true);
    expect(isAnnouncementActive({ ...a, visible: false }, "2026-12-01")).toBe(false);
    expect(isAnnouncementActive({ ...a, title: " " }, "2026-12-01")).toBe(false);
  });
});

describe("strict appointment dates", () => {
  it.each([
    "2026-02-29",
    "2026-02-30",
    "2026-04-31",
    "2026-13-01",
    "2026-00-10",
    "2026-1-5",
    "abc",
    "2026-12-32",
    "",
  ])("rejects impossible or malformed %s", (d) => expect(isoToLocalDate(d)).toBeUndefined());
  it("accepts leap day and month boundaries", () => {
    expect(isoToLocalDate("2028-02-29")?.getDate()).toBe(29);
    expect(isoToLocalDate("2026-12-31")?.getMonth()).toBe(11);
    expect(isoToLocalDate("2100-02-29")).toBeUndefined(); // 2100 is not a leap year
  });
  const base = {
    ...EMPTY_QUOTE,
    vehicle: "suv",
    concern: "both",
    location: "x",
    firstName: "A",
    phone: "7705550100",
    email: "a@b.co",
  };
  it("validates against Georgia 'today', not the visitor's or UTC date", () => {
    const utcAlreadyTomorrow = "2026-12-01"; // 11pm Dec 1 in Georgia
    expect(validateQuote({ ...base, date: "2026-12-01" }, utcAlreadyTomorrow).date).toBeUndefined();
    expect(validateQuote({ ...base, date: "2026-11-30" }, utcAlreadyTomorrow).date).toBeTruthy();
    expect(validateQuote({ ...base, date: "2026-02-31" }, "2026-01-01").date).toBeTruthy();
    expect(validateQuote({ ...base, date: "2099-01-01" }, "2026-01-01").date).toBeTruthy();
    expect(validateQuote({ ...base, date: "" }, "2026-01-01").date).toBeUndefined();
  });
});

describe("demo privacy bridge", () => {
  const windows = [{ id: "morning", label: "Morning", range: "8 AM to 12 PM" }];
  const secret = "Jane Roe 123 Main St jane@real.com 770-555-9999";
  it("never copies visitor-typed text into the sample inbox", () => {
    const inq = quoteToInquiry(
      {
        ...EMPTY_QUOTE,
        firstName: "Jane",
        location: secret,
        makeModel: secret,
        condition: secret,
        notes: secret,
        service: secret,
        vehicle: "suv",
        concern: "pet-hair",
      },
      windows,
    );
    expect(JSON.stringify(inq)).not.toMatch(/Jane|Roe|Main St|real\.com|9999/);
    const p = partnerToInquiry({
      name: "Jane",
      phone: "x",
      email: "jane@real.com",
      org: secret,
      location: secret,
      type: secret,
      arrangement: secret,
      timeframe: secret,
      interest: secret,
      notes: secret,
    });
    expect(JSON.stringify(p)).not.toMatch(/Jane|Roe|Main St|real\.com|9999/);
  });
});

describe("photo approval gate", () => {
  const held = ["/uploads/work/a.webp"];
  it("held legacy uploads are hidden in production, shown in the demo, released only by the approved list", () => {
    expect(isApprovedImage("/uploads/work/a.webp", true, [], true, held)).toBe(true);
    expect(isApprovedImage("/uploads/work/a.webp", true, [], false, held)).toBe(false);
    // the demo switch can never publish anything in production
    expect(isApprovedImage("/uploads/work/a.webp", false, [], true, held)).toBe(false);
    expect(isApprovedImage("/uploads/work/a.webp", false, [], false, held)).toBe(false);
    expect(
      isApprovedImage("/uploads/work/a.webp", false, ["/uploads/work/a.webp"], false, held),
    ).toBe(true);
    expect(isApprovedImage("/demo-assets/x.webp", false, [], false, held)).toBe(true); // illustrative, still labelled
    expect(isApprovedImage("", true, [])).toBe(false);
  });
});

import { normalizePhone } from "../../scripts/phone.mjs";
import businessJson from "@/content/business.json";
import photosJson from "@/content/photos.json";

describe("owner-editable contact and file separation", () => {
  it("normalizes one phone field into display text and a dial number", () => {
    for (const raw of [
      "770-546-4494",
      "(770) 546-4494",
      "+1 770 546 4494",
      "1.770.546.4494",
      "7705464494",
    ])
      expect(normalizePhone(raw)).toEqual({ display: "(770) 546-4494", e164: "+17705464494" });
    for (const bad of [
      "",
      "546-4494",
      "call me",
      "070-546-4494",
      "770-146-4494",
      "+44 20 7946 0958",
    ])
      expect(normalizePhone(bad)).toBeNull();
    expect(business.phoneDisplay).toBe("(770) 546-4494");
    expect(business.phoneE164).toBe("+17705464494");
  });
  it("photo settings and business details never share a key (so one editor cannot overwrite the other)", () => {
    const overlap = Object.keys(photosJson).filter((k) => k in businessJson);
    expect(overlap).toEqual([]);
    expect("logo" in businessJson).toBe(false);
    expect("phone" in photosJson).toBe(false);
  });
});

describe("service identifiers stay permanent", () => {
  const base = {
    order: 1,
    tagline: "",
    description: "",
    bestFor: "",
    focus: "",
    image: "",
    imageAlt: "",
    inclusions: [],
    priceMode: "quote",
    price: "",
    visible: true,
  };
  it("keeps stored ids when a service is renamed, never regenerates them", () => {
    const [a] = withServiceIds([{ ...base, id: "exterior-shine", name: "Exterior Shine" }]);
    const [renamed] = withServiceIds([{ ...base, id: "exterior-shine", name: "Premium Exterior" }]);
    expect(a?.id).toBe(renamed?.id);
  });
  it("same-named services keep their own ids; a duplicated id is pending for the later copy", () => {
    const out = withServiceIds([
      { ...base, id: "wash-a", name: "Wash" },
      { ...base, id: "wash-b", name: "Wash" },
      { ...base, id: "wash-a", name: "Wash again" },
      { ...base, id: "", name: "Wash" },
    ]);
    expect(out.map((s) => s.id)).toEqual(["wash-a", "wash-b", "", ""]);
  });
  it("display order is the list position; a new service is appended last; numeric order is ignored", () => {
    const out = filterServices([
      { ...base, id: "b-id", name: "B", order: 9 },
      { ...base, id: "a-id", name: "A", order: 1 },
      { ...base, id: "new-id", name: "New" } as never,
    ]);
    expect(out.map((s) => s.id)).toEqual(["b-id", "a-id", "new-id"]);
  });
  it("rename, reorder and hide never change an id", () => {
    const list = [
      { ...base, id: "x-1", name: "One" },
      { ...base, id: "x-2", name: "Two" },
    ];
    const moved = filterServices([
      { ...list[1]!, name: "Renamed Two" },
      { ...list[0]!, visible: false },
    ]);
    expect(moved.map((s) => s.id)).toEqual(["x-2"]);
    expect(getService("x-1", withServiceIds(list))?.name).toBe("One");
  });
  it("hidden services drop out but keep their id; old links to them resolve to nothing, not an error", () => {
    const list = [
      { ...base, id: "a", name: "A", visible: false },
      { ...base, id: "b", name: "B" },
    ];
    expect(filterServices(list).map((s) => s.id)).toEqual(["b"]);
    expect(getService("a")).toBeUndefined();
  });
});
