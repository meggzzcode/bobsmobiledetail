import { createFileRoute, Link } from "@tanstack/react-router";
import { VisitForm } from "@/components/growth/VisitForm";
import { LoadGate, managerHead } from "@/components/manager/ui";
import { useInquiry } from "@/features/manager/source";

export const Route = createFileRoute("/manager/visits/new/$partnerId")({
  head: () => managerHead("Arrange a visit"),
  component: Page,
});

function Page() {
  const { partnerId } = Route.useParams();
  const q = useInquiry(partnerId);
  const name = q.inquiry?.kind === "partnership" ? q.inquiry.org || q.inquiry.name : "";
  return (
    <div className="space-y-6 lg:max-w-3xl">
      <div className="space-y-2">
        <Link
          to="/manager/partners/$id"
          params={{ id: partnerId }}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-ink underline underline-offset-4"
        >
          ← {name || "Partnership"}
        </Link>
        <h1 className="font-display text-[2.2rem] font-bold leading-none text-ink">Arrange a visit</h1>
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
