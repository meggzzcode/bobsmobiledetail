import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";

// Worker tests run in the node environment (no window).
if (typeof window !== "undefined") {
  Object.defineProperty(window, "scrollTo", {
    writable: true,
    value: () => {},
  });

  Object.defineProperty(window, "scrollBy", {
    writable: true,
    value: () => {},
  });

  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {},
    }),
  });
}

// Bob edits prices and add-ons whenever he likes. Tests run against the same content with those left blank, so
// they keep checking behaviour (with the fixed sample figures). shipped-prices.test.ts checks the real files.
vi.mock("@/content/services.json", async () => {
  const real = (
    await vi.importActual<{ default: { services: object[] } }>("@/content/services.json")
  ).default;
  return { default: { ...real, services: real.services.map((s) => ({ ...s, prices: {} })) } };
});
vi.mock("@/content/extras.json", () => ({ default: { extras: [] } }));
// Likewise Bob's plan switches: tests run with plans on; plan-switches.test.tsx turns them off.
vi.mock("@/content/plans.json", async () => {
  const real = (await vi.importActual<{ default: { plans: object[] } }>("@/content/plans.json"))
    .default;
  return { default: { offered: true, plans: real.plans.map((p) => ({ ...p, offered: true })) } };
});
