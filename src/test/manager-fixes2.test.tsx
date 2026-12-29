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
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route as LayoutRoute } from "@/routes/manager";
import { Route as HomeRoute } from "@/routes/manager.index";
import { Route as ScheduleRoute } from "@/routes/manager.schedule";
import { Route as WebsiteRoute } from "@/routes/manager.website";
import { AddRecordForm } from "@/components/manager/AddRecordForm";
import { InquiryDetail } from "@/components/manager/InquiryDetail";
import { distinctReasons } from "@/components/opportunities/OpportunityDetail";
import { defaultStartFor } from "@/components/manager/schedule/AppointmentForm";
import { finishedLine } from "@/components/manager/schedule/CustomerAppointments";
import { getOwnerScheduling } from "@/features/scheduling";
import { resetDemoScheduling } from "@/features/scheduling/demo";
import { searchLocal } from "@/features/manager/search";
import { estimateSentence } from "@/features/manager/quote-display";
import { SAMPLE_INQUIRIES } from "@/features/manager/sample-inquiries";
import { inquirySource, resetManager, setStatus } from "@/features/manager/store";
import { FILTERS, HIDDEN_FILTERS, STATUS_LABELS } from "@/features/manager/types";
import { demoOwnerQuotes } from "@/features/quote/owner-quote";

vi.mock("@/config/manager", () => ({ SHOW_GROWTH: false, SHOW_VISITS: true }));

// Tuesday, December 8, 2026, 10:00 AM in Georgia.
const NOW = new Date("2026-12-08T15:00:00Z");
const TODAY = "2026-12-08";

const comp = (r: { options: { component?: unknown } }) =>
  r.options.component as () => React.ReactElement;
const stub = (label: string) => () => <p>{label}</p>;

