import { describe, expect, it } from "vitest";
import {
  buildQuoteMessage,
  mileageExample,
  mileagePolicyText,
} from "@/features/manager/quote-display";

const quote = (o: Record<string, unknown> = {}) =>
  ({
    service: { id: "interior-refresh", name: "Interior Refresh", cents: 14500 },
    extras: [],
    travel: { cents: 2500 },
    finalCents: 17000,
    customerNote: "",
    ...o,
  }) as never;

describe("customer message template (deterministic, no AI)", () => {
  it("builds the agreed wording from the saved quote", () => {
    const m = buildQuoteMessage({
      customerName: "Jordan Sample",
      vehicle: "Honda Pilot",
      quote: quote(),
      ownerName: "Bob",
    });
    expect(m).toBe(
      "Hi Jordan! Thanks for reaching out. For your Honda Pilot, I can offer Interior Refresh for $170, including the travel charge. Let me know if that works for you and we can arrange a convenient time.\n\nThanks, Bob.",
    );
  });
  it("is stable, omits the travel clause when there is none, and adds extras and a note", () => {
    const args = {
      customerName: "",
      vehicle: "",
      quote: quote({
        travel: { cents: 0 },
        extras: [{ id: "a", name: "Pet hair", cents: 4000 }],
        finalCents: 18550,
        customerNote: "I can come Saturday.",
      }),
      ownerName: "Bob",
    };
    const m = buildQuoteMessage(args);
    expect(m).toBe(buildQuoteMessage(args));
    expect(m).toContain("Hi there!");
    expect(m).toContain("your vehicle");
    expect(m).toContain("Interior Refresh with Pet hair for $185.50.");
    expect(m).not.toContain("travel charge");
    expect(m).toContain("I can come Saturday.");
  });
});

describe("mileage worked example", () => {
  const p = { perMileCents: 100, includedMiles: 15, basis: "one-way" as const };
  it("matches the owner's configured policy", () => {
    expect(mileagePolicyText(p)).toBe("$1.00 per mile after 15 included miles (one way).");
    expect(mileageExample({ oneWayMiles: 25, policy: p })?.text).toBe(
      "25 mi one way, 15 included, 10 extra × $1.00 = $10.00.",
    );
    expect(mileageExample({ oneWayMiles: 15, policy: p })?.feeCents).toBe(0);
    expect(mileageExample({ oneWayMiles: 5, policy: p })?.text).toMatch(/no charge/);
    expect(mileageExample({ oneWayMiles: 12, policy: { ...p, basis: "round-trip" } })?.text).toBe(
      "12 mi one way = 24 mi round trip, 15 included, 9 extra × $1.00 = $9.00.",
    );
    expect(mileageExample({ oneWayMiles: 25, policy: p, waive: true })?.feeCents).toBe(0);
    expect(mileageExample({ oneWayMiles: 25, policy: p, override: 500 })?.feeCents).toBe(500);
    expect(mileageExample({ oneWayMiles: -1, policy: p })).toBeNull();
  });
});
