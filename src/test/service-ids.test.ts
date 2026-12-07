import { describe, expect, it } from "vitest";
import { assignMissingIds, findIdProblems, ID_PATTERN } from "../../scripts/lib/ids.mjs";
import { ensureIds } from "../../scripts/ensure-service-ids.mjs";
import { buildPricingConfig } from "@/shared/pricing-content";
import { pricingVersionOf } from "@/shared/pricing";
import { withServiceIds } from "@/shared/service-ids";

type Item = { id?: string; name?: string };

describe("permanent id assignment (publish helper)", () => {
  it("writes opaque ids that are not derived from the name or position", () => {
    const list: Item[] = [{ id: "exterior-shine", name: "Exterior Shine" }, { name: "Pet Hair" }];
    assignMissingIds(list, "svc");
    expect(list[0]!.id).toBe("exterior-shine");
    expect(list[1]!.id).toMatch(ID_PATTERN);
    expect(list[1]!.id).toMatch(/^svc-[0-9a-f]{12}$/);
    expect(list[1]!.id).not.toContain("pet");
  });
  it("two services with the same name get DISTINCT ids", () => {
    const list: Item[] = [{ name: "Wash" }, { name: "Wash" }, { name: "Wash" }];
    assignMissingIds(list, "svc");
    expect(new Set(list.map((s) => s.id)).size).toBe(3);
  });
  it("never rewrites an existing id; a duplicated id's LATER copy is the one repaired", () => {
    const list: Item[] = [
      { id: "a-one", name: "A" },
      { id: "b-two", name: "B" },
      { id: "a-one", name: "A copy" },
    ];
    const r = assignMissingIds(list, "svc");
    expect(r).toEqual({ assigned: 0, repaired: 1 });
    expect(list.map((s) => s.id).slice(0, 2)).toEqual(["a-one", "b-two"]);
    expect(list[2]!.id).not.toBe("a-one");
  });
  it("ids are stable under rename, reorder and hide (nothing is rewritten on a second run)", () => {
    const list: Item[] = [{ name: "One" }, { name: "Two" }];
    assignMissingIds(list, "svc");
    const ids = list.map((s) => s.id);
    const edited = [{ ...list[1]!, name: "Renamed", visible: false }, { ...list[0]! }];
    expect(assignMissingIds(edited, "svc")).toEqual({ assigned: 0, repaired: 0 });
    expect(edited.map((s) => s.id)).toEqual([ids[1], ids[0]]);
  });
  it("ensureIds updates services.json and extras.json and is idempotent", () => {
    const files: Record<string, string> = {
      "src/content/services.json": JSON.stringify({
        services: [{ id: "exterior-shine", name: "Exterior Shine" }, { name: "New" }],
      }),
      "src/content/extras.json": JSON.stringify({ extras: [{ name: "Pet hair" }] }),
    };
    const run = () =>
      ensureIds(
        (f) => files[f]!,
        (f, d) => void (files[f] = d),
      );
    expect(run()).toBe(2);
    const s = JSON.parse(files["src/content/services.json"]!).services;
    expect(s[0].id).toBe("exterior-shine");
    expect(s[1].id).toMatch(/^svc-/);
    expect(JSON.parse(files["src/content/extras.json"]!).extras[0].id).toMatch(/^extra-/);
    expect(run()).toBe(0);
  });
  it("--check mode reports without writing", () => {
    let wrote = false;
    const n = ensureIds(
      () => JSON.stringify({ services: [{ name: "X" }], extras: [] }),
      () => void (wrote = true),
      true,
    );
    expect(n).toBeGreaterThan(0);
    expect(wrote).toBe(false);
  });
});

describe("id validator (build)", () => {
  it("flags duplicates and bad patterns as errors, missing ids as warnings", () => {
    const r = findIdProblems(
      [
        { id: "ok-1", name: "A" },
        { id: "ok-1", name: "B" },
        { id: "Bad Id", name: "C" },
        { name: "D" },
      ],
      "service",
    );
    expect(r.errors).toHaveLength(2);
    expect(r.missing).toHaveLength(1);
  });
  it("passes a clean list", () => {
    expect(findIdProblems([{ id: "exterior-shine", name: "A" }], "service")).toEqual({
      errors: [],
      missing: [],
    });
  });
});

describe("pending services and display order in the pricing config", () => {
  const svc = (o: Record<string, unknown>) => ({
    visible: true,
    prices: { samePrice: "100" },
    ...o,
  });
  const build = (services: unknown[]) =>
    buildPricingConfig({
      services: { services },
      extras: { extras: [] },
      travel: {},
      showPrices: true,
      sample: false,
    } as never);
  it("a service without an id is not offered for quotes (nothing is derived from its name)", () => {
    const { config, issues } = build([svc({ id: "a-1", name: "A" }), svc({ name: "Brand New" })]);
    expect(config.services.map((s) => s.id)).toEqual(["a-1"]);
    expect(issues.some((i) => /No permanent id/.test(i.message))).toBe(true);
  });
  it("two services with the same name keep distinct ids and distinct prices", () => {
    const { config } = build([
      svc({ id: "wash-a", name: "Wash", prices: { samePrice: "100" } }),
      svc({ id: "wash-b", name: "Wash", prices: { samePrice: "200" } }),
    ]);
    expect(config.services.map((s) => s.id)).toEqual(["wash-a", "wash-b"]);
  });
  it("order follows the list; a new service is appended last; a stale numeric order is ignored", () => {
    const { config } = build([
      svc({ id: "z-1", name: "Z", order: 1 }),
      svc({ id: "a-1", name: "A", order: 99 }),
      svc({ id: "n-1", name: "New" }),
    ]);
    const ordered = [...config.services].sort((a, b) => a.order - b.order).map((s) => s.id);
    expect(ordered).toEqual(["z-1", "a-1", "n-1"]);
  });
  it("renaming a service does not change its id or the pricing version", () => {
    const a = build([svc({ id: "a-1", name: "A" })]).config;
    const b = build([svc({ id: "a-1", name: "Renamed A" })]).config;
    expect(pricingVersionOf(a)).toBe(pricingVersionOf(b));
  });
  it("withServiceIds: duplicate / blank ids become pending, the first holder keeps it", () => {
    expect(withServiceIds([{ id: " x-1 " }, { id: "x-1" }, { id: "" }]).map((s) => s.id)).toEqual([
      "x-1",
      "",
      "",
    ]);
  });
});
