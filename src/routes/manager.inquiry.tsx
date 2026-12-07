import { createFileRoute } from "@tanstack/react-router";
import { InquiryDetail } from "@/components/manager/InquiryDetail";
import { managerHead } from "@/components/manager/head";
import { useHydrated } from "@/hooks/use-hydrated";

/**
 * Live detail page: one static page, the inquiry reference travels as ?id= (an opaque code like
 * Q-7K3M9XQA — never a name, phone number or email). The record itself is fetched from the
 * protected API after hydration.
 */
export const Route = createFileRoute("/manager/inquiry")({
  validateSearch: (s: Record<string, unknown>): { id?: string } =>
    typeof s["id"] === "string" ? { id: s["id"].slice(0, 20) } : {},
  head: () => managerHead("Inquiry details"),
  component: InquiryPage,
});

function InquiryPage() {
  const { id } = Route.useSearch();
  const hydrated = useHydrated();
  return <InquiryDetail id={hydrated && id ? id : ""} />;
}
