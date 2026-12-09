/** Customer Opportunities: the shared contract is the single source of truth for every type. */
export * from "@/shared/opportunities";

export type LoadState = "loading" | "ready" | "error";

/** What the page needs from either data source (live Worker or the in-memory demo). */
export interface OpportunityView {
  state: LoadState;
  authExpired: boolean;
  cards: import("@/shared/opportunities").OpportunityCard[];
  counts: import("@/shared/opportunities").OpportunityList["counts"];
  settings: import("@/shared/opportunities").OpportunitySettings;
  hasMore: boolean;
  loadingMore: boolean;
  loadMore: () => void;
  retry: () => void;
}
