import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { demoCards } from "@/features/opportunities/demo";
import { HELP_CATEGORIES } from "@/features/manager/help-content";
import { freezeClock, unfreezeClock } from "./growth-helpers";
import { renderOnBody as renderAt } from "./opportunities-helpers";

beforeEach(() => freezeClock());
afterEach(() => unfreezeClock());

const cardFor = async (name: string) => {
  const cards = await screen.findAllByTestId("opportunity-card");
  const c = cards.find((x) => within(x).queryByText(name));
  if (!c) throw new Error(`no card for ${name}`);
  return c;
};

async function openDetail(name: string) {
  const c = await cardFor(name);
  fireEvent.click(within(c).getByRole("link", { name: /View customer/ }));
  return screen.findByTestId("opportunity-detail");
}

// Grow is hidden from the owner for now; these check the kept feature still works when shown.
vi.mock("@/config/manager", () => ({ SHOW_GROWTH: true, SHOW_VISITS: true }));

describe("Customer opportunities page", () => {
  it("shows the heading, description, only meaningful chips and the sample customers", async () => {
    await renderAt("/manager/opportunities/");
    await screen.findByRole("heading", { level: 1, name: "Customer opportunities" });
    expect(
      screen.getByText(
        "Find your next job through customers and businesses that already know you.",
      ),
    ).toBeInTheDocument();
    const cards = await screen.findAllByTestId("opportunity-card");
    expect(cards.length).toBeGreaterThanOrEqual(5);
    const nav = screen.getByRole("navigation", { name: "Filter opportunities" });
    expect(within(nav).getByRole("link", { name: /^All/ })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: /Returning customers/ })).toBeInTheDocument();
    // a count is shown only when it is above zero
    for (const el of within(nav).queryAllByTestId(/chip-count-/))
      expect(el.textContent).not.toBe("0");
    // hidden, snoozed and outreach-restricted sample customers never appear
    expect(screen.queryByText("Quinn Exampleton")).toBeNull();
    expect(screen.queryByText("Sky Fakename")).toBeNull();
    expect(screen.queryByText("Reese Nevermind")).toBeNull();
  });

  it("a card has the reason, last service and only the contact methods that exist", async () => {
    await renderAt("/manager/opportunities/");
    const riley = await cardFor("Riley Sample");
    expect(within(riley).getByText(/Last service 94 days ago/)).toBeInTheDocument();
    expect(within(riley).getByText(/Full detail/)).toBeInTheDocument();
    expect(within(riley).getByRole("button", { name: "Text Riley Sample" })).toBeInTheDocument();
    expect(within(riley).queryByRole("button", { name: /^Email/ })).toBeNull();
    expect(
      within(riley).getByRole("button", { name: "More actions for Riley Sample" }),
    ).toBeInTheDocument();
    // email-only customer: no Call/Text, and the owner's communicated quote price is shown
    const casey = await cardFor("Casey Demoson");
    expect(within(casey).getByRole("button", { name: "Email Casey Demoson" })).toBeInTheDocument();
    expect(within(casey).queryByRole("button", { name: /^(Call|Text)/ })).toBeNull();
    expect(within(casey).getByText(/Your quote/)).toBeInTheDocument();
  });

  it("multi-reason customers are one card with the other reason as a short line", async () => {
    await renderAt("/manager/opportunities/");
    const drew = await cardFor("Drew Samplewood");
    expect(within(drew).getByText(/Also:/)).toBeInTheDocument();
    expect(screen.getAllByText("Drew Samplewood")).toHaveLength(1);
  });

  it("opening Text or Call records nothing; only Mark as reached out does, after a confirm", async () => {
    await renderAt("/manager/opportunities/");
    const before = demoCards().length;
    const riley = await cardFor("Riley Sample");
    fireEvent.click(within(riley).getByRole("button", { name: "Text Riley Sample" }));
    expect(await screen.findByText("Demonstration preview")).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByText("Demonstration preview")).toBeNull());
    expect(demoCards()).toHaveLength(before);
    await openDetail("Riley Sample");
    fireEvent.click(screen.getByRole("button", { name: "Mark as reached out" }));
    const sheet = await screen.findByTestId("action-reached");
    expect(demoCards()).toHaveLength(before); // choosing is not confirming
    fireEvent.click(within(sheet).getByRole("button", { name: "Yes, I reached out" }));
    await waitFor(() => expect(demoCards()).toHaveLength(before - 1));
    expect(await screen.findByTestId("opportunity-outcome")).toHaveTextContent(
      "Marked as reached out: Riley Sample",
    );
    expect(screen.queryByText("Riley Sample", { selector: "h2" })).toBeNull();
  });

  it("Remind me later hides the customer and never accepts a date in the past", async () => {
    await renderAt("/manager/opportunities/");
    const before = demoCards().length;
    await openDetail("Morgan Example");
    fireEvent.click(screen.getByRole("button", { name: "Remind me later" }));
    const sheet = await screen.findByTestId("action-snooze");
    fireEvent.click(within(sheet).getByRole("button", { name: /Choose a date/ }));
    fireEvent.change(within(sheet).getByLabelText(/Date \(Georgia time\)/), {
      target: { value: "2026-12-01" },
    });
    fireEvent.click(within(sheet).getByRole("button", { name: "Remind me later" }));
    expect(await within(sheet).findByRole("alert")).toHaveTextContent("Choose a day after today.");
    expect(demoCards()).toHaveLength(before);
    fireEvent.click(within(sheet).getByRole("button", { name: /In 7 days/ }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Remind me later" }));
    await waitFor(() => expect(demoCards()).toHaveLength(before - 1));
  });

  it("Dismiss removes it, and Do not suggest promotional contact can be undone right away", async () => {
    await renderAt("/manager/opportunities/");
    const before = demoCards().length;
    await openDetail("Taylor Placeholder");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    fireEvent.click(
      within(await screen.findByTestId("action-dismiss")).getByRole("button", { name: "Dismiss" }),
    );
    await waitFor(() => expect(demoCards()).toHaveLength(before - 1));

    await openDetail("Avery Testwell");
    fireEvent.click(screen.getByText("More options"));
    fireEvent.click(screen.getByRole("button", { name: "Do not suggest promotional contact" }));
    const sheet = await screen.findByTestId("action-restrict");
    fireEvent.click(
      within(sheet).getByRole("button", { name: "Do not suggest promotional contact" }),
    );
    await waitFor(() => expect(demoCards()).toHaveLength(before - 2));
    const out = await screen.findByTestId("opportunity-outcome");
    expect(out).toHaveTextContent(/no longer be suggested/);
    fireEvent.click(within(out).getByRole("button", { name: "Allow suggestions again" }));
    await waitFor(() => expect(demoCards()).toHaveLength(before - 1));
  });

  it("the detail has the customer, why, previous work, topics, notes and the actions", async () => {
    await renderAt("/manager/opportunities/");
    const d = await openDetail("Casey Demoson");
    for (const h of [
      "Customer",
      "Why this is an opportunity",
      "Previous work",
      "Things to discuss",
      "Relevant notes",
    ])
      expect(within(d).getByRole("heading", { name: h })).toBeInTheDocument();
    expect(within(d).getByText(/asked about ceramic coating/)).toBeInTheDocument();
    for (const b of ["Mark as reached out", "Remind me later", "Dismiss", "Arrange appointment"])
      expect(within(d).getByRole("button", { name: b })).toBeInTheDocument();
    expect(within(d).getByText("View existing record")).toBeInTheDocument();
  });

  it("settings: the choices, switches, defaults and the plain explanation", async () => {
    await renderAt("/manager/opportunities/?panel=settings");
    const panel = await screen.findByTestId("opportunity-settings");
    expect(panel).toHaveTextContent(/control when opportunities appear/);
    expect(panel).toHaveTextContent(/do not control when messages are sent/);
    const returning = within(panel).getByLabelText(/Returning customers: days/);
    fireEvent.change(returning, { target: { value: "30" } });
    await waitFor(() => expect((returning as HTMLSelectElement).value).toBe("30"));
    fireEvent.click(within(panel).getByRole("button", { name: "Restore defaults" }));
    await waitFor(() => expect((returning as HTMLSelectElement).value).toBe("90"));
    expect(within(panel).getAllByRole("switch")).toHaveLength(7);
  });

  it("with every kind switched off the empty state shows and offers the three links", async () => {
    await renderAt("/manager/opportunities/?panel=settings");
    const panel = await screen.findByTestId("opportunity-settings");
    for (const sw of within(panel).getAllByRole("switch")) fireEvent.click(sw);
    const empty = await screen.findByTestId("opportunities-empty");
    expect(empty).toHaveTextContent("No customer opportunities right now.");
    expect(empty).toHaveTextContent(
      "As you complete jobs and give prices, relevant opportunities will appear here.",
    );
    for (const l of ["Add customer", "View inquiries", "Find new partners"])
      expect(within(empty).getByRole("link", { name: l })).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: "Restore defaults" }));
  });
});

