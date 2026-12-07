import { createFileRoute } from "@tanstack/react-router";
import { VisitReview } from "@/components/growth/VisitReview";
import { managerHead } from "@/components/manager/ui";

export const Route = createFileRoute("/manager/visits/$id")({
  head: () => managerHead("Community visit"),
  component: Page,
});

function Page() {
  return <VisitReview id={Route.useParams().id} />;
}
