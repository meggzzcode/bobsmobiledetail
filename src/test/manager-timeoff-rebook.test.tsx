import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route as ScheduleRoute } from "@/routes/manager.schedule";
import { resetDemoScheduling } from "@/features/scheduling/demo";
import { getOwnerScheduling } from "@/features/scheduling";
import { resetManager } from "@/features/manager/store";
import { matchesInquiryFilter } from "@/features/manager/types";
import { inquiryMatches } from "@/shared/inquiry-filters";

vi.mock("@/config/manager", () => ({ SHOW_GROWTH: false, SHOW_VISITS: true }));

// Tuesday, December 8, 2026, 10:00 AM in Georgia.
const NOW = new Date("2026-12-08T15:00:00Z");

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

describe("next-wash reminder on a completed record", () => {
  const due = (status: "completed" | "closed", followUpDate: string, completedOn: string) => {
    const a = inquiryMatches({ status, followUpDate, completedOn }, "due", "2026-12-08");
    const completion = { service: "", amountCents: null, completedOn, notes: "" };
    expect(matchesInquiryFilter({ status, followUpDate, completion }, "due", "2026-12-08")).toBe(a);
    return a;
  };
  it("is due only for a completed job, dated on or after it", () => {
    expect(due("completed", "2026-12-08", "2026-11-10")).toBe(true);
    expect(due("completed", "2026-12-08", "2026-12-08")).toBe(true);
    expect(due("completed", "2026-12-01", "2026-12-05")).toBe(false);
    expect(due("completed", "2026-12-01", "")).toBe(false);
    expect(due("completed", "2026-12-20", "2026-11-10")).toBe(false);
    expect(due("closed", "2026-12-08", "2026-11-10")).toBe(false);
  });
});

describe("Schedule: block time off (demo)", () => {
  it("blocks a whole day and removes it again", async () => {
    const Page = ScheduleRoute.options.component as () => React.ReactElement;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Page />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Block time off" }));
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "2026-12-30" } });
    fireEvent.click(screen.getByRole("button", { name: "Block this time" }));
    const remove = await screen.findByRole("button", { name: /Remove time off/ });
    const blocks = async () =>
      (await getOwnerScheduling().getSchedule("2026-12-30", "2026-12-30")).appointments.filter(
        (a) => a.kind === "block",
      );
    expect(await blocks()).toHaveLength(1);
    fireEvent.click(remove);
    await waitFor(async () => expect(await blocks()).toHaveLength(0));
  });
});
