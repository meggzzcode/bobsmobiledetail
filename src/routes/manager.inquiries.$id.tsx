import { createFileRoute } from "@tanstack/react-router";
import { InquiryDetail } from "@/components/manager/InquiryDetail";
import { managerHead } from "@/components/manager/head";

/** Demonstration route: sample inquiry ids are prerendered. Live builds use /manager/inquiry?id=… */
export const Route = createFileRoute("/manager/inquiries/$id")({
  head: () => managerHead("Inquiry details"),
  component: DemoInquiry,
});

function DemoInquiry() {
  return <InquiryDetail id={Route.useParams().id} />;
}
