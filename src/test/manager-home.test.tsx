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
import { getOwnerScheduling } from "@/features/scheduling";
import { resetDemoScheduling } from "@/features/scheduling/demo";
import { searchLocal } from "@/features/manager/search";
import { inquirySource, removeInquiry, resetManager } from "@/features/manager/store";
import { formatPhone, splitToday } from "@/features/manager/home";
import { appointmentDateText } from "@/features/manager/appointment-when";
import { buildAgenda } from "@/components/manager/schedule/agenda";

// Tuesday, December 8, 2026, 10:00 AM in Georgia.
const NOW = new Date("2026-12-08T15:00:00Z");
const TODAY = "2026-12-08";

const comp = (r: { options: { component?: unknown } }) =>
  r.options.component as () => React.ReactElement;
const stub = (label: string) => () => <p>{label}</p>;

function renderHome() {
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
        child("/schedule", stub("Schedule")),
        child("/more", stub("More")),
        child("/inquiries", stub("Inquiries list")),
        child("/inquiries/new", stub("New customer")),
        child("/growth", stub("Growth")),
        child("/visits/$id", stub("Visit")),
      ]),
    ]),
    history: createMemoryHistory({ initialEntries: ["/manager"] }),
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

const listTotal = (filter: "new" | "due" | "follow-up") =>
  searchLocal(inquirySource.list(), { q: "", filter, kind: "all", today: TODAY }, 100, 0).total;

describe("Home: Needs your attention (counts match their lists)", () => {
  it("MANY: each row's number equals the list it opens, and nothing else is counted", async () => {
    renderHome();
    const attn = await screen.findByTestId("home-attention");
    await waitFor(() => expect(screen.getByTestId("new-count")).toBeInTheDocument());
    expect(screen.getByTestId("new-count")).toHaveTextContent(String(listTotal("new")));
    expect(screen.getByTestId("followup-count")).toHaveTextContent(String(listTotal("due")));
    expect(listTotal("new")).toBeGreaterThan(1);
    expect(listTotal("due")).toBeGreaterThan(0);
    // each tile opens the matching filtered list
    expect(screen.getByTestId("waiting-count")).toHaveTextContent(String(listTotal("follow-up")));
    for (const [id, filter] of [
      ["attn-new", "new"],
      ["attn-waiting", "follow-up"],
      ["attn-due", "due"],
    ] as const)
      expect(within(attn).getByTestId(id)).toHaveAttribute(
        "href",
        expect.stringContaining(`filter=${filter}`),
      );
    // Plain tile names, no overlap note
    const page = document.body.textContent ?? "";
    expect(page).not.toMatch(/Contacted or priced/);
    expect(page).not.toMatch(/Needs a response/);
    expect(page).not.toMatch(/Counts can overlap/);
    expect(screen.queryByTestId("home-counts")).toBeNull();
    expect(screen.getAllByText("Follow up")).toHaveLength(1);
  });

  it("ONE: a count of one reads right on each tile", async () => {
    for (const i of inquirySource.list()) {
      const keepNew = i.id === "q-1042";
      const keepDue = i.id === "q-1046";
      if (!keepNew && !keepDue && (i.status === "new" || i.followUpDate)) removeInquiry(i.id);
    }
    expect(listTotal("new")).toBe(1);
    expect(listTotal("due")).toBe(1);
    renderHome();
    await waitFor(() => expect(screen.getByTestId("attn-new")).toBeInTheDocument());
    expect(screen.getByTestId("new-count")).toHaveTextContent("1");
    expect(screen.getByTestId("followup-count")).toHaveTextContent("1");
  });

  it("ZERO: a zero tile stays in place, muted", async () => {
    await getOwnerScheduling().getSchedule(TODAY, TODAY); // seed the fixtures as of Dec 8
    vi.setSystemTime(new Date("2026-12-20T15:00:00Z")); // their decision deadlines have passed
    for (const i of inquirySource.list())
      if (i.status === "new" || i.followUpDate) removeInquiry(i.id);
    expect(listTotal("new") + listTotal("due")).toBe(0);
    renderHome();
    await screen.findByTestId("new-count");
    for (const id of ["new-count", "followup-count"]) {
      expect(screen.getByTestId(id)).toHaveTextContent(/^0$/);
      expect(screen.getByTestId(id).className).toContain("text-muted-ink");
    }
    expect(screen.queryByText(/community|requests waiting/i)).toBeNull();
  });

  it("the demo store holds the same records whether or not the schedule has loaded", async () => {
    // Scheduling fixtures used to be added to the inquiry store only when the schedule first loaded, so Home
    // and a hard-loaded Inquiries page disagreed. They are part of the initial store now.
    const before = inquirySource.list().map((i) => i.id);
    const counts = (f: "new" | "due" | "follow-up") => listTotal(f);
    const c0 = [counts("new"), counts("due"), counts("follow-up")];
    await getOwnerScheduling().getSchedule(TODAY, TODAY);
    expect(inquirySource.list().map((i) => i.id)).toEqual(before);
    expect([counts("new"), counts("due"), counts("follow-up")]).toEqual(c0);
  });
});

