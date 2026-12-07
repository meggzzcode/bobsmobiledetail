import yaml from "js-yaml";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildPricingConfig, resolveServiceRef } from "@/shared/pricing-content";
import { computeEstimate, buildSnapshot, dollarsToCents, applicableExtras } from "@/shared/pricing";
import type { PricingSelection } from "@/shared/pricing";

/**
 * Owner-facing price configuration (final-cycle audit): the editor takes dollars, references to services are
 * typed as names (the owner never sees permanent ids), and a rename can never silently re-point or double-charge.
 */

type Field = {
  name: string;
  type?: string;
  pattern?: { regex: string };
  fields?: Field[];
};
const cfg = yaml.load(readFileSync(".pages.yml", "utf8")) as {
  content: { name: string; fields: Field[] }[];
};

function* walk(fields: Field[], path: string[] = []): Generator<{ f: Field; path: string[] }> {
  for (const f of fields) {
    yield { f, path: [...path, f.name] };
    if (f.fields) yield* walk(f.fields, [...path, f.name]);
  }
}
const MONEY_LEAF = /(^|\.)(amount|samePrice|flatAmount|perMileAmount)$/;
const VEHICLE_LEAF = /(^|\.)(prices|vehicleAmounts)\.(car|suv|truck|large-suv)$/;

describe(".pages.yml: every owner-facing money field is plain dollars", () => {
  const money = cfg.content
    .filter((e) => ["services", "extras", "travel"].includes(e.name))
    .flatMap((e) =>
      [...walk(e.fields)]
        .filter(({ path }) => MONEY_LEAF.test(path.join(".")) || VEHICLE_LEAF.test(path.join(".")))
        // a per-vehicle entry of Services & Prices is an object {status, amount}; its amount is the money field
        .filter(({ f }) => f.type !== "object")
        .map(({ f, path }) => ({ e: e.name, f, path: path.join(".") })),
    );

  it("finds the fields it is meant to check", () => {
    const paths = money.map((m) => `${m.e}:${m.path}`);
    expect(paths).toEqual(
      expect.arrayContaining([
        "services:services.prices.samePrice",
        "services:services.prices.car.amount",
        "extras:extras.amount",
        "extras:extras.vehicleAmounts.suv",
        "travel:flatAmount",
        "travel:perMileAmount",
      ]),
    );
  });
  it("none is a number or cents field; each is text restricted to dollars and optional cents", () => {
    for (const { f, path, e } of money) {
      expect(f.type, `${e}:${path}`).toBe("string");
      const re = new RegExp(f.pattern!.regex);
      expect(re.test("125"), `${e}:${path} accepts 125`).toBe(true);
      expect(re.test("$125.50"), `${e}:${path} accepts $125.50`).toBe(true);
      expect(re.test("12550 cents"), `${e}:${path} rejects words`).toBe(false);
      expect(re.test("12.505"), `${e}:${path} rejects fractions of a cent`).toBe(false);
    }
    // and the owner's text really becomes exact integer cents
    expect(dollarsToCents("125")).toBe(12500);
    expect(dollarsToCents("$125.50")).toBe(12550);
    expect(dollarsToCents("1.25")).toBe(125);
  });
  it("no editor label asks for permanent ids or cents", () => {
    const text = readFileSync(".pages.yml", "utf8");
    const labels = [...text.matchAll(/label:\s*"([^"]*)"/g)].map((m) => m[1]!);
    for (const l of labels) {
      if (l === "Permanent ID") continue; // hidden, filled in automatically
      expect(l, l).not.toMatch(/permanent id|cents/i);
    }
  });
});

const svc = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  visible: true,
  prices: { samePrice: "100" },
  ...extra,
});
const build = (services: unknown[], extras: unknown[], travel: unknown = { policy: "included" }) =>
  buildPricingConfig({
    services: { services },
    extras: { extras },
    travel,
    showPrices: true,
    sample: false,
  } as never);

