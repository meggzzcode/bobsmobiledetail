import { OPAQUE_ID, opaqueIdParam } from "@/features/manager/links";
import { OPPORTUNITY_FILTERS, type OpportunityFilter } from "@/shared/opportunities";

/**
 * ONE static page: /manager/opportunities/?filter=…&id=… . The id is the opaque customer-record code
 * (never a name, phone or email); `panel=settings` opens the settings area.
 */
export interface OpportunitySearch {
  filter?: OpportunityFilter;
  id?: string;
  panel?: "settings";
}

export function opportunitySearch(s: Record<string, unknown>): OpportunitySearch {
  const out: OpportunitySearch = {};
  const filter = OPPORTUNITY_FILTERS.find((f) => f === s["filter"]);
  if (filter && filter !== "all") out.filter = filter;
  const id = opaqueIdParam(s["id"]);
  if (id) out.id = id;
  if (s["panel"] === "settings") out.panel = "settings";
  return out;
}

export { OPAQUE_ID };

export const opportunitiesLink = (extra: OpportunitySearch = {}) => ({
  to: "/manager/opportunities" as const,
  search: extra,
});
