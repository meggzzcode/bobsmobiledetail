import { createFileRoute } from "@tanstack/react-router";
import { PartnerWorkspace } from "@/components/growth/PartnerWorkspace";
import { MissingRecord } from "@/components/growth/MissingRecord";
import { managerHead } from "@/components/manager/head";
import { useHydrated } from "@/hooks/use-hydrated";
import { opaqueIdParam } from "@/features/manager/links";

/** One static page; the partnership id travels as ?id= (see features/manager/links.ts). */
export const Route = createFileRoute("/manager/partner")({
  validateSearch: (s: Record<string, unknown>): { id?: string } => {
    const id = opaqueIdParam(s["id"]);
    return id ? { id } : {};
  },
  head: () => managerHead("Partnership"),
  component: Page,
});

function Page() {
  // The router keeps the raw query value next to the validated one, so validate again here.
  const id = opaqueIdParam(Route.useSearch().id);
  const hydrated = useHydrated();
  if (!hydrated) return null;
  return id ? <PartnerWorkspace id={id} /> : <MissingRecord what="partnership" />;
}
