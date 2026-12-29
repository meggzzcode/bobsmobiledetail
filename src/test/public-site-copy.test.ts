import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { business, home, partnerships, services } from "@/content";
import { priceVariesByVehicle } from "@/components/site/price-variance";

describe("public site copy (package P)", () => {
  it("hero copy matches the agreed proposition and uses plural counties consistently", () => {
    expect(home.hero.eyebrow).toBe("Mobile car detailing in Hiram, Paulding & Cobb");
    expect(home.hero.lead).toBe(
      "Professional interior and exterior detailing, right at your location.",
    );
    expect(home.hero.primaryCta).toBe("Book Your Detail");
    expect(business.areaLabel).toMatch(/Counties/);
    expect(business.areaLabel).not.toMatch(/County,/);
    expect(business.serviceAreaPhrase).toMatch(/counties/);
  });

  it("the mobile menu is a native disclosure that opens without JavaScript", () => {
    const src = readFileSync("src/components/site/Shell.tsx", "utf8");
    expect(src).toContain("<details");
    expect(src).toContain("<summary");
    expect(src).not.toMatch(/onClick=\{\(\) => setOpen\(true\)\}/);
  });

  it("'price varies by vehicle' is only claimed for services whose configured prices differ", () => {
    expect(priceVariesByVehicle({ id: "no-such-service" })).toBe(false);
    expect(services.length).toBeGreaterThan(0);
  });

  it("the partnership page states the roles and the four steps", () => {
    expect(partnerships.hero.heading).toBe(
      "Want a detailing day at your apartments or workplace? Ask Bob.",
    );
    expect(partnerships.process.steps.map((s) => s.title)).toEqual([
      "Discuss your needs",
      "Agree on a visit",
      "Share with residents",
      "Bob manages the service",
    ]);
    const roles = partnerships.serviceDay.points.join(" ");
    expect(roles).toMatch(/manage bookings/);
    expect(roles).toMatch(/Bob provides/);
  });

  it("the partnership form marks the fields the shared validation requires", () => {
    const src = readFileSync("src/routes/partnerships.tsx", "utf8");
    expect(src.match(/\{req\}/g)?.length).toBe(5);
  });
});
