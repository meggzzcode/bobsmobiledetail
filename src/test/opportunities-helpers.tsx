import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { routeTree } from "@/routeTree.gen";

/**
 * Like growth-helpers' renderAt, but mounts into document.body itself. The sheets and menus are portalled
 * to body, and React's event system loops forever in jsdom when a portal container is the PARENT of the
 * root container (a click after any sheet has opened never returns). Mounting on body avoids that.
 */
export async function renderOnBody(path: string) {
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
    { container: document.body },
  );
  return { router, queryClient, ...utils };
}
