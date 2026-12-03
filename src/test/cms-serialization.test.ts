/**
 * Simulates what Pages CMS really does when the owner saves: empty values (empty strings, empty
 * lists, empty objects, null) are OMITTED from the JSON file. Every configured area is run through
 * that serialization and then through the config validator and the site content loaders.
 */
import { readFileSync, readdirSync } from "node:fs";
import yaml from "js-yaml";
import { afterEach, describe, expect, it, vi } from "vitest";
import { validateCmsConfig } from "../../scripts/check-cms-config.mjs";
import { SHAPES, fill, fillFile, listItemShape } from "../../scripts/content-shapes.mjs";
import { slugify, withServiceIds, getService, filterServices, type Service } from "@/content";

type Field = {
  name: string;
  type: string;
  list?: boolean;
  required?: boolean;
  fields?: Field[];
  pattern?: { regex: string };
  options?: { values?: { value: string }[] };
};
type Entry = { name: string; type: string; path: string; fields: Field[] };

const ymlText = readFileSync(".pages.yml", "utf8");
const cfg = yaml.load(ymlText) as { content: Entry[] };
const entries = cfg.content.filter((e) => e.type === "file");
const readJson = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const areaOf = (path: string) => path.replace(/^.*\//, "").replace(/\.json$/, "");

/** Pages CMS drops empty values when it writes the file. `strict` also drops false and 0. */
function cmsSerialize(v: unknown, strict = false): unknown {
  if (Array.isArray(v)) {
    const a = v.map((x) => cmsSerialize(x, strict)).filter((x) => x !== undefined);
    return a.length ? a : undefined;
  }
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      const s = cmsSerialize(x, strict);
      if (s !== undefined) o[k] = s;
    }
    return Object.keys(o).length ? o : undefined;
  }
  if (v === null || v === undefined || v === "") return undefined;
  if (strict && (v === false || v === 0)) return undefined;
  return v;
}
const saved = (v: unknown, strict = false) => cmsSerialize(v, strict) ?? {};

/** The owner clears every optional field (the config says which are optional). */
function blankOptional(fields: Field[], data: Record<string, unknown>) {
  for (const f of fields) {
    if (!(f.name in data)) continue;
    if (f.type === "object") {
      const v = data[f.name];
      if (f.list && Array.isArray(v)) v.forEach((i) => blankOptional(f.fields!, i));
      else if (v && typeof v === "object") blankOptional(f.fields!, v as Record<string, unknown>);
      continue;
    }
    if (f.required) continue;
    data[f.name] = f.list ? [] : f.type === "boolean" ? false : f.type === "number" ? 0 : "";
  }
}
const blanked = (e: Entry) => {
  const d = structuredClone(readJson(e.path));
  blankOptional(e.fields, d);
  return d;
};

describe("every content file has a Pages CMS entry", () => {
  const files = readdirSync("src/content")
    .filter((f) => f.endsWith(".json"))
    .map((f) => `src/content/${f}`);
  it("lists all areas (business, photos, services, offers, media, partnerships ...)", () => {
    expect(files.length).toBeGreaterThanOrEqual(12);
    expect(entries.map((e) => e.path).sort()).toEqual([...files].sort());
    for (const f of files) expect(SHAPES).toHaveProperty(areaOf(f));
  });
  it("every entry has a label and fields", () => {
    for (const e of entries) {
      expect(e).toHaveProperty("label");
      expect(e.fields.length).toBeGreaterThan(0);
    }
  });
});

