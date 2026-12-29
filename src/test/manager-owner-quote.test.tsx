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
import { StartingPrices, TravelNow } from "@/components/manager/WebsitePricing";
import { getOwnerQuotes, demoOwnerQuotes } from "@/features/quote/owner-quote";
import { searchLocal } from "@/features/manager/search";
import { inquirySource, resetManager, setStatus } from "@/features/manager/store";
import { resetDemoScheduling } from "@/features/scheduling/demo";
import { getOwnerScheduling } from "@/features/scheduling";
import { pricingConfig } from "@/content";
import { deriveStartingPrice } from "@/shared/pricing";
import { todayInGeorgia } from "@/shared/inquiry";

// These cases are about a ZIP with no known distance.
vi.mock("@/content/zip-miles.json", () => ({ default: {} }));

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
  "qd-summary", // vehicle, where, service, website estimate, extras, concerns, timing, preferred contact
  "qd-contact",
  "qd-actions",
  // supporting detail comes after the next steps
  "qd-more",
  "qd-preference",
  "qd-price",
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
  it("shows the compact summary, contact and next steps in the exact order", async () => {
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
    // the summary carries the working facts; the preference note says it is not an appointment
    const summary = within(screen.getByTestId("qd-summary"));
    for (const row of ["vehicle", "where", "service", "estimate", "extras", "concerns", "timing"])
      expect(summary.getByTestId(`qd-row-${row}`)).toBeInTheDocument();
    expect(summary.getByTestId("qd-row-estimate")).toHaveTextContent("$265.00");
    expect(screen.getByTestId("qd-preference")).toHaveTextContent(/not an appointment/);
    // contact buttons, preferred method highlighted in the text
    expect(screen.getByTestId("contact-pref")).toHaveTextContent(/Prefers text message/);
    for (const t of ["Text", "Call", "Email"])
      expect(screen.getByRole("button", { name: new RegExp(`^${t}`) })).toBeInTheDocument();
    // main actions
    expect(screen.getByTestId("prepare-quote-open")).toHaveTextContent("Prepare quote");
    expect(screen.getByTestId("arrange-appointment")).toHaveTextContent("Arrange appointment");
  });

  it("leaves out empty sections; no email means no email button; unknown stays unknown", async () => {
    renderAt("/manager/inquiries/detail", "q-1045");
    await screen.findByTestId("qd-actions");
    expect(screen.queryByRole("button", { name: "Email" })).toBeNull();
    expect(screen.getByRole("button", { name: /^Text/ })).toBeInTheDocument();
    expect(screen.getByTestId("qd-row-contact")).toHaveTextContent("No email address given");
    expect(screen.getByTestId("qd-row-also")).toHaveTextContent("Regular maintenance");
    expect(screen.queryByText("Another vehicle")).toBeNull();
    cleanup();
    renderAt("/manager/inquiries/detail", "q-1048"); // help me choose, nothing optional
    await screen.findByTestId("qd-actions");
    expect(screen.queryByText(/Also interested in/)).toBeNull();
    expect(screen.queryByTestId("qd-preference")).toBeNull();
    expect(screen.getByTestId("snapshot-total")).toHaveTextContent("To be confirmed");
    expect(screen.getByTestId("qd-row-service")).toHaveTextContent("Help me choose");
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
  it("opening a message app never records the quote; only “I gave the customer this price” does; appointment prefilled", async () => {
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

  it("an all-inclusive amount typed over an itemized total never sits beside a contradicting breakdown", async () => {
    renderAt("/manager/inquiries/detail", "q-1042");
    fireEvent.click(await screen.findByTestId("prepare-quote-open"));
    await screen.findByTestId("prepare-quote");
    fireEvent.click(screen.getByText(/Break the price down/));
    const itemized = screen.getByTestId("itemized-total").textContent ?? "";
    expect(itemized).toMatch(/^Itemized total: \$/);
    // overriding with a different all-inclusive price: the line says both numbers and which one the customer hears
    fireEvent.change(screen.getByLabelText(/Your total price/), { target: { value: "199" } });
    const text = screen.getByTestId("itemized-total").textContent ?? "";
    expect(text).toMatch(/These items add up to \$[\d.,]+, but you are charging \$199\.00/);
    expect(text).toMatch(/The customer is told \$199\.00/);
    // the same amount again reads as the plain total; no itemization is needed for a valid price
    fireEvent.change(screen.getByLabelText(/Your total price/), { target: { value: "" } });
    expect(screen.getByTestId("itemized-total").textContent).toMatch(/^Itemized total: \$/);
    fireEvent.change(screen.getByLabelText(/Your total price/), { target: { value: "199" } });
    fireEvent.click(screen.getByTestId("save-quote"));
    const msg = (await screen.findByLabelText(/Message \(edit/)) as HTMLTextAreaElement;
    expect(msg.value).toContain("$199");
    const saved = (await getOwnerQuotes().get("q-1042")).quote;
    expect(saved?.finalCents).toBe(19900);
    expect(saved?.finalExplicit).toBe(true);
    expect(saved?.status).toBe("draft"); // saving a price never records that it was told
  });
});

describe("Website pricing guidance", () => {
  it("shows derived starting prices and the travel summary read-only", () => {
    render(
      <>
        <StartingPrices />
        <TravelNow />
      </>,
    );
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

  it("QUOTE PROVIDED without a saved quote: Arrange appointment first, and the missing price is stated and recordable", async () => {
    await detail("q-1039");
    const names = within(screen.getByTestId("qd-actions"))
      .getAllByRole("button")
      .map((b) => b.textContent?.trim());
    expect(names).toEqual(["Arrange appointment", "Prepare quote"]); // no saved quote in the demo yet
    // the badge never sits beside "No quote yet": it says the price is not recorded and offers to record it
    expect(screen.queryByText(/No quote yet/)).toBeNull();
    expect(screen.getByTestId("record-given-open")).toHaveTextContent(/Price not recorded/);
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
    // skipping steps is fine, but "Quote provided" asks for the price that was given: nothing is guessed
    expect(screen.getByTestId("status-hint-quoted")).toHaveTextContent(/price you gave/i);
    fireEvent.click(group.getByRole("button", { name: "Quote provided" }));
    expect(await screen.findByRole("dialog", { name: "Record the price you gave" })).toBeVisible();
    expect(inquirySource.get("q-1042")!.status).toBe("new"); // unchanged until a price is recorded
  });

  it("recording a quote given by phone saves the typed price, marks it provided, and invents nothing", async () => {
    await detail("q-1042");
    fireEvent.click(screen.getByTestId("change-status"));
    fireEvent.click(await screen.findByRole("button", { name: "Quote provided" }));
    const field = (await screen.findByLabelText(/Price you gave the customer/)) as HTMLInputElement;
    expect(field.value).toBe(""); // not taken from the $265 website estimate
    fireEvent.click(screen.getByTestId("record-given-submit"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Enter the price you gave/);
    expect(inquirySource.get("q-1042")!.status).toBe("new");
    fireEvent.change(field, { target: { value: "240" } });
    fireEvent.click(screen.getByTestId("record-given-submit"));
    await waitFor(() => expect(inquirySource.get("q-1042")!.status).toBe("quoted"));
    const q = (await getOwnerQuotes().get("q-1042")).quote;
    expect(q?.status).toBe("communicated");
    expect(q?.finalCents).toBe(24000);
    expect(q?.finalExplicit).toBe(true);
    // the original website estimate is untouched
    expect((await getOwnerQuotes().get("q-1042")).website?.totalCents).toBe(26500);
    await waitFor(() =>
      expect(screen.getByTestId("quote-state")).toHaveTextContent("Quote provided: $240.00"),
    );
    expect(screen.queryByTestId("record-given-open")).toBeNull();
  });

  it("a saved draft is not 'provided', and the badge never claims a quote that was not recorded", async () => {
    await detail("q-1042");
    fireEvent.click(screen.getByTestId("prepare-quote-open"));
    fireEvent.change(await screen.findByLabelText(/Your total price/), {
      target: { value: "250" },
    });
    fireEvent.click(screen.getByTestId("save-quote"));
    await screen.findByTestId("quote-message");
    expect(inquirySource.get("q-1042")!.status).toBe("new");
    expect((await getOwnerQuotes().get("q-1042")).quote?.status).toBe("draft");
    // the next-step block offers contact, topics and a suggested message that is tucked away
    expect(
      within(screen.getByTestId("qm-contact")).getByRole("button", { name: /Text/ }),
    ).toBeVisible();
    expect(screen.getByTestId("qm-topics")).toHaveTextContent(/Service/);
    expect(screen.getByTestId("qm-suggested")).not.toHaveAttribute("open");
    // wording covers a price given by phone or in person
    expect(screen.getByTestId("record-communicated")).toHaveTextContent(
      "I gave the customer this price",
    );
  });

  it("Appointment agreed with no appointment opens Arrange appointment and changes nothing until it is saved", async () => {
    await detail("q-1042");
    fireEvent.click(screen.getByTestId("change-status"));
    const group = within(await screen.findByRole("group", { name: "Status" }));
    expect(screen.getByTestId("status-hint-agreed")).toHaveTextContent(/no appointment yet/i);
    fireEvent.click(group.getByRole("button", { name: "Appointment agreed" }));
    // the existing appointment form opens, prefilled from the inquiry; the record is NOT marked agreed yet
    expect(await screen.findByRole("dialog", { name: "Add appointment" })).toBeInTheDocument();
    expect(inquirySource.get("q-1042")!.status).toBe("new");
    expect((await screen.findAllByText(/Jordan \(sample\)/)).length).toBeGreaterThan(0);
  });

  it("Completed with an appointment opens Complete job; Closed and moving back are blocked while it exists", async () => {
    const o = getOwnerScheduling();
    const a = await o.createPrivate({
      idempotencyKey: "k-status-1",
      inquiryId: "q-1042",
      localDate: "2026-12-22",
      startTime: "10:00",
      durationMin: 120,
      vehicle: "SUV",
      service: "Interior Refresh",
    } as never);
    expect(a.status).toBe("confirmed");
    await detail("q-1042");
    await waitFor(() => expect(inquirySource.get("q-1042")!.status).toBe("agreed"));
    fireEvent.click(screen.getByTestId("change-status"));
    const group = within(await screen.findByRole("group", { name: "Status" }));
    expect(group.getByRole("button", { name: "Closed" })).toBeDisabled();
    expect(group.getByRole("button", { name: "Contacted" })).toBeDisabled();
    expect(screen.getByTestId("status-hint-contacted")).toHaveTextContent(/Cancel the appointment/);
    fireEvent.click(group.getByRole("button", { name: "Completed" }));
    expect(await screen.findByRole("dialog", { name: "Complete job" })).toBeInTheDocument();
    expect(inquirySource.get("q-1042")!.status).toBe("agreed"); // only Save job completes it
  });

  it("an older agreed record with no appointment says so and offers to arrange one (nothing is invented)", async () => {
    setStatus("q-1042", "agreed");
    await detail("q-1042");
    expect(await screen.findByTestId("no-appointment")).toHaveTextContent(
      /no appointment on your schedule/i,
    );
    expect(
      within(screen.getByTestId("qd-actions")).getByTestId("arrange-appointment"),
    ).toHaveTextContent("Arrange appointment");
    expect(screen.queryByTestId("view-appointment")).toBeNull();
  });

  it("canceling the last appointment takes Appointment agreed back to a true status (demo twin of the Worker)", async () => {
    const o = getOwnerScheduling();
    const a = await o.createPrivate({
      idempotencyKey: "k-status-2",
      inquiryId: "q-1042",
      localDate: "2026-12-22",
      startTime: "10:00",
      durationMin: 120,
      vehicle: "SUV",
      service: "Interior Refresh",
    } as never);
    expect(inquirySource.get("q-1042")!.status).toBe("agreed");
    await o.cancelAppointment(a.id);
    expect(inquirySource.get("q-1042")!.status).toBe("contacted");
  });

  it("delete is one small link, and explains what goes with it", async () => {
    await detail("q-1042");
    expect(screen.queryByText("Manage this record")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Delete this inquiry/ }));
    expect(screen.getByText(/every appointment on this record/)).toBeInTheDocument();
    expect(screen.getByText(/Kept: any partner that referred them/)).toBeInTheDocument();
  });
});
