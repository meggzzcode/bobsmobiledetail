import { createFileRoute } from "@tanstack/react-router";
import { AddRecordForm } from "@/components/manager/AddRecordForm";
import { managerHead } from "@/components/manager/ui";

type Search = { kind?: "quote" | "partnership" };

/** Owner adds a lead or partnership by hand (only the form type is in the URL, never a person's details). */
export const Route = createFileRoute("/manager/add")({
  validateSearch: (s: Record<string, unknown>): Search =>
    s["kind"] === "partnership" || s["kind"] === "quote" ? { kind: s["kind"] } : {},
  head: () => managerHead("Add"),
  component: AddPage,
});

function AddPage() {
  const { kind = "quote" } = Route.useSearch();
  return <AddRecordForm key={kind} initialKind={kind} />;
}