function renderManager(path: string, node?: React.ReactElement) {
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
        child("/schedule", comp(ScheduleRoute)),
        child("/website", comp(WebsiteRoute)),
        child("/inquiries", stub("Inquiries list")),
        child("/inquiries/new", () => node ?? <p>New</p>),
        child("/inquiries/$id", () => node ?? <p>Detail</p>),
        child("/growth", stub("Growth")),
        child("/visits/$id", stub("Visit")),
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

function renderDetail(id: string) {
  return renderManager(`/manager/inquiries/${id}`, <InquiryDetail id={id} />);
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

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const arranged = () =>
  searchLocal(inquirySource.list(), { q: "", filter: "arranged", kind: "all", today: TODAY });

describe("N-01 status, filter and schedule agree", () => {
  it("the Appointment agreed filter lists exactly the customers with a confirmed appointment", async () => {
    const s = await getOwnerScheduling().getSchedule(TODAY, "2026-12-31");
    // Private appointments plus residents booked into confirmed community visits.
    const visits = await getOwnerScheduling().listVisits();
    const withAppt = new Set(
      [...s.appointments, ...visits.flatMap((v) => v.appointments)]
        .filter((a) => a.status === "confirmed" && a.kind !== "block" && a.inquiryId)
        .map((a) => a.inquiryId!),
    );
    expect(withAppt.size).toBeGreaterThanOrEqual(5);
    const listed = new Set(arranged().inquiries.map((i) => i.id));
    expect(listed).toEqual(withAppt);
    expect(arranged().counts.arranged).toBe(withAppt.size);
    for (const i of arranged().inquiries) expect(i.status).toBe("agreed");
  });

  it("badge and filter use the same words", () => {
    expect([...FILTERS, ...HIDDEN_FILTERS].find((f) => f.id === "arranged")!.label).toBe(
      STATUS_LABELS.agreed,
    );
  });

  it("saving an appointment for an existing customer (the one function every entry point uses) moves them to agreed and into the filter", async () => {
    expect(inquirySource.get("q-1042")!.status).not.toBe("agreed");
    const before = arranged().total;
    await getOwnerScheduling().createPrivate({
      inquiryId: "q-1042",
      localDate: "2026-12-15",
      startTime: "10:00",
      endTime: "12:00",
      service: "Full Detail",
      vehicle: "",
      idempotencyKey: "n01-a",
    });
    expect(inquirySource.get("q-1042")!.status).toBe("agreed");
    expect(arranged().total).toBe(before + 1);
    expect(arranged().inquiries.map((i) => i.id)).toContain("q-1042");
  });

  it("a record with a confirmed appointment opens it as the primary action, even if its label is stale", async () => {
    await getOwnerScheduling().createPrivate({
      inquiryId: "q-1042",
      localDate: "2026-12-15",
      startTime: "10:00",
      endTime: "12:00",
      service: "Full Detail",
      vehicle: "",
      idempotencyKey: "n01-b",
    });
    setStatus("q-1042", "contacted"); // stale label from before the appointment existed
    renderDetail("q-1042");
    const open = await screen.findByTestId("view-appointment", {}, { timeout: 8000 });
    expect(open).toHaveTextContent("Open appointment");
    expect(screen.queryByTestId("prepare-quote-open")).toBeNull();
    expect(screen.getByTestId("arrange-appointment")).toHaveTextContent(
      "Arrange another appointment",
    );
  });
});

describe("N-02 nothing important is cut off", () => {
  it("Timing wraps, the phone never breaks, the email has its own line (no clamps)", async () => {
    renderDetail("q-1042");
    const timing = await screen.findByTestId("qd-timing");
    expect(timing.className).not.toMatch(/truncate|line-clamp|text-ellipsis/);
    expect(timing.closest("dd")!.className).not.toMatch(/truncate|line-clamp/);
    const phone = screen.getByTestId("contact-phone");
    expect(phone.className).toContain("whitespace-nowrap");
    const email = screen.getByTestId("contact-email");
    expect(email.className).toContain("block");
    expect(email.className).toContain("overflow-wrap:anywhere");
    expect(email.className).not.toContain("break-all");
  });

  it("the Home attention rows and the collapsed summaries wrap instead of ending in an ellipsis", async () => {
    renderManager("/manager");
    const attention = await screen.findByTestId("home-attention");
    await within(attention).findByText(/requests waiting/);
    expect(
      attention.querySelectorAll(".truncate,[class*='line-clamp'],[class*='text-ellipsis']"),
    ).toHaveLength(0);
    const search = (await screen.findByLabelText("Find a customer")) as HTMLInputElement;
    expect(search.placeholder.length).toBeLessThanOrEqual(24);
  });

  it("the collapsed summaries on the record wrap too", () => {
    const src = readFileSync("src/components/manager/InquiryDetail.tsx", "utf8");
    expect(src).not.toMatch(/min-w-0 truncate text-sm font-normal/);
  });
});

describe("N-03 Home order and quick actions", () => {
  it("keeps one Add button, after the counts and next job, offering appointment or customer", async () => {
    renderManager("/manager");
    const quick = await screen.findByTestId("home-quick");
    const attention = screen.getByTestId("home-attention");
    const today = screen.getByTestId("home-today");
    const follows = (a: Element, b: Element) =>
      !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(attention, today)).toBe(true);
    expect(follows(today, quick)).toBe(true);
    expect(within(quick).queryByRole("link")).toBeNull();
    fireEvent.click(within(quick).getByRole("button", { name: "Add" }));
    expect(within(quick).getByRole("button", { name: "Appointment" })).toBeInTheDocument();
    expect(within(quick).getByRole("link", { name: "Customer" })).toBeInTheDocument();
  });

  it("lists past jobs still awaiting Complete BEFORE Next", async () => {
    vi.setSystemTime(new Date("2026-12-08T17:00:00Z")); // 12:00: Jamie (9-11) is over, Taylor (1:30) is next
    resetDemoScheduling();
    renderManager("/manager");
    const awaiting = await screen.findByRole("region", { name: "Still to complete" });
    const next = await screen.findByTestId("home-next");
    expect(awaiting).toHaveTextContent("Jamie Sample");
    expect(
      within(awaiting).getByRole("button", { name: /Complete job: Jamie Sample/ }),
    ).toBeVisible();
    expect(awaiting.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(next).toHaveTextContent("Taylor Sample");
    // counts stay accurate: one awaiting, and Jamie is not repeated under "Earlier today"
    expect(within(awaiting).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.queryByRole("region", { name: "Earlier today" })).toBeNull();
  });

  it("never shows tomorrow's card under a NEXT marker beside 'Nothing left today'", async () => {
    vi.setSystemTime(new Date("2026-12-09T02:00:00Z")); // 9 PM: everything today is over
    resetDemoScheduling();
    renderManager("/manager");
    const tomorrow = await screen.findByTestId("home-tomorrow");
    expect(within(tomorrow).getByRole("heading", { name: "Tomorrow" })).toBeInTheDocument();
    expect(within(tomorrow).getByText(/Sam Sample/)).toBeInTheDocument();
    expect(screen.queryByTestId("home-next")).toBeNull();
    expect(screen.queryByText("Next")).toBeNull();
    // unfinished jobs are listed above, so the line must not claim nothing is left
    expect(screen.queryByText("Nothing left today.")).toBeNull();
    expect(screen.getByText("Nothing else is scheduled today.")).toBeInTheDocument();
    const awaiting = screen.getByRole("region", { name: "Still to complete" });
    expect(within(awaiting).getAllByRole("listitem")).toHaveLength(2); // Jamie and Taylor
    expect(
      awaiting.compareDocumentPosition(tomorrow) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe("N-06 focus never falls back to the page body", () => {
  it("returns to 'Open my website editor' after Escape on the demo dialog", async () => {
    renderManager("/manager/website");
    const button = await screen.findByRole("button", { name: /Open my website editor/ });
    button.focus();
    fireEvent.click(button);
    const dialog = await screen.findByRole("dialog");
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(button).toHaveFocus());
    expect(document.activeElement).not.toBe(document.body);
  });

  it("after Done on a changed appointment focus is on the changed card or the page heading, not BODY", async () => {
    renderManager("/manager/schedule");
    const open = (await screen.findAllByTestId("appointment-open")).find((b) =>
      /Jamie Sample/.test(b.textContent ?? ""),
    )!;
    open.focus();
    fireEvent.click(open);
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: /Change or reschedule/ }));
    await screen.findByLabelText("Starts");
    fill("Date", "2026-12-16"); // the card leaves today's list, so the opener disappears
    fill("Starts", "14:00");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByTestId("after-change");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
    expect(document.activeElement).not.toBeNull();
    expect(document.body.contains(document.activeElement)).toBe(true);
  });
});

describe("axe label-content-name-mismatch: appointment buttons are named by their visible text", () => {
  it("no aria-label overrides the text, so the name starts with the time (Home and Schedule)", async () => {
    for (const path of ["/manager", "/manager/schedule"]) {
      const { unmount } = renderManager(path);
      const buttons = await screen.findAllByTestId("appointment-open");
      for (const b of buttons) {
        expect(b.hasAttribute("aria-label")).toBe(false);
        expect(b.hasAttribute("aria-labelledby")).toBe(false);
        // the visible text begins with the time or date, and that text is what names the button
        expect(b).toHaveAccessibleName(/^\d{1,2}:\d{2} [AP]M/);
        expect(b).toHaveAccessibleName(/View appointment$/);
      }
      unmount();
    }
  });
});

describe("N-04 completed and canceled appointments on the record", () => {
  it("formats the lines", () => {
    const base = {
      localDate: "2026-12-10",
      startAt: "2026-12-10T18:30:00Z",
      endAt: "2026-12-10T20:30:00Z",
    };
    expect(finishedLine({ ...base, status: "completed", amountCents: 15000 } as never, TODAY)).toBe(
      "Thu, Dec 10 · 1:30 PM – 3:30 PM · done $150.00",
    );
    expect(finishedLine({ ...base, status: "completed", amountCents: null } as never, TODAY)).toBe(
      "Thu, Dec 10 · 1:30 PM – 3:30 PM · done",
    );
    expect(finishedLine({ ...base, status: "canceled", amountCents: null } as never, TODAY)).toBe(
      "Canceled Thu, Dec 10",
    );
  });

  it("shows a completed appointment on the customer's page", async () => {
    const s = await getOwnerScheduling().getSchedule(TODAY, TODAY);
    const taylor = s.appointments.find((a) => a.customerName === "Taylor Sample")!;
    await getOwnerScheduling().completeAppointment(taylor.id, {
      amountCents: 15000,
      idempotencyKey: "n04-a",
    });
    renderDetail(taylor.inquiryId!);
    const list = await screen.findByTestId("customer-appointment-history");
    expect(list).toHaveTextContent("Tue, Dec 8 · 1:30 PM – 3:30 PM · done $150.00");
  });

  it("leaves a one-line 'Canceled <date>' note after the owner cancels", async () => {
    renderManager("/manager/schedule");
    const row = (await screen.findAllByTestId("appointment-open")).find((b) =>
      /Taylor Sample/.test(b.textContent ?? ""),
    )!;
    fireEvent.click(row);
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Cancel appointment" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, cancel it" }));
    await screen.findByText("Appointment canceled.");
    const taylorId = inquirySource.list().find((i) => i.name === "Taylor Sample")!.id;
    cleanup();
    renderDetail(taylorId);
    expect(await screen.findByTestId("customer-appointment-history")).toHaveTextContent(
      "Canceled Tue, Dec 8",
    );
  });
});

