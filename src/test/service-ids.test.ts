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

describe("identity continuity (stale second editor, rename, duplicate names)", () => {
  const S = "src/content/services.json";
  const E = "src/content/extras.json";
  const run = (
    now: Record<string, unknown>,
    before: Record<string, unknown>,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- parsed JSON files of several shapes
  ): Record<string, any> => {
    const files: Record<string, string> = {};
    for (const [k, v] of Object.entries(now)) files[k] = JSON.stringify(v);
    (ensureIds as (...a: unknown[]) => number)(
      (f: string) => files[f]!,
      (f: string, d: string) => void (files[f] = d),
      false,
      (f: string) => (f in before ? JSON.stringify(before[f]) : null),
    );
    return Object.fromEntries(Object.entries(files).map(([k, v]) => [k, JSON.parse(v)]));
  };

  it("a stale tab that drops the bot's id gets the SAME id back, not a new one", () => {
    const out = run(
      {
        [S]: { services: [{ id: "svc-aaaaaaaaaaaa", name: "Wash" }, { name: "Wax" }] },
        [E]: { extras: [] },
      },
      {
        [S]: {
          services: [
            { id: "svc-aaaaaaaaaaaa", name: "Wash" },
            { id: "svc-bbbbbbbbbbbb", name: "Wax" },
          ],
        },
      },
    );
    expect(out[S].services[1].id).toBe("svc-bbbbbbbbbbbb");
  });
  it("does not restore when the match is ambiguous (two id-less items with one name) and never reuses a present id", () => {
    const out = run(
      { [S]: { services: [{ name: "Wax" }, { name: "Wax" }] }, [E]: { extras: [] } },
      { [S]: { services: [{ id: "svc-bbbbbbbbbbbb", name: "Wax" }] } },
    );
    const ids = out[S].services.map((s: { id: string }) => s.id);
    expect(new Set(ids).size).toBe(2);
    expect(ids).not.toContain("svc-bbbbbbbbbbbb");
  });
  it("renaming a service carries the new name into extras and upgrades that used the old name", () => {
    const out = run(
      {
        [S]: {
          services: [
            { id: "svc-aaaaaaaaaaaa", name: "Interior Deep Clean", upgradeTo: "" },
            { id: "svc-bbbbbbbbbbbb", name: "Exterior Shine", upgradeTo: "Interior Refresh" },
          ],
        },
        [E]: {
          extras: [
            {
              id: "extra-111111111111",
              name: "Pet hair",
              appliesTo: ["Interior Refresh"],
              includedIn: [],
            },
          ],
        },
      },
      {
        [S]: {
          services: [
            { id: "svc-aaaaaaaaaaaa", name: "Interior Refresh" },
            { id: "svc-bbbbbbbbbbbb", name: "Exterior Shine" },
          ],
        },
      },
    );
    expect(out[E].extras[0].appliesTo).toEqual(["Interior Deep Clean"]);
    expect(out[S].services[1].upgradeTo).toBe("Interior Deep Clean");
    const cfg = buildPricingConfig({
      services: out[S],
      extras: out[E],
      travel: {},
      showPrices: false,
      sample: false,
    });
    expect(cfg.config.extras[0]!.appliesTo).toEqual(["svc-aaaaaaaaaaaa"]);
    expect(cfg.issues.filter((i) => /unknown service/.test(i.message))).toEqual([]);
  });
  it("a swap of two names is left exactly as typed (cannot be told from hand edits)", () => {
    const out = run(
      {
        [S]: {
          services: [
            { id: "svc-aaaaaaaaaaaa", name: "B" },
            { id: "svc-bbbbbbbbbbbb", name: "A" },
          ],
        },
        [E]: {
          extras: [{ id: "extra-111111111111", name: "X", appliesTo: ["A"], includedIn: [] }],
        },
      },
      {
        [S]: {
          services: [
            { id: "svc-aaaaaaaaaaaa", name: "A" },
            { id: "svc-bbbbbbbbbbbb", name: "B" },
          ],
        },
      },
    );
    expect(out[E].extras[0].appliesTo).toEqual(["A"]);
  });
  it("duplicate names never resolve to a service: the reference fails closed and is reported", () => {
    const cfg = buildPricingConfig({
      services: {
        services: [
          { id: "svc-aaaaaaaaaaaa", name: "Wash" },
          { id: "svc-bbbbbbbbbbbb", name: "Wash" },
        ],
      },
      extras: {
        extras: [{ id: "extra-111111111111", name: "Pet", appliesTo: ["Wash"], includedIn: [] }],
      },
      travel: {},
      showPrices: false,
      sample: false,
    });
    expect(cfg.config.extras[0]!.appliesTo).toEqual(["Wash"]);
    expect(cfg.issues.some((i) => /unknown service "Wash"/.test(i.message))).toBe(true);
  });
  it("a renamed service keeps its gallery and before/after link", () => {
    const G = "src/content/gallery.json";
    const files: Record<string, string> = {
      [S]: JSON.stringify({ services: [{ id: "svc-aaaaaaaaaaaa", name: "Interior Deep Clean" }] }),
      [E]: JSON.stringify({ extras: [] }),
      [G]: JSON.stringify({ items: [{ image: "/a.webp", service: "interior-refresh" }] }),
      "src/content/comparisons.json": JSON.stringify({ items: [{ service: "Interior Refresh" }] }),
    };
    (ensureIds as (...a: unknown[]) => number)(
      (f: string) => {
        if (!(f in files)) throw Object.assign(new Error("no"), { code: "ENOENT" });
        return files[f]!;
      },
      (f: string, d: string) => void (files[f] = d),
      false,
      (f: string) =>
        f === S
          ? JSON.stringify({ services: [{ id: "svc-aaaaaaaaaaaa", name: "Interior Refresh" }] })
          : null,
    );
    expect(JSON.parse(files[G]!).items[0].service).toBe("Interior Deep Clean");
    expect(JSON.parse(files["src/content/comparisons.json"]!).items[0].service).toBe(
      "Interior Deep Clean",
    );
  });
  it("without a previous version (first run, shallow history) behaviour is unchanged", () => {
    const out = run({ [S]: { services: [{ name: "New" }] }, [E]: { extras: [] } }, {});
    expect(out[S].services[0].id).toMatch(/^svc-/);
  });
});
