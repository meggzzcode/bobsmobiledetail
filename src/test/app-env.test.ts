import { describe, expect, it } from "vitest";
import { resolveAppEnv } from "../../scripts/app-env.mjs";
import { isApprovedImage, pricesVisible } from "@/content";

describe("environment resolution (staging can never become production by accident)", () => {
  it("defaults to demo", () => {
    expect(resolveAppEnv(undefined, undefined)).toBe("demo");
    expect(resolveAppEnv("", "")).toBe("demo");
    expect(resolveAppEnv("production", undefined)).toBe("demo"); // one switch alone never launches
    expect(resolveAppEnv(undefined, "true")).toBe("demo");
  });
  it("production needs VITE_DEMO_MODE=false and no staging/demo override", () => {
    expect(resolveAppEnv(undefined, "false")).toBe("production");
    expect(resolveAppEnv("production", "false")).toBe("production");
  });
  it("VITE_APP_ENV=staging always wins, even with VITE_DEMO_MODE=false", () => {
    expect(resolveAppEnv("staging", "false")).toBe("staging");
    expect(resolveAppEnv("staging", undefined)).toBe("staging");
    expect(resolveAppEnv("demo", "false")).toBe("demo");
  });
});

describe("content gates follow the private-preview rule, not the live-backend rule", () => {
  it("production hides unconfirmed prices and unapproved uploads; preview shows them", () => {
    expect(pricesVisible("production", false)).toBe(false);
    expect(pricesVisible("demo", false)).toBe(true);
    expect(pricesVisible("staging", false, true)).toBe(true);
    expect(isApprovedImage("/uploads/a.webp", false, [], true, ["/uploads/a.webp"])).toBe(false);
  });
});
