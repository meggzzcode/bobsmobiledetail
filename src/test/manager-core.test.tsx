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
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route as LayoutRoute } from "@/routes/manager";
import { Route as HomeRoute } from "@/routes/manager.index";
import { Route as ScheduleRoute } from "@/routes/manager.schedule";
import { Route as MoreRoute } from "@/routes/manager.more";
import { InquiryDetail } from "@/components/manager/InquiryDetail";
import { getOwnerScheduling } from "@/features/scheduling";
import { resetDemoScheduling } from "@/features/scheduling/demo";
import { inquirySource, resetManager } from "@/features/manager/store";

// Tuesday, December 8, 2026, 10:00 AM in Georgia. The demo fixtures are built around "today".
const NOW = new Date("2026-12-08T15:00:00Z");
const TODAY = "2026-12-08";

const comp = (r: { options: { component?: unknown } }) =>
  r.options.component as () => React.ReactElement;
const stub = (label: string) => () => <p>{label}</p>;

function renderManager(path: string) {
  const root = createRootRoute({ component: () => <Outlet /> });
  const layout = createRoute({
    getParentRoute: () => root,
    path: "/manager",
    component: comp(LayoutRoute),
  });
  const child = (p: string, component: () => React.ReactElement) =>
    createRoute({ getParentRoute: () => layout, path: p, component });
  const detail = () => {
    const Inner = () => <InquiryDetail id="q-1042" />;
    return <Inner />;
  };
  const router = createRouter({
    routeTree: root.addChildren([
      layout.addChildren([
        child("/", comp(HomeRoute)),
        child("/schedule", comp(ScheduleRoute)),
        child("/more", comp(MoreRoute)),
        child("/inquiries", stub("Inquiries list")),
        child("/inquiries/q-1042", detail),
        child("/inquiries/new", stub("New customer")),
        child("/growth", stub("Growth")),
        child("/website", stub("Website")),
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

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  resetManager();
  resetDemoScheduling();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const bottomNav = () => screen.getByRole("navigation", { name: "Business Manager" });

describe("navigation", () => {
  it("has exactly four primary destinations on phone and desktop", async () => {
    renderManager("/manager");
    await screen.findByTestId("home-greeting");
    // The desktop sidebar also has a short "Quick links" list below the four destinations.
    const names = (nav: HTMLElement) =>
      within(within(nav).getAllByRole("list")[0]!)
        .getAllByRole("link")
        .map((a) => a.textContent?.replace(/,.*$/, "").replace(/\d+/g, "").trim());
    expect(names(bottomNav())).toEqual(["Home", "Schedule", "Inquiries", "More"]);
    expect(names(screen.getByRole("navigation", { name: "Manager sections" }))).toEqual([
      "Home",
      "Schedule",
      "Inquiries",
      "More",
    ]);
  });
});

describe("Home", () => {
  it("shows the sections in the agreed order with the greeting and Georgia date", async () => {
    renderManager("/manager");
    expect(await screen.findByRole("heading", { name: "Good morning, Bob." })).toBeInTheDocument();
    expect(screen.getByText("Tuesday, December 8, 2026")).toBeInTheDocument();
    await screen.findByText("Jamie Sample");
    const ids = [
      "home-greeting",
      "home-attention", // only what needs the owner: no permanent count tiles
      "home-quick", // Add appointment / Add customer sit right under the attention list
      "home-today",
      "home-search",
      "home-growth",
    ];
    const els = ids.map((id) => screen.getByTestId(id));
    for (let n = 1; n < els.length; n++)
      expect(els[n - 1]!.compareDocumentPosition(els[n]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    expect(screen.queryByTestId("home-counts")).toBeNull();
    expect(screen.queryByTestId("counts-note")).toBeNull();
    // Today's work: ONE next job in full (marker, Call, Text, Directions); the rest are one-line rows.
    const today = within(screen.getByTestId("home-today"));
    const cards = today.getAllByRole("article");
    expect(cards).toHaveLength(1);
    expect(cards[0]).toHaveTextContent("Jamie Sample");
    expect(within(screen.getByTestId("home-next")).getByText("Next")).toBeInTheDocument();
    expect(within(cards[0]!).getByText("Call")).toBeInTheDocument();
    expect(within(cards[0]!).getByText("Directions")).toBeInTheDocument();
    // One shared card: the body opens the detail. Jamie's job (9-11, now 10:00) has started, so Complete job
    // is offered on the card.
    expect(within(cards[0]!).getByTestId("appointment-open")).toHaveAccessibleName(
      /^9:00 AM .*Jamie Sample.*View appointment$/,
    );
    expect(within(cards[0]!).getByRole("button", { name: /Complete job/ })).toBeInTheDocument();
    // Taylor (1:30 PM, upcoming) is a compact row: View only, no Call/Text/Directions/Complete on the row.
    const later = within(today.getByRole("region", { name: "Later today" }));
    expect(
      later.getByRole("button", { name: /^1:30 PM .*Taylor Sample.*View appointment$/ }),
    ).toBeVisible();
    expect(later.queryByText("Call")).toBeNull();
    expect(later.queryByRole("button", { name: /Complete job/ })).toBeNull();
    // The decision on a proposed visit is raised in the attention list; Grow is one compact entry that
    // does not repeat it.
    expect(
      within(screen.getByTestId("home-attention")).getByText(/requests waiting/),
    ).toBeVisible();
    expect(within(screen.getByTestId("home-growth")).queryByText(/need your decision/)).toBeNull();
    expect(screen.getByRole("button", { name: "Add appointment" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add customer" })).toBeInTheDocument();
  });

  it("has one calm empty state when nothing is scheduled today", async () => {
    for (const a of (await getOwnerScheduling().getSchedule(TODAY, TODAY)).appointments)
      await getOwnerScheduling().cancelAppointment(a.id);
    renderManager("/manager");
    expect(
      await screen.findByText(
        "Nothing booked today. Use Add appointment below if a customer calls.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId("today-empty")).toBeInTheDocument();
    // Add appointment is a quick action, not a second button inside the empty state.
    expect(
      within(screen.getByTestId("home-quick")).getByRole("button", { name: "Add appointment" }),
    ).toBeInTheDocument();
    // Nothing today: the next appointment on a later day is shown WITH its date.
    // It is under its own "Tomorrow" heading, never under a NEXT marker beside "Nothing left today".
    const next = await screen.findByTestId("home-tomorrow");
    expect(within(next).getByRole("heading", { name: "Tomorrow" })).toBeInTheDocument();
    expect(within(next).getByText(/Wed, Dec 9/)).toBeInTheDocument();
    expect(screen.queryByTestId("home-next")).toBeNull();
  });

  it("shows a community visit as ONE grouped card, never one card per resident", async () => {
    await getOwnerScheduling().getSchedule(TODAY, TODAY); // seed the fixtures as of Dec 8
    vi.setSystemTime(new Date("2026-12-14T15:00:00Z")); // the confirmed fixture visit is today
    renderManager("/manager");
    const card = await screen.findByRole("article", { name: /Community visit/ });
    expect(within(screen.getByTestId("home-today")).getAllByRole("article")).toHaveLength(1);
    expect(card).toHaveTextContent("Confirmed");
    expect(card).toHaveTextContent("1 confirmed");
    expect(card).toHaveTextContent("10:00 AM – 2:00 PM");
    expect(within(card).getByRole("link", { name: "Open visit" })).toHaveAttribute(
      "href",
      "/manager/visit?id=visit-fixture-confirmed",
    );
    expect(screen.queryByText("Jordan Sample")).not.toBeInTheDocument();
  });

  it("searches customers without putting the search in the address", async () => {
    renderManager("/manager");
    const box = await screen.findByLabelText("Find a customer");
    fireEvent.change(box, { target: { value: "Jamie" } });
    const list = await screen.findByTestId("customer-results", {}, { timeout: 3000 });
    expect(list).toHaveTextContent("Jamie Sample");
  });
});

describe("Schedule", () => {
  it("moves by week, selects dates and says plainly when a day is empty", async () => {
    renderManager("/manager/schedule");
    expect(await screen.findByTestId("week-range")).toHaveTextContent("Sun, Dec 6 – Sat, Dec 12");
    expect(await screen.findByText("Jamie Sample")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Today" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Next week" }));
    expect(screen.getByTestId("week-range")).toHaveTextContent("Sun, Dec 13 – Sat, Dec 19");
    await waitFor(() => expect(screen.queryByText("Jamie Sample")).not.toBeInTheDocument());
    // The selected day (Tuesday Dec 15) is empty.
    expect(await screen.findByText("No appointments scheduled.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add appointment" }).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Week" }));
    await waitFor(() => expect(screen.getAllByText("No appointments scheduled.")).toHaveLength(5));

    fireEvent.click(screen.getByRole("button", { name: "Back to today" }));
    expect(screen.getByTestId("week-range")).toHaveTextContent("Sun, Dec 6 – Sat, Dec 12");
    fireEvent.click(screen.getByRole("button", { name: "This week" }));
    expect(await screen.findByText("Jamie Sample")).toBeInTheDocument();
    // Community visits appear once each, Proposed apart from Confirmed.
    const visit = await screen.findByRole("article", { name: /Community visit/ });
    expect(visit).toHaveTextContent("Proposed");
    expect(visit).toHaveTextContent("2 waiting for your decision");
    expect(screen.queryByText("Riley Sample")).not.toBeInTheDocument();
  });

  it("selecting a date shows that day only", async () => {
    renderManager("/manager/schedule");
    await screen.findByText("Jamie Sample");
    fireEvent.click(screen.getByRole("button", { name: /^Wed 9 December 9, 2026/ }));
    expect(await screen.findByText("Sam Sample")).toBeInTheDocument();
    expect(screen.queryByText("Jamie Sample")).not.toBeInTheDocument();
  });
});

async function openArrange() {
  renderManager("/manager/inquiries/q-1042");
  fireEvent.click(await screen.findByTestId("arrange-appointment"));
  return await screen.findByRole("dialog");
}
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const customerAppts = async () =>
  (await getOwnerScheduling().getSchedule("2026-12-08", "2026-12-31")).appointments.filter(
    (a) => a.inquiryId === "q-1042",
  );

describe("arranging a private appointment", () => {
  it("is prefilled from the record, shows the preference, and handles a clash", async () => {
    const dialog = await openArrange();
    const q = inquirySource.get("q-1042")!;
    expect(within(dialog).getByTestId("appt-customer")).toHaveTextContent(q.name);
    expect((screen.getByLabelText("Service") as HTMLInputElement).value).toBe(
      q.kind === "quote" ? q.service : "",
    );
    // A website preference is only a suggestion until the owner chooses it.
    expect(await customerAppts()).toHaveLength(0);

    // Clashes with Jamie Sample's 9:00-11:00 job today.
    fill("Date", TODAY);
    fill("Starts", "09:30");
    fill("Service", "Full Detail");
    fireEvent.click(screen.getByRole("button", { name: "Save appointment" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/overlaps/i);
    fireEvent.click(within(alert).getByRole("button", { name: "Pick another time" }));
    expect(screen.getByLabelText("Starts")).toHaveFocus();
    expect(await customerAppts()).toHaveLength(0);

    fill("Starts", "16:00");
    fireEvent.click(screen.getByRole("button", { name: "Save appointment" }));
    expect(await screen.findByText("Appointment saved.")).toBeInTheDocument();
    expect(screen.getByText(/Nothing was sent/)).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByText("Call")).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByText("Text")).toBeInTheDocument();
    const appts = await customerAppts();
    expect(appts).toHaveLength(1);
    expect(appts[0]!.status).toBe("confirmed");
    // The record moves on by itself: no manual status step.
    expect(inquirySource.get("q-1042")!.status).toBe("agreed");
  });

  it("creates only one appointment when Save is tapped repeatedly", async () => {
    await openArrange();
    fill("Starts", "16:00");
    fill("Service", "Full Detail");
    const save = screen.getByRole("button", { name: "Save appointment" });
    fireEvent.click(save);
    fireEvent.click(save);
    fireEvent.click(save);
    await screen.findByText("Appointment saved.");
    expect(await customerAppts()).toHaveLength(1);
  });

  it("can add a brand-new customer with only a name and phone", async () => {
    renderManager("/manager/schedule");
    fireEvent.click((await screen.findAllByRole("button", { name: "Add appointment" }))[0]!);
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "New customer" }));
    fill("Name", "Pat Newcomer");
    fill("Phone", "(770) 555-0199");
    fill("Starts", "16:00");
    fill("Service", "Exterior Shine");
    fireEvent.click(screen.getByRole("button", { name: "Save appointment" }));
    await screen.findByText("Appointment saved.");
    const s = await getOwnerScheduling().getSchedule(TODAY, TODAY);
    expect(s.appointments.some((a) => a.customerName === "Pat Newcomer")).toBe(true);
  });
});

describe("completing a job", () => {
  it("saves without an amount: unknown stays unknown, and it leaves the upcoming list", async () => {
    renderManager("/manager");
    const card = await screen.findByRole("article", { name: /Jamie Sample/ });
    fireEvent.click(within(card).getByRole("button", { name: /Complete job/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Jamie Sample")).toBeInTheDocument();
    expect((screen.getByLabelText("Service done") as HTMLInputElement).value).toBe(
      "Exterior Shine",
    );
    const save = screen.getByRole("button", { name: "Save job" });
    fireEvent.click(save);
    fireEvent.click(save);
    await screen.findByText("Job saved.");
    const done = (await getOwnerScheduling().getSchedule(TODAY, TODAY)).appointments.find(
      (a) => a.customerName === "Jamie Sample",
    )!;
    expect(done.status).toBe("completed");
    expect(done.amountCents).toBeNull();
    const rec = inquirySource.get(done.inquiryId!)!;
    expect(rec.status).toBe("completed");
    expect(rec.completion?.amountCents).toBeNull();
    // a next-wash reminder is offered; choosing one only sets Bob's own follow-up date (nothing is sent)
    fireEvent.click(await screen.findByRole("button", { name: "8 weeks" }));
    expect(await screen.findByTestId("rebook-set")).toHaveTextContent(/Nothing is sent/);
    expect(inquirySource.get(done.inquiryId!)!.followUpDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    // Jamie's job is done: it moves to "Earlier today" as a one-line row marked Completed, with no Complete job.
    const earlier = within(await screen.findByRole("region", { name: "Earlier today" }));
    expect(
      earlier.getByRole("button", { name: /Jamie Sample.*Completed.*View appointment/ }),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: /Complete job/ })).not.toBeInTheDocument();
  });
});

describe("completing an upcoming job early", () => {
  it("needs the detail and an explicit confirmation; nothing completes by accident", async () => {
    renderManager("/manager");
    fireEvent.click(
      await screen.findByRole("button", { name: /^1:30 PM .*Taylor Sample.*View appointment$/ }),
    );
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: /Complete job early/ }));
    await screen.findByTestId("complete-early");
    fireEvent.click(screen.getByRole("button", { name: "Save job" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/confirm the work is done/);
    const before = (await getOwnerScheduling().getSchedule(TODAY, TODAY)).appointments.find(
      (a) => a.customerName === "Taylor Sample",
    )!;
    expect(before.status).toBe("confirmed");
    fireEvent.click(screen.getByLabelText(/already done/));
    fireEvent.click(screen.getByRole("button", { name: "Save job" }));
    await screen.findByText("Job saved.");
    const after = (await getOwnerScheduling().getSchedule(TODAY, TODAY)).appointments.find(
      (a) => a.customerName === "Taylor Sample",
    )!;
    expect(after.status).toBe("completed");
    expect(after.amountCents).toBeNull(); // unknown stays unknown
    const rec = inquirySource.get(after.inquiryId!)!;
    expect(rec.status).toBe("completed");
    expect(rec.completion?.amountCents).toBeNull();
  });
});

describe("canceling", () => {
  it("asks first, keeps the customer, and can be undone", async () => {
    renderManager("/manager");
    fireEvent.click(
      await screen.findByRole("button", { name: /^1:30 PM .*Taylor Sample.*View appointment$/ }),
    );
    await screen.findByRole("dialog");
    expect(screen.getByText(/Add to my calendar/).closest("a")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancel appointment" }));
    expect(screen.getByText(/record stays/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel appointment" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, cancel it" }));
    await screen.findByText("Appointment canceled.");
    const names = async () =>
      (await getOwnerScheduling().getSchedule(TODAY, TODAY)).appointments.map(
        (a) => a.customerName,
      );
    expect(await names()).not.toContain("Taylor Sample");
    expect(inquirySource.get("q-1042")).toBeTruthy();
    expect(inquirySource.list().some((i) => i.name === "Taylor Sample")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    await screen.findByText("Appointment put back.");
    expect(await names()).toContain("Taylor Sample");
  });
});

describe("More", () => {
  it("lists every occasional destination, with Website moved here", async () => {
    renderManager("/manager/more");
    const list = await screen.findByTestId("more-list");
    const labels = within(list)
      .getAllByRole("link")
      .map((a) => a.querySelector("span.font-semibold")?.textContent);
    expect(labels).toEqual([
      "Help & Support",
      "Grow My Business",
      "Website",
      "Phone and sign-in",
      "Notifications",
      "Data export",
      "Retention",
      "System health",
    ]);
    expect(within(list).getByRole("link", { name: /Grow My Business/ })).toHaveAttribute(
      "href",
      "/manager/growth",
    );
    expect(within(list).getByRole("link", { name: /Website/ })).toHaveAttribute(
      "href",
      "/manager/website",
    );
  });
});

describe("owner-facing wording", () => {
  const FORBIDDEN = /\b(CRM|pipeline|schema|token|entity|attribution|qualification)\b/i;
  const dir = "src/components/manager/schedule";
  const files = [
    ...readdirSync(dir)
      .filter((f) => f.endsWith(".tsx"))
      .map((f) => `${dir}/${f}`),
    "src/components/manager/MoreList.tsx",
    "src/routes/manager.index.tsx",
    "src/routes/manager.schedule.tsx",
  ];
  it.each(files)("%s uses plain business language", (f) => {
    const src = readFileSync(f, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    expect(src.match(FORBIDDEN)).toBeNull();
  });
  it("does not use the words on the rendered Home, Schedule and sheets", async () => {
    renderManager("/manager");
    await screen.findByText("Jamie Sample");
    fireEvent.click(screen.getAllByRole("button", { name: "Add appointment" })[0]!);
    await screen.findByRole("dialog");
    expect(document.body.textContent).not.toMatch(FORBIDDEN);
  });
});

describe("appointment sheet: order, defaults, conflict and focus", () => {
  it("starts from the day the customer asked for, not silently from today", async () => {
    await openArrange();
    // q-1042 asked for Saturday, December 12, 2026
    expect((screen.getByLabelText("Date") as HTMLInputElement).value).toBe("2026-12-12");
    expect(screen.getByText(/They asked for/)).toBeInTheDocument();
  });

  it("asks for the vehicle and service, then day and time, then where, price and notes, then Save", async () => {
    const dialog = await openArrange();
    const labels = [
      "Service",
      "Vehicle",
      "Date",
      "Starts",
      "Ends",
      "Where",
      "Agreed price",
      "Notes",
    ];
    const order = labels.map((l) => within(dialog).getByLabelText(new RegExp(`^${l}`)));
    for (let i = 1; i < order.length; i++)
      expect(
        order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    const save = within(dialog).getByRole("button", { name: "Save appointment" });
    expect(order[7]!.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("names who a time clashes with, next to the time fields, before saving", async () => {
    renderManager("/manager/schedule");
    fireEvent.click((await screen.findAllByRole("button", { name: "Add appointment" }))[0]!);
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "New customer" }));
    fill("Name", "Pat Newcomer");
    fill("Phone", "(770) 555-0199");
    fill("Date", TODAY);
    fill("Starts", "09:30");
    const clash = await screen.findByTestId("time-clash");
    expect(clash).toHaveTextContent(/overlaps Jamie Sample, 9:00 AM – 11:00 AM/);
    expect(clash).not.toHaveTextContent(/A private appointment/);
    // The overlap is said ONCE, beside the times (no second "Heads up" at the bottom of the form).
    expect(screen.queryByTestId("save-clash")).toBeNull();
    expect(screen.getAllByText(/overlaps|is at this time/i)).toHaveLength(1);
    fireEvent.click(within(clash).getByTestId("use-free-time"));
    await waitFor(() => expect(screen.queryByTestId("time-clash")).toBeNull());
  });

  it("after saving, the heading says what happened (not 'Update the details')", async () => {
    await openArrange();
    fill("Starts", "16:00");
    fill("Service", "Full Detail");
    fireEvent.click(screen.getByRole("button", { name: "Save appointment" }));
    await screen.findByTestId("after-change");
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Appointment saved" })).toBeInTheDocument();
    expect(dialog).not.toHaveTextContent(/Update the details|Customer, vehicle and service/);
  });

  it("returns focus to the button that opened the sheet when it is closed with Escape", async () => {
    renderManager("/manager/schedule");
    const opener = (await screen.findAllByRole("button", { name: "Add appointment" }))[0]!;
    opener.focus();
    fireEvent.click(opener);
    const dialog = await screen.findByRole("dialog");
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it("the week list starts at today; earlier days are one tap away", async () => {
    renderManager("/manager/schedule");
    await screen.findByText("Jamie Sample");
    fireEvent.click(screen.getByRole("button", { name: "This week" }));
    await screen.findByTestId("show-earlier-days");
    expect(screen.queryByRole("heading", { name: /Sun, Dec 6/ })).toBeNull();
    expect(screen.getByRole("heading", { name: /Tue, Dec 8/ })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("show-earlier-days"));
    expect(await screen.findByRole("heading", { name: /Sun, Dec 6/ })).toBeInTheDocument();
  });
});

describe("More is a menu first", () => {
  it("keeps heavy panels closed until their entry is opened, in plain words", async () => {
    renderManager("/manager/more");
    await screen.findByTestId("more-list");
    expect(screen.queryByTestId("retention-card")).toBeNull();
    expect(screen.queryByTestId("health-card")).toBeNull();
    const panels = screen.getByTestId("more-panels");
    fireEvent.click(within(panels).getByText("System health"));
    expect(await screen.findByTestId("health-card")).toBeInTheDocument();
    expect(await screen.findByTestId("health-summary")).toBeInTheDocument();
    expect(screen.getByTestId("health-card").textContent).not.toMatch(
      /Database version|Spam protection key|\bv\d+\b/,
    );
  });
});
