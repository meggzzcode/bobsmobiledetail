import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route as LayoutRoute } from "@/routes/manager";
import { Route as HomeRoute } from "@/routes/manager.index";
import { InquiryDetail } from "@/components/manager/InquiryDetail";
import { WebsitePricing } from "@/components/manager/WebsitePricing";
import { getOwnerQuotes, demoOwnerQuotes } from "@/features/quote/owner-quote";
import { searchLocal } from "@/features/manager/search";
import { inquirySource, resetManager, setStatus } from "@/features/manager/store";
import { resetDemoScheduling } from "@/features/scheduling/demo";
import { pricingConfig } from "@/content";
import { deriveStartingPrice } from "@/shared/pricing";
import { todayInGeorgia } from "@/shared/inquiry";

const NOW = new Date("2026-12-08T15:00:00Z");
const comp = (r: { options: { component?: unknown } }) =>
  r.options.component as () => React.ReactElement;

function renderAt(path: string, detailId = "q-1042") {
  const root = createRootRoute({ component: () => <Outlet /> });
  const layout = createRoute({
    getParentRoute: () => root,
    path: "/manager",
    component: comp(LayoutRoute),
  });
  const child = (p: string, component: () => React.ReactElement) =>
    createRoute({ getParentRoute: () => layout, path: p, component });
  const router = createRouter({
    routeTree: root.addChildren([
      layout.addChildren([
        child("/", comp(HomeRoute)),
        child("/inquiries", () => <p>Inquiries list</p>),
        child("/inquiries/detail", () => <InquiryDetail id={detailId} />),
        child("/schedule", () => <p>Schedule</p>),
        child("/more", () => <p>More</p>),
        child("/growth", () => <p>Growth</p>),
        child("/visits/$id", () => <p>Visit</p>),
        child("/inquiries/new", () => <p>New</p>),
      ]),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  resetManager();
  resetDemoScheduling();
  demoOwnerQuotes.reset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const ORDER = [
  "qd-customer",
  "qd-vehicle",
  "qd-service",
  "qd-concerns",
  "qd-preference",
  "qd-contact",
  "qd-actions",
  // supporting detail comes after the next steps
  "qd-price",
  "qd-also",
];
const present = () => ORDER.filter((t) => screen.queryByTestId(t));
const inOrder = (ids: string[]) => {
  const els = ids.map((id) => screen.getByTestId(id));
  for (let n = 1; n < els.length; n++)
    expect(els[n - 1]!.compareDocumentPosition(els[n]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
};

describe("inquiry detail layout", () => {
  it("shows sections A to I in the exact order", async () => {
    renderAt("/manager/inquiries/detail", "q-1042");
    await screen.findByTestId("qd-actions");
    expect(present()).toEqual(ORDER);
    inOrder(ORDER);
    // customer identity, reference, status
    expect(within(screen.getByTestId("qd-customer")).getByText("q-1042")).toBeInTheDocument();
    // price as the customer saw it, incl. the paid extra and travel
    const price = within(screen.getByTestId("qd-price"));
    expect(price.getByText("Pet hair removal (sample)")).toBeInTheDocument();
    expect(price.getByTestId("snapshot-total")).toHaveTextContent("$265.00");
    // preference is labelled as a preference, not an appointment
    expect(screen.getByTestId("qd-preference")).toHaveTextContent(/not an appointment/);
    // contact buttons, preferred method highlighted in the text
    expect(screen.getByTestId("contact-pref")).toHaveTextContent("Text message");
    for (const t of ["Text", "Call", "Email"])
      expect(screen.getByRole("button", { name: t })).toBeInTheDocument();
    // main actions
    expect(screen.getByTestId("prepare-quote-open")).toHaveTextContent("Prepare quote");
    expect(screen.getByTestId("arrange-appointment")).toHaveTextContent("Arrange appointment");
  });

  it("leaves out empty sections; no email means no email button; unknown stays unknown", async () => {
    renderAt("/manager/inquiries/detail", "q-1045");
    await screen.findByTestId("qd-actions");
    expect(screen.queryByRole("button", { name: "Email" })).toBeNull();
    expect(screen.getByRole("button", { name: "Text" })).toBeInTheDocument();
    expect(screen.getByTestId("qd-contact")).toHaveTextContent("No email address given");
    expect(screen.getByTestId("qd-also")).toHaveTextContent("Regular maintenance");
    expect(screen.queryByText("Another vehicle")).toBeNull();
    cleanup();
    renderAt("/manager/inquiries/detail", "q-1048"); // help me choose, nothing optional
    await screen.findByTestId("qd-actions");
    expect(screen.queryByTestId("qd-also")).toBeNull();
    expect(screen.queryByTestId("qd-preference")).toBeNull();
    expect(screen.getByTestId("snapshot-total")).toHaveTextContent("To be confirmed");
    expect(screen.getByTestId("qd-service")).toHaveTextContent("Help me choose");
  });

  it("a website estimate with an unknown travel amount is shown as to be confirmed, never $0", async () => {
    renderAt("/manager/inquiries/detail", "q-1041");
    await screen.findByTestId("qd-price");
    const price = screen.getByTestId("qd-price");
    expect(price).toHaveTextContent("To be confirmed");
    expect(price).not.toHaveTextContent("$0.00");
  });
});

describe("prepare quote, message, communicate, arrange", () => {
  it("opening a message app never records the quote; only 'I sent this quote' does; appointment prefilled", async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    renderAt("/manager/inquiries/detail", "q-1042");
    fireEvent.click(await screen.findByTestId("prepare-quote-open"));
    // the original website estimate is always visible and marked unchangeable
    expect(await screen.findByTestId("website-estimate")).toHaveTextContent("$265.00");
    // simple path: type one all-inclusive amount
    fireEvent.change(screen.getByLabelText(/Your total price/), { target: { value: "250" } });
    fireEvent.click(screen.getByTestId("save-quote"));
    const msg = (await screen.findByLabelText(/Message \(edit/)) as HTMLTextAreaElement;
    expect(msg.value).toContain("Hi Jordan");
    expect(msg.value).toContain("$250");
    expect(msg.value).toContain("Honda Pilot");
    // copy and open text message do not mark anything
    fireEvent.click(screen.getByTestId("copy-message"));
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: /Open text message/ }));
    expect((await getOwnerQuotes().get("q-1042")).quote?.status).toBe("draft");
    expect(inquirySource.get("q-1042")?.status).toBe("new");
    // an explicit owner action records it
    fireEvent.click(await screen.findByTestId("record-communicated"));
    await screen.findByTestId("quote-recorded");
    expect((await getOwnerQuotes().get("q-1042")).quote?.status).toBe("communicated");
    expect(inquirySource.get("q-1042")?.status).toBe("quoted");
    // arrange appointment from the quote: agreed amount prefilled and explained
    fireEvent.click(screen.getByTestId("arrange-from-quote"));
    const price = (await screen.findByLabelText(/Agreed price/)) as HTMLInputElement;
    expect(price.value).toBe("250");
    expect(screen.getByTestId("ap-price-note")).toHaveTextContent(/not counted as revenue/);
    // original estimate is untouched
    expect((await getOwnerQuotes().get("q-1042")).website?.totalCents).toBe(26500);
  });

  it("an unresolved mandatory component blocks completion unless an explicit amount is typed", async () => {
    renderAt("/manager/inquiries/detail", "q-1041"); // travel unknown (mileage), service known
    fireEvent.click(await screen.findByTestId("prepare-quote-open"));
    await screen.findByTestId("prepare-quote");
    fireEvent.click(screen.getByText(/Break the price down/));
    expect(screen.getByTestId("incomplete-help")).toHaveTextContent(/never counted as \$0/);
    fireEvent.click(screen.getByTestId("save-quote"));
    await screen.findByText("Saved for later.");
    // a draft with an unknown component cannot be told to the customer
    expect(screen.queryByTestId("quote-message")).toBeNull();
    const q = await getOwnerQuotes().get("q-1041");
    expect(q.quote?.finalCents).toBeNull();
    expect(q.quote?.computed.unknown).toContain("travel");
  });
});

describe("Home counts", () => {
  it("each Home count equals its filtered list, and the labels say what they mean", async () => {
    renderAt("/manager");
    await screen.findByTestId("new-count");
    const today = todayInGeorgia();
    const list = (filter: "new" | "follow-up" | "due") =>
      searchLocal(inquirySource.list(), { q: "", filter, kind: "all", today }, 100, 0).total;
    await waitFor(() =>
      expect(screen.getByTestId("new-count")).toHaveTextContent(String(list("new"))),
    );
    expect(screen.getByTestId("needs-response-count")).toHaveTextContent(String(list("follow-up")));
    expect(screen.getByTestId("followup-count")).toHaveTextContent(String(list("due")));
    const counts = screen.getByTestId("home-counts");
    expect(counts).toHaveTextContent("Needs a response");
    expect(counts).toHaveTextContent("Follow-ups due");
    // the overlap is explained: Needs a response excludes New; a due follow-up can be either
    expect(screen.getByTestId("counts-note")).toHaveTextContent(/does not include New/);
    // each number is a link to its own list
    for (const [name, filter] of [
      [/^New: /, "new"],
      [/^Needs a response: /, "follow-up"],
      [/^Follow-ups due: /, "due"],
    ] as const)
      expect(within(counts).getByRole("link", { name })).toHaveAttribute(
        "href",
        expect.stringContaining(`filter=${filter}`),
      );
    // the sample data really has due follow-ups (q-1046 follow-up Dec 5) so the number is not trivially 0
    expect(list("due")).toBeGreaterThan(0);
  });
});

describe("Website pricing guidance", () => {
  it("links to the three CMS collections and shows derived starting prices read-only", () => {
    const opened: string[] = [];
    render(<WebsitePricing openDemo={(t) => opened.push(t)} />);
    for (const t of ["Services & Prices", "Optional Extras", "Travel Policy"])
      fireEvent.click(screen.getByRole("button", { name: new RegExp(t.replace("&", "&")) }));
    expect(opened).toEqual(["Services & Prices", "Optional Extras", "Travel Policy"]);
    const rows = within(screen.getByTestId("starting-prices")).getAllByTestId("starting-price");
    const shown = pricingConfig.services.filter((s) => s.visible);
    expect(rows).toHaveLength(shown.length);
    shown.forEach((s, n) => {
      const d = deriveStartingPrice(s);
      if (d) expect(rows[n]).toHaveTextContent(/Starting at \$/);
      else expect(rows[n]).toHaveTextContent("Price to be confirmed");
    });
    expect(screen.getByTestId("travel-summary")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull(); // information only: no pricing editor
  });
});

describe("inquiry detail is organised around the next action for its status", () => {
  const detail = async (id: string) => {
    renderAt("/manager/inquiries/detail", id);
    await screen.findByTestId("qd-actions");
  };
  it("NEW: contact, Prepare quote is the principal action, Arrange appointment follows; no six status buttons", async () => {
    await detail("q-1042");
    const actions = within(screen.getByTestId("qd-actions"));
    expect(actions.getAllByRole("button").map((b) => b.textContent?.trim())).toEqual([
      "Prepare quote",
      "Arrange appointment",
    ]);
    expect(screen.getByTestId("change-status")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Status" })).toBeNull();
    // progressive disclosure: nothing empty is expanded
    expect(screen.queryByRole("textbox", { name: "Private notes" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add private note" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add follow-up" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add referral" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Follow up on")).toBeNull(); // the date field only opens on request
    fireEvent.click(screen.getByRole("button", { name: "Add private note" }));
    expect(screen.getByRole("textbox", { name: "Private notes" })).toBeInTheDocument();
  });

  it("QUOTE PROVIDED without a saved quote: Prepare quote, then Arrange appointment", async () => {
    await detail("q-1039");
    const names = within(screen.getByTestId("qd-actions"))
      .getAllByRole("button")
      .map((b) => b.textContent?.trim());
    expect(names).toEqual(["Prepare quote", "Arrange appointment"]); // no saved quote in the demo yet
  });

  it("COMPLETED does not look new: no Prepare quote, shows the completed service, offers another appointment", async () => {
    await detail("q-1033");
    const actions = within(screen.getByTestId("qd-actions"));
    expect(actions.queryByText(/Prepare quote/)).toBeNull();
    expect(
      actions.getByRole("button", { name: /Arrange another appointment/ }),
    ).toBeInTheDocument();
    expect(screen.getByText("Completed service")).toBeInTheDocument();
    expect(screen.getByText("Completed")).toBeInTheDocument();
  });

  it("CLOSED: history, and a deliberate Reopen that asks first", async () => {
    setStatus("q-1042", "closed");
    await detail("q-1042");
    const actions = within(screen.getByTestId("qd-actions"));
    expect(actions.queryByText(/Prepare quote/)).toBeNull();
    fireEvent.click(actions.getByTestId("reopen"));
    expect(inquirySource.get("q-1042")!.status).toBe("closed"); // not yet
    fireEvent.click(screen.getByTestId("reopen-confirm"));
    await waitFor(() => expect(inquirySource.get("q-1042")!.status).toBe("contacted"));
  });

  it("Change status keeps every status available and does not need a pipeline", async () => {
    await detail("q-1042");
    fireEvent.click(screen.getByTestId("change-status"));
    const group = within(await screen.findByRole("group", { name: "Status" }));
    expect(group.getAllByRole("button").map((b) => b.textContent?.replace("Current", ""))).toEqual([
      "New",
      "Contacted",
      "Quote provided",
      "Appointment agreed",
      "Completed",
      "Closed",
    ]);
    fireEvent.click(group.getByRole("button", { name: "Appointment agreed" })); // skipping steps is fine
    await waitFor(() => expect(inquirySource.get("q-1042")!.status).toBe("agreed"));
  });

  it("delete lives under Manage this record and explains what goes with it", async () => {
    await detail("q-1042");
    const manage = screen.getByTestId("manage-record");
    expect(manage).not.toHaveAttribute("open");
    fireEvent.click(screen.getByRole("button", { name: /Delete this inquiry/ }));
    expect(screen.getByText(/every appointment on this record/)).toBeInTheDocument();
    expect(screen.getByText(/Kept: any partner that referred them/)).toBeInTheDocument();
  });
});
