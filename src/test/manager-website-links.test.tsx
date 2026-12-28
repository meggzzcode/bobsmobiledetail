import { cleanup, render, screen } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import yaml from "js-yaml";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/config/demo", async (orig) => ({
  ...(await orig<typeof import("@/config/demo")>()),
  DEMO_MODE: false,
}));
vi.mock("@/config/runtime", async (orig) => ({
  ...(await orig<typeof import("@/config/runtime")>()),
  CMS_URL: "https://cms.example/repo/branch/",
}));

import { Route } from "@/routes/manager.website";

afterEach(cleanup);

describe("Manager > My website with the editor connected", () => {
  it("each button opens a real editor entry from .pages.yml", async () => {
    const root = createRootRoute();
    const page = createRoute({
      getParentRoute: () => root,
      path: "/",
      component: Route.options.component as () => React.ReactElement,
    });
    const router = createRouter({
      routeTree: root.addChildren([page]),
      history: createMemoryHistory({ initialEntries: ["/"] }),
    });
    render(<RouterProvider router={router} />);
    const prices = await screen.findByRole("link", { name: /Change prices/ });
    expect(prices).toHaveAttribute("href", "https://cms.example/repo/branch/file/services");

    const cfg = yaml.load(readFileSync("./.pages.yml", "utf8")) as {
      content: { name: string; type: string }[];
    };
    const files = new Set(cfg.content.filter((c) => c.type === "file").map((c) => c.name));
    const entries = screen
      .getAllByRole("link")
      .map((a) => a.getAttribute("href") ?? "")
      .filter((h) => h.includes("/file/"))
      .map((h) => h.split("/file/")[1]);
    expect(entries).toHaveLength(9);
    for (const e of entries) expect(files, e).toContain(e);
  });
});