describe("Home: Today's work", () => {
  it("splits one NEXT job from compact later rows and puts done work last", async () => {
    const s = await getOwnerScheduling().getSchedule(TODAY, TODAY);
    const agenda = buildAgenda(s, TODAY);
    const at = (iso: string) => Date.parse(iso);
    const mid = splitToday(agenda, at("2026-12-08T15:00:00Z")); // 10:00: Jamie (9-11) in progress
    expect(mid.next?.kind === "private" && mid.next.appt.customerName).toBe("Jamie Sample");
    expect(mid.later.map((x) => (x.kind === "private" ? x.appt.customerName : x.kind))).toEqual([
      "Taylor Sample",
    ]);
    const evening = splitToday(agenda, at("2026-12-09T02:00:00Z")); // 9 PM: all passed
    expect(evening.next).toBeNull();
    expect(evening.earlier).toHaveLength(2);
  });

  it("shows only the next job, with the rest behind the Today count", async () => {
    renderHome();
    await screen.findByTestId("home-next");
    expect(within(screen.getByTestId("home-next")).getByText("Next")).toBeVisible();
    // only the next job carries Call / Text / Directions; the rest are behind the Today count
    const today = within(screen.getByTestId("home-today"));
    expect(today.getAllByRole("article")).toHaveLength(1);
    expect(screen.getByTestId("attn-today")).toHaveAttribute("href", "/manager/schedule");
  });
});

describe("Home: Find a customer", () => {
  it("shows results with distinguishing info, one phone format, and moves the box to the top", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    renderHome();
    const box = await screen.findByLabelText("Find a customer");
    fireEvent.change(box, { target: { value: "Jordan" } });
    expect(scroll).toHaveBeenCalled(); // the box (and so its results) is brought to the top of the screen
    const list = await screen.findByTestId("customer-results", {}, { timeout: 3000 });
    const rows = within(list).getAllByRole("link");
    // Jordan's two earlier requests share a number written two ways: both are listed (never merged), with
    // the number in ONE format and what tells them apart: status and date received.
    const jordans = rows.filter((r) => /^Jordan \(sample\)/.test(r.textContent ?? ""));
    expect(jordans).toHaveLength(2);
    for (const r of jordans) expect(r).toHaveTextContent("(770) 555-0142");
    expect(jordans[0]!.textContent).not.toEqual(jordans[1]!.textContent);
    expect(new Set(rows.map((r) => r.getAttribute("href"))).size).toBe(rows.length);
  });
});

describe("helpers", () => {
  it("formatPhone writes every common US format the same way and leaves odd input alone", () => {
    for (const v of ["(770) 555-0142", "+1 770 555 0142", "770.555.0142", "17705550142"])
      expect(formatPhone(v)).toBe("(770) 555-0142");
    expect(formatPhone("555-0142")).toBe("555-0142");
  });

  it("appointmentDateText: weekday, month and day; the year only when it is not obvious", () => {
    expect(appointmentDateText("2026-12-12", "2026-12-10")).toBe("Sat, Dec 12");
    expect(appointmentDateText("2027-01-05", "2026-12-10")).toBe("Tue, Jan 5, 2027"); // another year
    expect(appointmentDateText("2026-04-02", "2026-12-10")).toBe("Thu, Apr 2, 2026"); // far back
    expect(appointmentDateText("2026-06-30", "2026-01-10")).toBe("Tue, Jun 30, 2026"); // far ahead
    expect(appointmentDateText("2026-12-08", "2026-12-08")).toBe("Tue, Dec 8");
  });
});
