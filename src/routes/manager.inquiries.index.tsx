import { createFileRoute, Link } from "@tanstack/react-router";
import { useInquiries } from "@/features/manager/source";
import { FILTERS, matchesFilter, type InquiryFilter } from "@/features/manager/types";
import { InquiryRow, LoadGate, managerHead } from "@/components/manager/ui";

type Search = { filter?: InquiryFilter };

export const Route = createFileRoute("/manager/inquiries/")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const f = s["filter"];
    return FILTERS.some((x) => x.id === f && f !== "all") ? { filter: f as InquiryFilter } : {};
  },
  head: () => managerHead("Inquiries"),
  component: InquiriesPage,
});

const EMPTY: Record<InquiryFilter, string> = {
  all: "No inquiries yet. When a customer or business contacts you through the website, it shows up here.",
  new: "No new inquiries right now. You're all caught up.",
  "follow-up": "Nothing is waiting on a follow-up.",
  closed: "No closed inquiries yet.",
};

function InquiriesPage() {
  const { filter = "all" } = Route.useSearch();
  const source = useInquiries();
  const all = source.inquiries;
  const list = all.filter((i) => matchesFilter(i.status, filter));
  return (
    <div className="space-y-5">
      <h1 className="font-display text-[2.4rem] font-extrabold leading-none text-ink">
        Customer inquiries
      </h1>
      <nav aria-label="Filter inquiries" className="-mx-4 overflow-x-auto px-4">
        <ul className="flex gap-2">
          {FILTERS.map((f) => {
            const active = f.id === filter;
            const count = all.filter((i) => matchesFilter(i.status, f.id)).length;
            return (
              <li key={f.id} className="shrink-0">
                <Link
                  to="/manager/inquiries"
                  search={f.id === "all" ? {} : { filter: f.id }}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-full border-2 px-4 text-sm font-semibold ${active ? "border-ink bg-ink text-white" : "border-line-light bg-white text-ink"}`}
                >
                  {f.label} <span className={active ? "text-teal" : "text-slate/75"}>{count}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <LoadGate list={source}>
        {list.length ? (
          <ul className="space-y-2">
            {list.map((i) => (
              <li key={i.id}>
                <InquiryRow i={i} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-lg border border-dashed border-line-light bg-white p-8 text-center text-slate/80">
            {EMPTY[filter]}
          </p>
        )}
      </LoadGate>
    </div>
  );
}
