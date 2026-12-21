import { QueryClient, timeoutManager } from "@tanstack/react-query";

const isPrerendering = typeof process !== "undefined" && process.env["TSS_PRERENDERING"] === "true";
if (isPrerendering) {
  timeoutManager.setTimeoutProvider({
    setTimeout: (cb, ms) => {
      const id = setTimeout(cb, ms);
      (id as unknown as { unref?: () => void }).unref?.();
      return id;
    },
    clearTimeout: (id) => clearTimeout(id),
    setInterval: (cb, ms) => {
      const id = setInterval(cb, ms);
      (id as unknown as { unref?: () => void }).unref?.();
      return id;
    },
    clearInterval: (id) => clearInterval(id),
  });
}
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { STEP_STATE_KEY } from "@/features/quote/flow";

export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  // Owner changes fail at once when offline (the screen then says "not saved") instead of waiting silently in memory.
  const queryClient = new QueryClient({ defaultOptions: { mutations: { networkMode: "always" } } });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    // A quote step entry (pushed by the quote flow) must not be scrolled to the top by the router a frame after
    // the flow has scrolled to the field it is focusing: the flow places the scroll itself on every step change.
    scrollRestoration: ({ location }) =>
      (location.state as unknown as Record<string, unknown> | undefined)?.[STEP_STATE_KEY] ===
      undefined,
    // "preserve" lets the static prerender (which requests /path/) render without a redirect loop.
    trailingSlash: "preserve",
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
  });

  return router;
};
