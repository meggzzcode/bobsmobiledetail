import { createFileRoute, Link } from "@tanstack/react-router";
import { VisitForm } from "@/components/growth/VisitForm";
import { MissingRecord } from "@/components/growth/MissingRecord";
import { managerHead } from "@/components/manager/head";
import { LoadGate } from "@/components/manager/ui";
import { useInquiry } from "@/features/manager/source";
import { opaqueIdParam, partnerLink } from "@/features/manager/links";
import { useHydrated } from "@/hooks/use-hydrated";

/** One static page; the partnership id travels as ?partnerId= (see features/manager/links.ts). */
export const Route = createFileRoute("/manager/visit-new")({
  validateSearch: (s: Record<string, unknown>): { partnerId?: string } => {
    const partnerId = opaqueIdParam(s["partnerId"]);
    return partnerId ? { partnerId } : {};
  },
  head: () => managerHead("Arrange a visit"),
  component: Page,
});

function Page() {
  const partnerId = opaqueIdParam(Route.useSearch().partnerId); // re-validated: the router keeps the raw value
  const hydrated = useHydrated();
  if (!hydrated) return null;
  return partnerId ? <Arrange partnerId={partnerId} /> : <MissingRecord what="partnership" />;
}

function Arrange({ partnerId }: { partnerId: string }) {
  const q = useInquiry(partnerId);
  const name = q.inquiry?.kind === "partnership" ? q.inquiry.org || q.inquiry.name : "";
  return (
    <div className="space-y-6 lg:max-w-3xl">
      <div className="space-y-2">
        <Link
          {...partnerLink(partnerId)}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-ink underline underline-offset-4"
        >
          ← {name || "Partnership"}
        </Link>
        <h1 className="font-display text-[2.2rem] font-bold leading-none text-ink">
          Arrange a visit
        </h1>
      </div>
      <LoadGate list={{ state: q.state, authExpired: q.authExpired, retry: q.retry }}>
        {name ? (
          <VisitForm partnerId={partnerId} partnerName={name} mode={{ kind: "new" }} />
        ) : (
          <p className="text-ink">That partnership could not be found.</p>
        )}
      </LoadGate>
    </div>
  );
}
