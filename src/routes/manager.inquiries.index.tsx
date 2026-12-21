import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { useInquirySearch } from "@/features/manager/source";
import {
  FILTERS,
  HIDDEN_FILTERS,
  KIND_FILTERS,
  ORIGIN_FILTERS,
  type InquiryFilter,
  type KindFilter,
  type OriginFilter,
} from "@/features/manager/types";
import { managerHead } from "@/components/manager/head";
import { InquiryRow, LoadGate } from "@/components/manager/ui";
import { ExportButton } from "@/components/manager/ExportButton";
import { btn } from "@/components/site/btn";
import { useHydrated } from "@/hooks/use-hydrated";

type Search = { filter?: InquiryFilter; kind?: KindFilter; origin?: OriginFilter };

export const Route = createFileRoute("/manager/inquiries/")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const out: Search = {};
    const f = s["filter"];
    // "finished" (completed + closed) and "dated" (every scheduled follow-up) have no chip but stay valid
    // for shared or older addresses.
    if ((FILTERS.some((x) => x.id === f) || HIDDEN_FILTERS.some((x) => x.id === f)) && f !== "all")
      out.filter = f as InquiryFilter;
    const k = s["kind"];
    if (KIND_FILTERS.some((x) => x.id === k && k !== "all")) out.kind = k as KindFilter;
    const o = s["origin"];
    if (ORIGIN_FILTERS.some((x) => x.id === o && o !== "all")) out.origin = o as OriginFilter;
    return out;
  },
  head: () => managerHead("Inquiries"),
  component: InquiriesPage,
});

const EMPTY: Record<InquiryFilter, string> = {
  all: "No inquiries yet. When a customer or business contacts you through the website, it shows up here. You can also add your own with the Add button.",
  new: "No new inquiries right now. You're all caught up.",
  "follow-up": "No open inquiries are at the contacted or quote provided stage right now.",
  due: "No follow-ups are due today. Nothing is overdue.",
  arranged: "No appointments are agreed right now. Use Arrange appointment on any customer.",
  completed: "No completed inquiries yet. When you mark a job Completed it is listed here.",
  closed:
    "No closed inquiries. Closed means an inquiry ended without a completed service, such as a customer who declined or never replied.",
  finished: "Nothing has been completed or closed yet.",
  dated: "No follow-ups are scheduled. Open any record and pick a follow-up date.",
};

