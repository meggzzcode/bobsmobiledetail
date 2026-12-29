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
import { InquiryDetail } from "@/components/manager/InquiryDetail";
import { InquiryRow } from "@/components/manager/ui";
import { AppointmentCard } from "@/components/manager/schedule/cards";
import {
  estimateSentence,
  estimateText,
  isSubtotal,
  money,
} from "@/features/manager/quote-display";
import { statusRule } from "@/features/manager/status-rule";
import { SAMPLE_INQUIRIES } from "@/features/manager/sample-inquiries";
import { resetManager } from "@/features/manager/store";
import { demoOwnerQuotes } from "@/features/quote/owner-quote";
import { resetDemoScheduling } from "@/features/scheduling/demo";
import type { Appointment } from "@/shared/scheduling-types";

const NOW = new Date("2026-12-08T15:00:00Z");

function renderInRouter(node: React.ReactElement) {
  const root = createRootRoute({ component: () => <Outlet /> });
  const page = createRoute({ getParentRoute: () => root, path: "/", component: () => node });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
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

describe("estimate wording is one rule everywhere (UX-OWN-05)", () => {
  it("list row, record summary and Full request agree for every sample quote request", async () => {
    for (const i of SAMPLE_INQUIRIES.filter((x) => x.kind === "quote" && x.pricing)) {
      if (i.kind !== "quote") continue;
      const sentence = estimateSentence(i.pricing);
      expect(sentence).not.toMatch(/\bFrom \$/);
      const { unmount } = renderInRouter(<InquiryRow i={i} />);
      // A row shows just the amount, still marked as an estimate (a subtotal gets a "+").
      const amount = estimateText(i.pricing);
      expect(await screen.findByTestId("row-estimate")).toHaveTextContent(
        amount === "To be confirmed"
          ? "Price TBC"
          : `est. ${amount}${isSubtotal(i.pricing) ? "+" : ""}`,
      );
      unmount();
      const d = renderInRouter(<InquiryDetail id={i.id} />);
      await screen.findByTestId("qd-actions");
      if (sentence) expect(screen.getByTestId("qd-row-estimate")).toHaveTextContent(sentence);
      if (i.pricing?.totalCents === null)
        expect(screen.getByTestId("snapshot-total")).toHaveTextContent(
          i.pricing.subtotalCents > 0 ? money(i.pricing.subtotalCents) : "To be confirmed",
        );
      d.unmount();
    }
  });

  it("an incomplete estimate is always labelled a subtotal, never an estimate total", async () => {
    const taylor = SAMPLE_INQUIRIES.find((i) => i.id === "q-1041")!;
    expect(estimateSentence(taylor.kind === "quote" ? taylor.pricing : null)).toBe(
      "Estimated subtotal $95.00",
    );
  });
});

describe("statusRule: Quote provided needs a recorded price", () => {
  const none = { upcoming: [], any: false };
  it("asks for the price unless one is already recorded; never while an appointment holds the status", () => {
    expect(statusRule("quoted", "contacted", none).kind).toBe("record-quote");
    expect(statusRule("quoted", "contacted", none, true).kind).toBe("plain");
    expect(statusRule("quoted", "agreed", { upcoming: [{}], any: true }).kind).toBe("blocked");
  });
});

describe("inquiry detail first screen", () => {
  it("keeps contact and the principal action in one bar directly after the summary", async () => {
    renderInRouter(<InquiryDetail id="q-1042" />);
    const bar = await screen.findByTestId("qd-action-bar");
    expect(within(bar).getByRole("button", { name: /^Text/ })).toBeInTheDocument();
    expect(within(bar).getByTestId("prepare-quote-open")).toBeInTheDocument();
    expect(
      screen.getByTestId("qd-summary").compareDocumentPosition(bar) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // nothing the customer wrote is cut off or hidden behind a tap
    expect(
      screen.getByTestId("qd-summary").querySelectorAll("[class*='line-clamp'],.truncate"),
    ).toHaveLength(0);
    expect(screen.queryByTestId("qd-expand")).toBeNull();
    // supporting sections come after the bar; none are open when empty
    expect(screen.getByTestId("qd-more")).not.toHaveAttribute("open");
    await waitFor(() => expect(screen.getByTestId("admin-details")).not.toHaveAttribute("open"));
  });
});

describe("appointment card on a customer's record (UX-OWN-03)", () => {
  const base: Appointment = {
    id: "a1",
    kind: "private",
    status: "confirmed",
    inquiryId: "q-1042",
    visitId: null,
    slotIndex: null,
    customerName: "Jordan (sample)",
    phone: "",
    vehicle: "Honda Pilot",
    vehicleColor: "",
    service: "Thorough Clean",
    priceCents: null,
    address: "",
    notes: "",
    amountCents: null,
    completedAt: null,
    publicRef: "BMD-1",
    startAt: "2026-12-12T13:00:00.000Z",
    endAt: "2026-12-12T15:00:00.000Z",
    localDate: "2026-12-12",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  } as Appointment;
  const card = (a: Appointment, showDate: boolean) =>
    renderInRouter(
      <AppointmentCard appt={a} onView={() => {}} onComplete={() => {}} showDate={showDate} />,
    );

  it("shows weekday, month, day and time in Georgia time; the Home group omits the date", async () => {
    card(base, true);
    expect(await screen.findByText(/Sat, Dec 12 · 8:00 AM – 10:00 AM/)).toBeInTheDocument();
    cleanup();
    card(base, false);
    expect(await screen.findByText("8:00 AM – 10:00 AM")).toBeInTheDocument();
    expect(screen.queryByText(/Sat, Dec 12/)).toBeNull();
  });

  it("adds the year for another year, and tells two appointments apart", async () => {
    card(
      {
        ...base,
        localDate: "2027-01-05",
        startAt: "2027-01-05T15:00:00Z",
        endAt: "2027-01-05T17:00:00Z",
      },
      true,
    );
    expect(await screen.findByText(/Tue, Jan 5, 2027 · 10:00 AM/)).toBeInTheDocument();
  });

  it("completed and rescheduled (moved) appointments show their own state and date", async () => {
    card({ ...base, status: "completed" }, true);
    expect(await screen.findByText("Completed")).toBeInTheDocument();
    expect(screen.getByText(/Sat, Dec 12/)).toBeInTheDocument();
    cleanup();
    // a reschedule edits the same record: the card simply shows the new date
    card(
      {
        ...base,
        localDate: "2026-12-14",
        startAt: "2026-12-14T20:00:00Z",
        endAt: "2026-12-14T22:00:00Z",
      },
      true,
    );
    expect(await screen.findByText(/Mon, Dec 14 · 3:00 PM – 5:00 PM/)).toBeInTheDocument();
  });
});