describe("content defaults (scripts/content-shapes.mjs)", () => {
  for (const e of entries) {
    it(`${e.path}: the committed file is complete against its shape (no key missing from the defaults)`, () => {
      const data = readJson(e.path);
      expect(fillFile(areaOf(e.path) as "faq", data)).toEqual(data);
    });
  }
  it("filling an empty file yields the whole structure with safe values", () => {
    for (const e of entries) {
      const f = fillFile(areaOf(e.path) as "faq", {}) as Record<string, unknown>;
      expect(Object.keys(f).sort()).toEqual(Object.keys(SHAPES[areaOf(e.path) as "faq"]).sort());
    }
  });
  it("a missing switch is off and a missing list is empty, never published or crashing", () => {
    const f = fillFile("services", { services: [{ name: "X" }] });
    expect(f.services[0]).toMatchObject({
      visible: false,
      inclusions: [],
      price: "",
      priceMode: "",
    });
    expect(fill({ items: [null, 3, { title: "t" }] }, SHAPES.announcements).items).toEqual([
      { title: "t", description: "", visible: false, expires: "" },
    ]);
    expect(listItemShape(SHAPES.announcements.items)).toBeDefined();
  });
});

describe("every configured field exists and serializes", () => {
  const typeOk = (f: Field, v: unknown) => {
    if (f.list) return Array.isArray(v);
    switch (f.type) {
      case "object":
        return typeof v === "object" && v !== null && !Array.isArray(v);
      case "boolean":
        return typeof v === "boolean";
      case "number":
        return typeof v === "number";
      default:
        return typeof v === "string";
    }
  };
  const walk = (fields: Field[], data: Record<string, unknown>, shape: unknown, where: string) => {
    for (const f of fields) {
      const sh = (shape as Record<string, unknown>)[f.name];
      expect(sh, `${where}.${f.name} has no default in content-shapes`).toBeDefined();
      const v = data[f.name];
      if (v !== undefined) expect(typeOk(f, v), `${where}.${f.name} type`).toBe(true);
      if (f.pattern && typeof v === "string" && v)
        expect(new RegExp(f.pattern.regex).test(v), `${where}.${f.name} matches pattern`).toBe(
          true,
        );
      if (f.type === "select" && typeof v === "string" && v)
        expect(
          f.options?.values?.map((o) => o.value),
          `${where}.${f.name} option`,
        ).toContain(v);
      if (f.type === "object" && v) {
        const items = f.list ? (v as Record<string, unknown>[]) : [v as Record<string, unknown>];
        const itemShape = f.list ? listItemShape(sh) : sh;
        items.forEach((i) => walk(f.fields!, i, itemShape, `${where}.${f.name}`));
      }
    }
  };
  for (const e of entries)
    it(`${e.name}: fields exist, match their type, pattern and options`, () => {
      walk(e.fields, readJson(e.path), SHAPES[areaOf(e.path) as "faq"], e.name);
    });
});

describe("Pages CMS saves: empty optional values omitted", () => {
  for (const strict of [false, true]) {
    for (const e of entries) {
      it(`${e.name}: everything optional cleared${strict ? " (false and 0 also dropped)" : ""} still validates and loads`, () => {
        const file = saved(blanked(e), strict);
        const r = validateCmsConfig(ymlText, (p: string) => (p === e.path ? file : readJson(p)));
        // Required fields (phone, service name, gallery image) are kept by the owner, so no error.
        expect(r.errors).toEqual([]);
        const f = fillFile(areaOf(e.path) as "faq", file);
        expect(Object.keys(f).sort()).toEqual(Object.keys(SHAPES[areaOf(e.path) as "faq"]).sort());
      });
    }
  }
  it("the committed content, saved with empties omitted, validates", () => {
    const r = validateCmsConfig(ymlText, (p: string) => saved(readJson(p)));
    expect(r.errors).toEqual([]);
  });
  it("the validator still catches a misspelled or nonexistent field and a missing required one", () => {
    const typo = ymlText.replace("name: expires,", "name: expirez,");
    expect(validateCmsConfig(typo, readJson).errors.join()).toMatch(/expirez does not exist/);
    const asReq = ymlText.replace("name: id,\n", "name: idd,\n");
    expect(validateCmsConfig(asReq, readJson).errors.join()).toMatch(/idd does not exist/);
    const gone = (p: string) => {
      const d = readJson(p);
      if (p.endsWith("business.json")) delete d.phone;
      return d;
    };
    expect(validateCmsConfig(ymlText, gone).errors.join()).toMatch(/phone is required but missing/);
  });
  it("optional offer fields are configured as not required", () => {
    const offers = entries.find((e) => e.path.endsWith("announcements.json"))!;
    const items = offers.fields.find((f) => f.name === "items")!;
    for (const n of ["description", "expires"])
      expect(items.fields!.find((f) => f.name === n)!.required).toBe(false);
  });
});