describe("N-07 Add appointment defaults", () => {
  it("starts at the next half hour after now today, 9:00 on other days, 9:00 outside working hours", () => {
    expect(defaultStartFor(TODAY, TODAY, "10:00")).toBe("10:30");
    expect(defaultStartFor(TODAY, TODAY, "10:29")).toBe("10:30");
    expect(defaultStartFor(TODAY, TODAY, "10:30")).toBe("11:00");
    expect(defaultStartFor("2026-12-09", TODAY, "10:00")).toBe("09:00");
    expect(defaultStartFor(TODAY, TODAY, "03:10")).toBe("09:00");
    expect(defaultStartFor(TODAY, TODAY, "21:00")).toBe("09:00");
  });

  it("opens on a free time when the default would collide, with one overlap message at most", async () => {
    renderManager("/manager/schedule");
    fireEvent.click((await screen.findAllByRole("button", { name: "Add appointment" }))[0]!);
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "New customer" }));
    fill("Name", "Pat Newcomer");
    fill("Phone", "(770) 555-0199");
    // 10:30 would sit inside Jamie's 9-11 job: the form has already moved to the first free half hour.
    await waitFor(() =>
      expect((screen.getByLabelText("Starts") as HTMLInputElement).value).toBe("11:00"),
    );
    expect(screen.queryByTestId("time-clash")).toBeNull();
    expect(screen.queryByTestId("save-clash")).toBeNull();
  });
});

