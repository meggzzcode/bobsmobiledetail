import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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

const pending = vi.hoisted(() => ({ services: [] as string[], extras: [] as string[] }));
const issues = vi.hoisted(() => [] as { where: string; message: string }[]);
vi.mock("@/content", async (orig) => ({
  ...(await orig<typeof import("@/content")>()),
  pendingItems: pending,
  pricingIssues: issues,
}));

import { Route } from "@/routes/manager.website";
import { pendingNames } from "@/shared/service-ids";

afterEach(() => {
  cleanup();
  pending.services = [];
  pending.extras = [];
  issues.length = 0;
});

async function renderPage() {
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
  await screen.findByRole("heading", { name: "My website", level: 1 });
}

const AREA_ORDER = [
  "Photos & Logo",
  "Services & Prices",
  "Optional Extras",
  "Travel Charges",
  "Business Information",
  "Special Offers",
];

describe("Manager > My website: one editing experience", () => {
  it("lists each editing area once, in the agreed order, with View my website and one editor button", async () => {
    await renderPage();
    const areas = within(screen.getByTestId("website-areas"));
    expect(areas.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(
      AREA_ORDER,
    );
    // Services & Prices is not repeated anywhere else on the page (it used to appear twice)
    expect(screen.getAllByText("Services & Prices")).toHaveLength(1);
    expect(screen.getAllByText("Optional Extras")).toHaveLength(1);
    expect(screen.getByRole("link", { name: /View my website/ })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Open my website editor/ })).toHaveLength(1);
    // the area cards are information, not controls (no dead or misleading buttons)
    expect(within(screen.getByTestId("website-areas")).queryAllByRole("button")).toHaveLength(0);
    expect(within(screen.getByTestId("website-areas")).queryAllByRole("link")).toHaveLength(0);
  });

  it("every area is named exactly like an entry in the website editor (.pages.yml)", () => {
    const cfg = yaml.load(readFileSync("./.pages.yml", "utf8")) as {
      content: { label: string }[];
    };
    const labels = new Set(cfg.content.map((c) => c.label));
    for (const t of AREA_ORDER) expect(labels, t).toContain(t);
  });

  it("shows read-only starting prices and the travel summary inside their own areas; nothing here edits prices", async () => {
    await renderPage();
    const areas = screen.getByTestId("website-areas");
    expect(within(areas).getByTestId("starting-prices")).toBeInTheDocument();
    expect(within(areas).getByTestId("travel-summary")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("spinbutton")).toBeNull();
  });

  it("in the demonstration the editor button explains itself instead of pretending to open", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Open my website editor/ }));
    expect(await screen.findByText(/isn't connected in this demonstration/)).toBeInTheDocument();
  });

  it("claims nothing about publication when nothing is pending, and says 'finishing' (not 'published') when a service has no id yet", async () => {
    await renderPage();
    expect(screen.queryByTestId("pending-items")).toBeNull();
    expect(screen.getByText(/this app cannot tell you when that has finished/)).toBeInTheDocument();
    // no unverified timing claim, and a way to check the public page
    expect(screen.queryByText(/usually within a few minutes/)).toBeNull();
    expect(screen.getByRole("link", { name: /View my website/ })).toHaveAttribute(
      "target",
      "_blank",
    );
    cleanup();
    pending.services = ["Ceramic Boost"];
    pending.extras = ["Odor treatment"];
    await renderPage();
    const note = screen.getByTestId("pending-items");
    expect(note).toHaveTextContent("Ceramic Boost");
    expect(note).toHaveTextContent("Odor treatment (extra)");
    expect(note).toHaveTextContent(/can’t be priced or requested/);
    expect(note).not.toHaveTextContent(/published|live/i);
  });

  it("the stale-draft help stays simple and never says to restore the old draft", async () => {
    await renderPage();
    const help = screen.getByText("If a page in the editor will not open").closest("details")!;
    expect(help).toHaveTextContent(/Discard changes/);
    expect(help).toHaveTextContent(/do not restore the old draft/);
    expect(help).toHaveTextContent(/Prices stay hidden from customers until you confirm them/);
  });
});

describe("Optional Extras area", () => {
  it("says nothing when every extra is usable, and names the extra when a setting could not be used", async () => {
    await renderPage();
    expect(screen.queryByTestId("extras-attention")).toBeNull();
    cleanup();
    issues.push({ where: "extras.zzz-unknown", message: 'refers to unknown service "Old name".' });
    await renderPage();
    expect(screen.getByTestId("extras-attention")).toHaveTextContent(
      'An extra: refers to unknown service "Old name".',
    );
  });
});

describe("pendingNames", () => {
  it("lists named items without a usable (unique) id; never derives one", () => {
    expect(
      pendingNames([
        { id: "a-1", name: "A" },
        { name: "New" },
        { id: " ", name: "Blank" },
        { id: "a-1", name: "Dup" },
        { name: "  " },
      ]),
    ).toEqual(["New", "Blank", "Dup"]);
  });
});