describe("references to services are typed as names and resolved to permanent ids", () => {
  const list = [
    { id: "svc-aaaaaaaaaaaa", name: "Interior Refresh" },
    { id: "svc-bbbbbbbbbbbb", name: "Exterior Shine" },
  ];
  it("resolves an exact id, a name, or its spelling variants; leaves anything else untouched", () => {
    expect(resolveServiceRef("svc-aaaaaaaaaaaa", list)).toBe("svc-aaaaaaaaaaaa");
    expect(resolveServiceRef("Interior Refresh", list)).toBe("svc-aaaaaaaaaaaa");
    expect(resolveServiceRef("  interior   refresh ", list)).toBe("svc-aaaaaaaaaaaa");
    expect(resolveServiceRef("Interior Fresh", list)).toBe("Interior Fresh");
    expect(resolveServiceRef("", list)).toBe("");
  });
  it("two services with the same name are ambiguous: never guessed, the id is the only way", () => {
    const twins = [...list, { id: "svc-cccccccccccc", name: "Exterior  Shine" }];
    expect(resolveServiceRef("Exterior Shine", twins)).toBe("Exterior Shine");
    expect(resolveServiceRef("svc-bbbbbbbbbbbb", twins)).toBe("svc-bbbbbbbbbbbb");
  });

  const services = [
    svc("svc-aaaaaaaaaaaa", "Interior Refresh"),
    svc("svc-bbbbbbbbbbbb", "Exterior Shine"),
  ];
  const extra = (o: Record<string, unknown>) => ({
    id: "extra-111111111111",
    name: "Pet hair",
    active: true,
    amount: "40",
    ...o,
  });
  const sel = (serviceId: string): PricingSelection => ({
    vehicle: "suv",
    serviceId,
    extraIds: ["extra-111111111111"],
    zip: "",
  });

  it("an extra typed 'Interior Refresh' is offered with that service only, and not with the other", () => {
    const { config, issues } = build(services, [extra({ appliesTo: ["Interior Refresh"] })]);
    expect(issues).toEqual([]);
    expect(config.extras[0]!.appliesTo).toEqual(["svc-aaaaaaaaaaaa"]);
    expect(applicableExtras(config, "svc-aaaaaaaaaaaa").map((e) => e.id)).toEqual([
      "extra-111111111111",
    ]);
    expect(applicableExtras(config, "svc-bbbbbbbbbbbb")).toEqual([]);
  });
  it("'already included in' typed by name stops the extra being offered or charged with that service", () => {
    const { config } = build(services, [
      extra({ appliesTo: ["Interior Refresh", "Exterior Shine"], includedIn: ["Exterior Shine"] }),
    ]);
    expect(applicableExtras(config, "svc-bbbbbbbbbbbb")).toEqual([]);
    expect(applicableExtras(config, "svc-aaaaaaaaaaaa")).toHaveLength(1);
  });
  it("after the service is renamed the old name no longer matches: the extra fails closed and the owner's page can say so", () => {
    const renamed = [svc("svc-aaaaaaaaaaaa", "Interior Deep Refresh"), services[1]!];
    const { config, issues } = build(renamed, [extra({ appliesTo: ["Interior Refresh"] })]);
    expect(applicableExtras(config, "svc-aaaaaaaaaaaa")).toEqual([]);
    expect(issues.some((i) => /unknown service "Interior Refresh"/.test(i.message))).toBe(true);
  });
  it("a suggested upgrade typed by name resolves to the id", () => {
    const { config } = build(
      [svc("svc-aaaaaaaaaaaa", "Interior Refresh", { upgradeTo: "Exterior Shine" }), services[1]!],
      [],
    );
    expect(config.services[0]!.upgradeTo).toBe("svc-bbbbbbbbbbbb");
  });
  it("a renamed service keeps its pricing version, so a typo fix never invalidates open quote forms", async () => {
    const { pricingVersionOf } = await import("@/shared/pricing");
    const a = build(services, [extra({ appliesTo: ["Interior Refresh"] })]).config;
    const b = build(services, [extra({ appliesTo: ["svc-aaaaaaaaaaaa"] })]).config;
    expect(pricingVersionOf(a)).toBe(pricingVersionOf(b));
  });
});

describe("historical estimates are immutable snapshots", () => {
  it("a snapshot taken before the owner edits prices, extras, travel or visibility never changes", () => {
    const services = [
      svc("svc-aaaaaaaaaaaa", "Interior Refresh", { prices: { samePrice: "100" } }),
    ];
    const extras = [
      {
        id: "extra-111111111111",
        name: "Pet hair",
        active: true,
        amount: "40",
        appliesTo: ["svc-aaaaaaaaaaaa"],
      },
    ];
    const before = build(services, extras, { policy: "flat", flatAmount: "25" }).config;
    const s: PricingSelection = {
      vehicle: "suv",
      serviceId: "svc-aaaaaaaaaaaa",
      extraIds: ["extra-111111111111"],
      zip: "",
    };
    const snap = buildSnapshot(before, s, computeEstimate(before, s), "2026-12-07T00:00:00.000Z");
    const frozen = JSON.stringify(snap);
    expect(snap).toMatchObject({ serviceCents: 10000, totalCents: 16500, complete: true });

    // owner raises the price, drops the extra, makes travel free, hides and renames the service
    const after = build(
      [svc("svc-aaaaaaaaaaaa", "Renamed", { prices: { samePrice: "250" }, visible: false })],
      [],
      { policy: "included" },
    ).config;
    expect(computeEstimate(after, s).totalCents).not.toBe(16500);
    expect(JSON.stringify(snap)).toBe(frozen);
    expect(snap.serviceName).toBe("Interior Refresh"); // the name the customer saw is stored in the snapshot
  });
});