describe("Integration with Grow My Business and Home", () => {
  it("Grow lists Customer opportunities first, with a count, and keeps the decision alert", async () => {
    await renderAt("/manager/growth/");
    const entry = await screen.findByTestId("growth-opportunities");
    expect(entry).toHaveTextContent(/\d+ customer opportunit/);
    const order = ["growth-opportunities", "growth-partnerships", "growth-find", "growth-promote"];
    const all = order.map((t) => screen.getByTestId(t));
    for (let i = 1; i < all.length; i++)
      expect(
        all[i - 1]!.compareDocumentPosition(all[i]!) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    expect(await screen.findByTestId("growth-attention")).toBeInTheDocument();
  });

  it("My partnerships links a previous partner to its customer opportunity", async () => {
    await renderAt("/manager/growth/?section=partnerships");
    const link = await screen.findByTestId("partner-opportunity");
    expect(link).toHaveTextContent(/Customer opportunity: Last community visit \d+ days ago/);
    expect(link.getAttribute("href")).toContain("/manager/opportunities");
  });

  it("Home adds the count to the one compact Grow entry; the community decision stays in Needs your attention", async () => {
    await renderAt("/manager/");
    const card = await screen.findByTestId("home-growth");
    await waitFor(() => expect(card).toHaveTextContent(/\d+ customer opportunit/));
    expect(card).not.toHaveTextContent(/decision/);
    expect(
      within(await screen.findByTestId("home-attention")).getByText(/requests? waiting/),
    ).toBeVisible();
  });

  it("Help explains it with the real button names", () => {
    const t = HELP_CATEGORIES.flatMap((c) => c.topics).filter((x) => x.id.startsWith("opportunit"));
    expect(t.length).toBeGreaterThanOrEqual(2);
    const text = t.map((x) => [...(x.body ?? []), ...(x.steps ?? [])].join(" ")).join(" ");
    expect(text).toContain("Mark as reached out");
    expect(text).not.toMatch(/\$\d/);
  });
});
