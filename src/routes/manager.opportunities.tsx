import { createFileRoute } from "@tanstack/react-router";
import { OpportunitiesPage } from "@/components/opportunities/OpportunitiesPage";
import { managerHead } from "@/components/manager/head";
import { useHydrated } from "@/hooks/use-hydrated";
import { opportunitySearch } from "@/features/opportunities/links";

/**
 * Customer opportunities: ONE static page. The chip travels as ?filter= and the open customer as ?id=
 * (an opaque record code, never a name, phone or email).
 */
export const Route = createFileRoute("/manager/opportunities")({
  validateSearch: opportunitySearch,
  head: () => managerHead("Customer opportunities"),
  component: Page,
});

function Page() {
  // The prerendered page is the neutral shell: nothing about customers is known at build time, and
  // no amount ever appears in the static HTML. Customer data renders only after hydration.
  const hydrated = useHydrated();
  const search = Route.useSearch();
  return hydrated ? <OpportunitiesPage search={search} /> : <OpportunitiesShell />;
}

function OpportunitiesShell() {
  return (
    <div className="space-y-1 lg:max-w-3xl">
      <h1 className="font-display text-[2.4rem] font-bold leading-none text-ink">
        Customer opportunities
      </h1>
      <p className="pt-1 text-slate">
        Find your next job through customers and businesses that already know you.
      </p>
    </div>
  );
}
