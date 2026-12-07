import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { vi } from "vitest";
import { resetManager } from "@/features/manager/store";
import { resetDemoScheduling, setDemoClock } from "@/features/scheduling/demo";
import { routeTree } from "@/routeTree.gen";

export const NOW = new Date("2026-12-07T15:00:00.000Z"); // Monday 10:00 in Georgia

/** Fixed clock for the demo client and for `new Date()` in screens; timers stay real. */
export function freezeClock(at: Date = NOW) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(at);
  setDemoClock(() => new Date());
  resetManager();
  resetDemoScheduling();
}
export function unfreezeClock() {
  vi.useRealTimers();
  setDemoClock(null);
}

/** Renders the real route tree (Manager layout included) at `path`, in demo mode. */
export async function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  await router.load();
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, queryClient, ...utils };
}
