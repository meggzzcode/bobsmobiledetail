import { createFileRoute } from "@tanstack/react-router";
import { AddRecordForm } from "@/components/manager/AddRecordForm";
import { managerHead } from "@/components/manager/head";
import { useHydrated } from "@/hooks/use-hydrated";

type Search = { kind?: "quote" | "partnership" };

/** Owner adds a lead or partnership by hand (only the form type is in the URL, never a person's details). */
export const Route = createFileRoute("/manager/inquiries/new")({
  validateSearch: (s: Record<string, unknown>): Search =>
    s["kind"] === "partnership" || s["kind"] === "quote" ? { kind: s["kind"] } : {},
  head: () => managerHead("Add"),
  component: AddPage,
});

function AddPage() {
  const search = Route.useSearch();
  // The prerendered page has no query string: use it until hydrated so the first client render matches.
  const hydrated = useHydrated();
  const kind = hydrated ? (search.kind ?? "quote") : "quote";
  return <AddRecordForm key={kind} initialKind={kind} />;
}
