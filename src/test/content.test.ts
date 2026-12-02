import { describe, expect, it } from "vitest";
import {
  filterComparisons,
  filterGallery,
  filterServices,
  getService,
  priceLabel,
  pricesVisible,
  business,
  type Comparison,
  type GalleryItem,
} from "@/content";
import { absoluteUrl, localBusinessJsonLd, pageHead } from "@/components/site/seo";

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
    expect(priceLabel(s, pricesVisible(true, false))).toBe("Starting at $75");
    expect(priceLabel(s, pricesVisible(false, true))).toBe("Starting at $75");
    expect(priceLabel(s, pricesVisible(false, false))).toBe("Request a personalized quote");
  });
  it("falls back to quote wording for blank or quote-mode prices", () => {
    expect(priceLabel({ priceMode: "starting", price: " " }, true)).toBe(
      "Request a personalized quote",
    );
    expect(priceLabel({ priceMode: "quote", price: "$1" }, true)).toBe(
      "Request a personalized quote",
    );
  });
  it("ships with prices unconfirmed (production would hide them)", async () => {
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
      { ...base, id: "", visible: true },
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
    expect(JSON.stringify(h.meta)).toContain(business.areaLabel);
  });
  it("structured data has no address, rating or review claims", () => {
    const j = JSON.stringify(localBusinessJsonLd());
    expect(j).not.toMatch(/aggregateRating|review|streetAddress|postalCode/i);
    expect(absoluteUrl("/x")).toBe("/x"); // no SITE_URL configured in tests
  });
});