describe("service ids", () => {
  const svcEntry = entries.find((e) => e.path.endsWith("services.json"))!;
  const idField = svcEntry.fields
    .find((f) => f.name === "services")!
    .fields!.find((f) => f.name === "id")!;
  const idRe = new RegExp(idField.pattern!.regex);
  const raw = readJson("src/content/services.json").services as Service[];
  const S0 = raw[0] as Service;
  const S1 = raw[1] as Service;

  it("the id field is a string with a slug pattern, not a uuid, and is optional", () => {
    expect(idField.type).toBe("string");
    expect(idField.required).toBe(false);
    expect(idRe.test("a")).toBe(false);
    expect(idRe.test("Bad Id")).toBe(false);
  });
  it("every existing id satisfies the CMS pattern, so saving a service cannot be rejected", () => {
    for (const s of raw) expect(idRe.test(s.id), s.id).toBe(true);
  });
  it("existing ids survive a CMS save unchanged, and a new service gets a unique valid id", () => {
    const file = saved({
      ...readJson("src/content/services.json"),
      services: [...raw, { name: "Pet Hair Rescue", visible: true, order: 7 }],
    }) as { services: Service[] };
    const out = withServiceIds(file.services);
    expect(out.slice(0, raw.length).map((s) => s.id)).toEqual(raw.map((s) => s.id));
    const added = out[out.length - 1] as Service;
    expect(added.id).toBe("pet-hair-rescue");
    expect(idRe.test(added.id)).toBe(true);
    expect(new Set(out.map((s) => s.id)).size).toBe(out.length);
    expect(
      withServiceIds([
        { ...S0, id: "" },
        { ...S1, id: S0.id.length ? "" : "" },
      ])
        .map((s) => s.id)
        .sort(),
    ).toEqual([slugify(S0.name), slugify(S1.name)].sort());
  });
  it("a new name colliding with an existing id is de-duplicated", () => {
    const out = withServiceIds([
      { ...S0, id: "exterior-shine" },
      { ...S0, id: "", name: "Exterior Shine" },
    ]);
    expect(out.map((s) => s.id)).toEqual(["exterior-shine", "exterior-shine-2"]);
  });
  it("any id string is accepted: slug, uuid, random token", () => {
    const ids = ["exterior-shine", "3f2b8a52-91c4-4d0e-8f27-5b6c1e7a9d10", "x7Kq9TzP2m"];
    const list = filterServices(
      ids.map((id, i) => ({ ...S0, id, name: `Svc ${i}`, order: i, visible: true })),
    );
    for (const id of ids) expect(getService(id, list)?.id).toBe(id);
  });
  it("hidden, deleted and unknown ids fall back (no service, no throw)", () => {
    const list = filterServices([
      { ...S0, id: "shown", name: "Shown", visible: true },
      { ...S0, id: "gone", name: "Gone", visible: false },
    ]);
    expect(getService("gone", list)).toBeUndefined();
    expect(getService("never-existed", list)).toBeUndefined();
    expect(getService("", list)).toBeUndefined();
    expect(getService(undefined, list)).toBeUndefined();
    expect(getService("shown", list)?.name).toBe("Shown");
  });
});