/** Search text waits for a short pause in typing before it is used. */
function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function InquiriesPage() {
  // The prerendered page has no query string: use defaults until hydrated so the first client render
  // matches the static HTML (a shared ?filter= link would otherwise cause a hydration mismatch).
  const hydrated = useHydrated();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const { filter = "all", kind = "all", origin = "all" } = hydrated ? search : {};
  /** Chip links keep the other filters and change one. */
  const searchFor = (
    p: Partial<{ filter: InquiryFilter; kind: KindFilter; origin: OriginFilter }>,
  ) => {
    const v = { filter, kind, origin, ...p };
    return {
      ...(v.filter === "all" ? {} : { filter: v.filter }),
      ...(v.kind === "all" ? {} : { kind: v.kind }),
      ...(v.origin === "all" ? {} : { origin: v.origin }),
    };
  };
  const extraActive = (kind !== "all" ? 1 : 0) + (origin !== "all" ? 1 : 0);
  const [panelOpen, setPanelOpen] = useState(false);
  useEffect(() => {
    if (extraActive) setPanelOpen(true);
  }, [extraActive]);
  // The search text lives in component state only: customer names/numbers never go into the URL.
  const [text, setText] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  // Home's "Search customers" link arrives with #search: put the cursor in the box.
  useEffect(() => {
    if (hydrated && window.location.hash === "#search") searchRef.current?.focus();
  }, [hydrated]);
  const q = useDebounced(text.trim(), 300);
  const searching = q.length > 0;
  const source = useInquirySearch({ q, filter, kind, origin });
  const settling = text.trim() !== q;
  const resultLine = searching
    ? `${source.total} ${source.total === 1 ? "result" : "results"} for “${q}”`
    : source.total
      ? `Showing ${source.inquiries.length} of ${source.total}`
      : "";
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="h-section text-ink">Inquiries</h1>
        <Link
          to="/manager/inquiries/new"
          search={kind === "partnership" ? { kind } : {}}
          data-testid="add-record"
          className={btn({ variant: "primary", size: "sm", className: "shrink-0" })}
        >
          <Plus className="size-4" aria-hidden="true" /> Add
        </Link>
      </div>
      <div className="-mx-4 space-y-2 bg-paper px-4 py-1 lg:sticky lg:top-14 lg:z-20 lg:mx-0 lg:px-0 lg:py-2">
        <div>
          <label htmlFor="inq-search" className="sr-only">
            Search by name, organization, phone, email or reference
          </label>
          <div className="flex items-start gap-2">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-ink"
                aria-hidden="true"
              />
              <input
                id="inq-search"
                ref={searchRef}
                type="search"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                maxLength={80}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Search customers"
                className="block min-h-12 w-full rounded-md border border-input bg-white pl-10 pr-11 text-base text-ink placeholder:text-muted-ink focus:border-teal-deep"
              />
              {text && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setText("")}
                  className="absolute right-0.5 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-md text-slate"
                >
                  <X className="size-5" aria-hidden="true" />
                </button>
              )}
            </div>
            <button
              type="button"
              aria-expanded={panelOpen}
              aria-controls="inq-more-filters"
              onClick={() => setPanelOpen((o) => !o)}
              data-testid="more-filters"
              className={`inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-md border px-3 text-sm font-semibold ${extraActive ? "border-teal-deep bg-teal-deep/10 text-teal-deep" : "border-input bg-white text-ink"}`}
            >
              <SlidersHorizontal className="size-4" aria-hidden="true" />
              Filters{extraActive ? ` (${extraActive})` : ""}
            </button>
          </div>
        </div>
        <nav aria-label="Filter inquiries" className="-mx-4 overflow-x-auto px-4">
          <ul className="flex gap-1.5">
            {[...FILTERS, ...HIDDEN_FILTERS.filter((h) => h.id === filter)].map((f) => {
              const active = f.id === filter;
              return (
                <li key={f.id} className="shrink-0">
                  <Link
                    to="/manager/inquiries"
                    search={searchFor({ filter: f.id })}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold ${active ? "border-teal-deep bg-teal-deep text-white" : "border-line-light bg-white text-ink"}`}
                  >
                    {f.label}{" "}
                    <span className={active ? "text-white/85" : "text-muted-ink"}>
                      {source.counts[f.id]}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        {panelOpen && (
          <div
            id="inq-more-filters"
            role="group"
            aria-label="More filters"
            className="grid grid-cols-2 gap-2"
          >
            <div className="space-y-1">
              <label htmlFor="f-kind" className="text-xs font-medium text-slate">
                Type
              </label>
              <select
                id="f-kind"
                value={kind}
                onChange={(e) =>
                  void navigate({
                    to: "/manager/inquiries",
                    search: searchFor({ kind: e.target.value as KindFilter }),
                  })
                }
                className="block min-h-11 w-full rounded-md border border-input bg-white px-2 text-sm text-ink"
              >
                {KIND_FILTERS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="f-origin" className="text-xs font-medium text-slate">
                Source
              </label>
              <select
                id="f-origin"
                value={origin}
                onChange={(e) =>
                  void navigate({
                    to: "/manager/inquiries",
                    search: searchFor({ origin: e.target.value as OriginFilter }),
                  })
                }
                className="block min-h-11 w-full rounded-md border border-input bg-white px-2 text-sm text-ink"
              >
                {ORIGIN_FILTERS.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>
      <p role="status" aria-live="polite" className="min-h-5 text-sm text-slate">
        {source.state === "ready" && !settling ? resultLine : ""}
      </p>
      <LoadGate list={source}>
        {source.inquiries.length ? (
          <>
            <ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
              {source.inquiries.map((i) => (
                <li key={i.id}>
                  <InquiryRow i={i} />
                </li>
              ))}
            </ul>
            {source.hasMore && (
              <button
                type="button"
                onClick={source.loadMore}
                disabled={source.loadingMore}
                className={`${btn({ variant: "outlineLight", size: "sm" })} w-full`}
              >
                {source.loadingMore
                  ? "Loading…"
                  : `Load more (${source.total - source.inquiries.length} left)`}
              </button>
            )}
          </>
        ) : (
          <div className="space-y-4 rounded-lg border border-dashed border-line-light bg-white p-8 text-center text-slate">
            <p>
              {searching
                ? "No inquiries match that search. Try part of a name, a phone number, an email or a reference starting with Q- or P-."
                : kind !== "all" || origin !== "all"
                  ? "Nothing here yet for these filters."
                  : EMPTY[filter]}
            </p>
            {searching ? (
              <button
                type="button"
                onClick={() => setText("")}
                className={btn({ variant: "outlineLight", size: "sm" })}
              >
                Clear search
              </button>
            ) : filter === "all" && kind === "all" && origin === "all" ? (
              <Link to="/manager/inquiries/new" className={btn({ variant: "primary", size: "sm" })}>
                <Plus className="size-4" aria-hidden="true" /> Add a customer
              </Link>
            ) : null}
          </div>
        )}
      </LoadGate>
      <div className="border-t border-line-light pt-4">
        <ExportButton />
      </div>
    </div>
  );
}