describe("N-08 the job-saved confirmation echoes what was recorded", () => {
  const complete = async (amount: string) => {
    renderManager("/manager");
    const card = await screen.findByRole("article", { name: /Jamie Sample/ });
    fireEvent.click(within(card).getByRole("button", { name: /Complete job/ }));
    await screen.findByRole("dialog");
    fill("Price, in dollars", amount);
    fireEvent.click(screen.getByRole("button", { name: "Save job" }));
    return screen.findByTestId("complete-recorded");
  };
  it("Price: $150", async () => {
    expect(await complete("150")).toHaveTextContent(/Price: \$150/);
  });
  it("will not save a job without a price", async () => {
    renderManager("/manager");
    const card = await screen.findByRole("article", { name: /Jamie Sample/ });
    fireEvent.click(within(card).getByRole("button", { name: /Complete job/ }));
    await screen.findByRole("dialog");
    fill("Price, in dollars", "");
    fireEvent.click(screen.getByRole("button", { name: "Save job" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter the price for this job.");
    expect(screen.queryByTestId("complete-recorded")).toBeNull();
  });
});

describe("N-09 the unfiltered Inquiries list leads with what needs a reply", () => {
  it("New and follow-ups due come first, then by date", () => {
    const r = searchLocal(inquirySource.list(), {
      q: "",
      filter: "all",
      kind: "all",
      today: TODAY,
    });
    const needs = (i: (typeof r.inquiries)[number]) =>
      i.status === "new" ||
      (!!i.followUpDate && i.followUpDate <= TODAY && !["completed", "closed"].includes(i.status));
    const flags = r.inquiries.map(needs);
    expect(flags.some(Boolean)).toBe(true);
    expect(flags[0]).toBe(true);
    // once a row that needs nothing appears, none that needs a reply follows
    const firstQuiet = flags.indexOf(false);
    expect(flags.slice(firstQuiet).some(Boolean)).toBe(false);
    // within each group, newest first
    const times = r.inquiries.map((i) => Date.parse(i.receivedAt));
    const quietStart = firstQuiet;
    for (let n = 1; n < quietStart; n++) expect(times[n - 1]).toBeGreaterThanOrEqual(times[n]!);
    for (let n = quietStart + 1; n < times.length; n++)
      expect(times[n - 1]).toBeGreaterThanOrEqual(times[n]!);
  });
});

describe("N-11 Add customer", () => {
  it("shows 'Matches <name>' under a phone number that belongs to an existing record", async () => {
    renderManager("/manager/inquiries/new", <AddRecordForm initialKind="quote" />);
    const phone = await screen.findByLabelText(/^Phone/);
    expect(screen.queryByTestId("phone-match")).toBeNull();
    fireEvent.change(phone, { target: { value: "770-555-0131" } });
    expect(await screen.findByTestId("phone-match")).toHaveTextContent("Matches Jamie Sample");
    fireEvent.change(phone, { target: { value: "770-555-0999" } });
    await waitFor(() => expect(screen.queryByTestId("phone-match")).toBeNull());
  });

  it("saves the phone in the same format as every other record", async () => {
    renderManager("/manager/inquiries/new", <AddRecordForm initialKind="quote" />);
    fireEvent.change(await screen.findByLabelText(/^Contact name/), {
      target: { value: "Pat Format" },
    });
    fireEvent.change(screen.getByLabelText(/^Phone/), { target: { value: "770-555-0188" } });
    fireEvent.click(screen.getByRole("button", { name: /Save customer/ }));
    await waitFor(() =>
      expect(inquirySource.list().find((i) => i.name === "Pat Format")?.phone).toBe(
        "(770) 555-0188",
      ),
    );
  });
});

describe("N-14 estimate and travel are said once", () => {
  it("'Estimate $265.00 (includes $25.00 travel)'", () => {
    const q = SAMPLE_INQUIRIES.find((i) => i.id === "q-1042")!;
    if (q.kind !== "quote") throw new Error("fixture");
    expect(estimateSentence(q.pricing)).toBe("Estimate $265.00 (includes $25.00 travel)");
  });

  it("Prepare price shows it without the separate '· Travel $25.00'", async () => {
    renderDetail("q-1042");
    fireEvent.click(await screen.findByTestId("prepare-quote-open"));
    const est = await screen.findByTestId("website-estimate");
    expect(est).toHaveTextContent("$265.00 (includes $25.00 travel)");
    expect(est).not.toHaveTextContent("· Travel $25.00");
    expect(screen.queryByTestId("website-travel")).toBeNull();
    // the "enter your total price" sentence is under the field once, not repeated in the lower note
    const same = screen.queryAllByText(/Enter your total price, including any travel/);
    expect(same.length).toBeLessThanOrEqual(1);
  });
});

describe("N-16 preferred contact is named", () => {
  it("shows 'Preferred' on the preferred button and no bare check icon", async () => {
    renderDetail("q-1042");
    const contact = await screen.findByTestId("qd-contact");
    const tags = within(contact).getAllByTestId("preferred-tag");
    expect(tags).toHaveLength(1);
    expect(tags[0]).toHaveTextContent("Preferred");
    expect(tags[0]!.closest("button")).toHaveTextContent(/^Text/);
    expect(contact.querySelector("svg.lucide-check")).toBeNull();
  });
});

describe("N-12 opportunity sheet", () => {
  it("does not repeat a reason that the main reason already contains", () => {
    const r = [
      { key: "a", label: "Last service 102 days ago; asked about regular care" },
      { key: "b", label: "Last service 102 days ago" },
      { key: "c", label: "Completed 3 days ago" },
    ];
    expect(distinctReasons(r).map((x) => x.key)).toEqual(["a", "c"]);
  });
});

describe("Promote: landmark names are unique", () => {
  it("a tool's panel is not named exactly like its group heading", () => {
    const src = readFileSync("src/components/growth/PromoteView.tsx", "utf8");
    expect(src).toContain("aria-label={`${it.label}: ${it.hint}`}");
    expect(src).not.toContain("aria-label={it.label}");
  });
});

describe("an overdue follow-up", () => {
  it("shows at the top of the record; 'I followed up' clears it and sends nothing", async () => {
    renderDetail("q-1046");
    const banner = await screen.findByTestId("followup-banner");
    expect(banner).toHaveTextContent(/Nothing is sent/);
    fireEvent.click(within(banner).getByRole("button", { name: "I followed up" }));
    await waitFor(() => expect(screen.queryByTestId("followup-banner")).toBeNull());
    expect(inquirySource.get("q-1046")!.followUpDate).toBeFalsy();
  });
});

describe("a follow-up date on a customer with an agreed appointment", () => {
  it("is kept but not shown as due, and is due again if the status changes back", async () => {
    const due = () =>
      searchLocal(inquirySource.list(), {
        q: "",
        filter: "due",
        kind: "all",
        today: TODAY,
      }).inquiries.map((i) => i.id);
    expect(due()).toContain("q-1046");
    setStatus("q-1046", "agreed");
    expect(inquirySource.get("q-1046")!.status).toBe("agreed");
    expect(due()).not.toContain("q-1046");
    renderDetail("q-1046");
    expect(await screen.findByTestId("followup-paused")).toHaveTextContent(/No reminder/);
    expect(screen.queryByTestId("followup-banner")).toBeNull();
    expect(inquirySource.get("q-1046")!.followUpDate).toBeTruthy();
    setStatus("q-1046", "contacted");
    expect(due()).toContain("q-1046");
  });
});