describe("site loaders on CMS-saved content", () => {
  afterEach(() => {
    vi.doUnmock("@/content/services.json");
    vi.resetModules();
  });
  const load = async (transform: (area: string, data: unknown) => unknown) => {
    vi.resetModules();
    for (const e of entries) {
      const area = areaOf(e.path);
      vi.doMock(`@/content/${area}.json`, () => ({
        default: transform(area, readJson(e.path)),
      }));
    }
    return import("@/content");
  };

  it("committed content saved with empties omitted loads identically", async () => {
    const m = await load((_, d) => saved(d));
    const base = await (async () => {
      vi.resetModules();
      vi.doUnmock("@/content/services.json");
      return import("@/content");
    })();
    expect(m.services.map((s) => s.id)).toEqual(base.services.map((s) => s.id));
  });

  it("every optional field cleared in every area: modules load, nothing throws, fallbacks hold", async () => {
    for (const strict of [false, true]) {
      const m = await load((area, d) => {
        const e = entries.find((x) => areaOf(x.path) === area)!;
        const c = structuredClone(d) as Record<string, unknown>;
        blankOptional(e.fields, c);
        // required fields stay, as the CMS demands them
        return saved(c, strict);
      });
      expect(m.services.every((s) => typeof s.id === "string" && s.id.length > 0)).toBe(true);
      expect(m.gallery.every((g) => !!g.image)).toBe(true);
      expect(m.comparisons).toEqual([]);
      expect(m.activeAnnouncement(new Date())).toBeUndefined();
      expect(m.reviews.items).toEqual([]);
      expect(m.faq).toEqual([]);
      expect(m.partnerships.propertyTypes).toEqual([]);
      expect(m.partnerships.process.steps).toEqual([]);
      expect(m.home.howItWorks.steps).toEqual([]);
      expect(m.business.hours).toEqual([]);
      expect(m.business.serviceAreas).toEqual([]);
      expect(m.quoteContent.timeWindows).toEqual([]);
      expect(m.approvedUploads).toEqual([]);
      expect(m.priceNote).toBe("");
      expect(m.pricesConfirmed).toBe(false);
      expect(m.getService("exterior-shine")).toBeUndefined();
    }
  });

  it("an offer saved without description or expires is shown; an expired one is not", async () => {
    const m = await load((area, d) =>
      area === "announcements" ? { items: [{ title: "Spring special", visible: true }] } : saved(d),
    );
    const a = m.activeAnnouncement(new Date("2026-06-01T12:00:00Z"));
    expect(a?.title).toBe("Spring special");
    expect(a?.description).toBe("");
    expect(a?.expires).toBe("");
    const m2 = await load((area, d) =>
      area === "announcements"
        ? { items: [{ title: "Old", visible: true, expires: "2020-01-01" }, { visible: true }] }
        : saved(d),
    );
    expect(m2.activeAnnouncement(new Date("2026-06-01T12:00:00Z"))).toBeUndefined();
  });

  it("a new service without an id, plus existing slug ids, load and link correctly", async () => {
    const m = await load((area, d) => {
      if (area !== "services") return saved(d);
      const s = d as { services: Record<string, unknown>[] };
      return saved({
        ...s,
        services: [...s.services, { name: "Ceramic Coating Prep", visible: true, order: 99 }],
      });
    });
    expect(m.getService("exterior-shine")?.name).toBe("Exterior Shine");
    expect(m.getService("ceramic-coating-prep")?.name).toBe("Ceramic Coating Prep");
    expect(m.getService("Ceramic Coating Prep")?.id).toBe("ceramic-coating-prep");
    expect(m.services.at(-1)?.price).toBe("");
    expect(m.priceLabel(m.services.at(-1)!, true)).toBe("Request a personalized quote");
  });

  it("a gallery photo or comparison pointing at a removed/hidden service stays without a link", async () => {
    const m = await load((area, d) => {
      if (area === "services") {
        const s = d as { services: { id: string; visible?: boolean }[] };
        s.services.forEach((x) => {
          if (x.id === "exterior-shine") x.visible = false;
        });
      }
      return saved(d);
    });
    expect(m.getService("exterior-shine")).toBeUndefined();
    expect(m.gallery.length).toBeGreaterThan(0);
    expect(m.gallery.some((g) => g.service === "exterior-shine")).toBe(true);
  });
});
