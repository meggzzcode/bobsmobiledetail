import { createFileRoute } from "@tanstack/react-router";
import { PartnerWorkspace } from "@/components/growth/PartnerWorkspace";
import { managerHead } from "@/components/manager/ui";

export const Route = createFileRoute("/manager/partners/$id")({
  head: () => managerHead("Partnership"),
  component: Page,
});

function Page() {
  return <PartnerWorkspace id={Route.useParams().id} />;
}
