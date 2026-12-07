import { createFileRoute } from "@tanstack/react-router";
import { GrowthHome } from "@/components/growth/GrowthHome";
import { managerHead } from "@/components/manager/head";
import { useHydrated } from "@/hooks/use-hydrated";
import { growthSearch } from "@/features/manager/links";

/** One static page, three views: ?section=partnerships | find | promote (see features/manager/links.ts). */
export const Route = createFileRoute("/manager/growth")({
  validateSearch: growthSearch,
  head: () => managerHead("Grow My Business"),
  component: Page,
});

function Page() {
  // The prerendered page is the overview. Until the browser has hydrated, render exactly that, so
  // a direct open of ?section=… never mismatches the static HTML.
  const hydrated = useHydrated();
  const search = Route.useSearch();
  return <GrowthHome search={hydrated ? search : {}} />;
}
