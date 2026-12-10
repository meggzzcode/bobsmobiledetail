// @vitest-environment jsdom
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { HELP_CATEGORIES } from "@/features/manager/help-content";
import { HelpCenter } from "@/components/manager/HelpCenter";

const everyTopic = HELP_CATEGORIES.flatMap((c) => c.topics);
const textOf = (t: (typeof everyTopic)[number]) =>
  [t.q, ...(t.body ?? []), ...(t.steps ?? []), t.note ?? ""].join("\n");
const allText = HELP_CATEGORIES.map((c) =>
  [c.title, c.blurb, ...c.topics.map(textOf)].join("\n"),
).join("\n");

function walk(dir: string, out: string[] = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|json)$/.test(f) && !/help-content/.test(f)) out.push(p);
  }
  return out;
}
const sources = [
  ...walk("src/components"),
  ...walk("src/routes"),
  ...walk("src/features"),
  ...walk("src/shared"),
]
  .map((p) => readFileSync(p, "utf8"))
  .concat(readFileSync(".pages.yml", "utf8"))
  .join("\n");
const normQ = (s: string) => s.replace(/[’‘]/g, "'").replace(/&amp;/g, "&");

Element.prototype.scrollIntoView = () => {};

function renderHelp(hash = "") {
  const root = createRootRoute();
  const mk = (path: string) =>
    createRoute({
      getParentRoute: () => root,
      path,
      component: () => <HelpCenter categories={HELP_CATEGORIES} />,
    });
  const stub = (path: string) =>
    createRoute({ getParentRoute: () => root, path, component: () => null });
  const tree = root.addChildren([
    mk("/manager/help"),
    ...[
      "/manager/more",
      "/manager",
      "/manager/inquiries",
      "/manager/schedule",
      "/manager/website",
      "/manager/growth",
      "/manager/inquiries/new",
    ].map(stub),
  ]);
  window.location.hash = hash;
  const router = createRouter({
    routeTree: tree,
    history: createMemoryHistory({ initialEntries: ["/manager/help"] }),
  });
  return render(<RouterProvider router={router} />);
}

describe("Help & Support content", () => {
  it("has the six requested categories, unique ids, and real content", () => {
    expect(HELP_CATEGORIES.map((c) => c.title)).toEqual([
      "Customers & quotes",
      "Appointments & scheduling",
      "Updating your website",
      "Growing your business",
      "Using the app on your phone",
      "Something isn’t working",
    ]);
    const ids = [...HELP_CATEGORIES.map((c) => c.id), ...everyTopic.map((t) => `help-${t.id}`)];
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of everyTopic) expect(t.body?.length || t.steps?.length, t.id).toBeTruthy();
  });

  it("only links to Manager screens that exist", () => {
    const valid = new Set([
      "home",
      "inquiries",
      "inquiries-new",
      "schedule",
      "website",
      "growth",
      "growth-partnerships",
      "growth-find",
      "growth-promote",
      "more",
      "more-notifications",
      "more-records",
      "more-retention",
      "more-health",
      "more-settings",
    ]);
    for (const t of everyTopic)
      for (const l of t.links ?? []) expect(valid.has(l.to), `${t.id}: ${l.to}`).toBe(true);
    for (const f of [
      "manager.help",
      "manager.more",
      "manager.website",
      "manager.growth",
      "manager.schedule",
    ]) {
      expect(() => readFileSync(`src/routes/${f}.tsx`, "utf8"), f).not.toThrow();
    }
    // the More page anchors Help links point to
    const more =
      readFileSync("src/routes/manager.more.tsx", "utf8") +
      readFileSync("src/components/manager/MoreList.tsx", "utf8");
    for (const h of ["notifications", "records", "retention", "health", "phone"])
      expect(more, h).toContain(`"${h}"`);
  });

  it("keeps button and screen names in step with the app", () => {
    const quoted = new Set<string>();
    for (const m of allText.matchAll(/“([^”]{3,60})”/g)) quoted.add(m[1] as string);
    // Names that are descriptions or ordinary words, not labels in the app
    const notLabels = new Set([
      "Contacted",
      "Starting at",
      "Website estimate",
      "Quote provided",
      "New",
      "Not offered",
      "Provisional",
      "provisional",
      "usually within a few minutes",
      "Decision by",
      "Starting at”",
      "Fill in before you send",
      "Prices by vehicle",
      "Request a personalized quote",
      "Photos that need attention",
    ]);
    const missing = [...quoted]
      .filter((q) => !notLabels.has(q))
      .filter((q) => !normQ(sources).includes(normQ(q)));
    expect(missing).toEqual([]);
  });

  it("uses plain language and promises nothing the app cannot keep", () => {
    expect(allText).not.toMatch(
      /\b(git|github|wrangler|cloudflare|database|D1|repository|repo|API|JSON|YAML|deploy|migration|commit|branch|SQL|terminal|command line|console|server)\b/i,
    );
    // the production build refuses any dollar figure on a page while prices are unconfirmed
    expect(allText).not.toMatch(/\$\d/);
    expect(allText).not.toMatch(/@|\bhttps?:|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/);
    expect(allText).not.toMatch(
      /within \d+ ?(hours?|minutes?|days?)|24\/7|guarantee|support team|we will respond|helpline/i,
    );
  });
});

describe("Help & Support page", () => {
  it("starts with every category collapsed and opens one on tap", async () => {
    renderHelp();
    const cats = await screen.findAllByRole("button", { expanded: false });
    expect(cats.length).toBeGreaterThanOrEqual(6);
    expect(screen.queryAllByRole("button", { expanded: true })).toHaveLength(0);
    const first = screen.getByRole("button", { name: /Customers & quotes/ });
    fireEvent.click(first);
    expect(first.getAttribute("aria-expanded")).toBe("true");
    const q = screen.getByRole("button", { name: /Where do I see new inquiries/ });
    expect(q.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(q);
    expect(q.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(first);
    expect(first.getAttribute("aria-expanded")).toBe("false");
    cleanup();
  });

  it("search opens matching topics, shows a friendly empty state and can be cleared", async () => {
    renderHelp();
    const box = await screen.findByLabelText("Search help");
    fireEvent.change(box, { target: { value: "follow-up" } });
    expect(
      screen
        .getByRole("button", { name: /How do I set a follow-up reminder/ })
        .getAttribute("aria-expanded"),
    ).toBe("true");
    fireEvent.change(box, { target: { value: "zzzzzz" } });
    expect(screen.getByTestId("help-empty")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.queryByTestId("help-empty")).toBeNull();
    expect(screen.queryAllByRole("button", { expanded: true })).toHaveLength(0);
    cleanup();
  });

  it("opens a category or topic named in the address", async () => {
    renderHelp("#website");
    const cat = await screen.findByRole("button", { name: /Updating your website/ });
    expect(cat.getAttribute("aria-expanded")).toBe("true");
    cleanup();
    renderHelp("#help-sign-out");
    const t = await screen.findByRole("button", { name: /How do I sign out/ });
    expect(t.getAttribute("aria-expanded")).toBe("true");
    expect(
      within(document.getElementById("help-sign-out-panel") as HTMLElement).getByText(/Sign out/),
    ).toBeTruthy();
    cleanup();
  });
});
