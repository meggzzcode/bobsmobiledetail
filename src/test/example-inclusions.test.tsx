import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Service } from "@/content";
import { resolveAppEnv } from "../../scripts/app-env.mjs";

/** The "what's included" examples are for review: demo and staging only, always labelled. */
const env = vi.hoisted(() => ({ current: "demo" }));
vi.mock("@/config/demo", async (orig) => ({
  ...(await orig<typeof import("@/config/demo")>()),
  get APP_ENV() {
    return env.current;
  },
}));

const LABEL = "Example list, to be confirmed";
const service = {
  id: "exterior-shine",
  name: "Exterior Shine",
  inclusions: [],
} as unknown as Service;

async function show(appEnv: string, s: Service = service) {
  env.current = appEnv;
  const { Included } = await import("@/components/site/blocks");
  return render(<Included s={s} />);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("example inclusions", () => {
  it.each(["demo", "staging"])("shows them with the label on %s", async (appEnv) => {
    await show(appEnv);
    expect(screen.getByText(LABEL)).toBeTruthy();
    expect(screen.getByText("Hand wax")).toBeTruthy();
  });

  it("shows nothing on the live site", async () => {
    const { container } = await show(resolveAppEnv(undefined, "false"));
    expect(container.textContent).toBe("");
  });

  it("leaves the lists out of a production build altogether", async () => {
    vi.stubGlobal("__PRODUCTION__", true);
    vi.resetModules();
    const { EXAMPLE_INCLUSIONS } = await import("@/content/example-inclusions");
    expect(EXAMPLE_INCLUSIONS).toEqual({});
  });

  it("a real list replaces the example, with no label", async () => {
    await show("demo", { ...service, inclusions: ["Hand wash"] });
    expect(screen.getByText("Hand wash")).toBeTruthy();
    expect(screen.queryByText(LABEL)).toBeNull();
  });
});
