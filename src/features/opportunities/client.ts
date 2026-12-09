/**
 * Plain request functions for the owner opportunities API (no React). The hooks call these, and the
 * contract test runs them against the real Worker handler, so request and response shapes cannot drift.
 */
import { ownerApi } from "@/features/manager/source";
import {
  DEFAULT_OPPORTUNITY_SETTINGS,
  OPPORTUNITY_API,
  isSettingsValid,
  type OpportunityActionRequest,
  type OpportunityFilter,
  type OpportunityList,
  type OpportunitySettings,
  type OpportunitySummary,
} from "@/shared/opportunities";

export const OPPORTUNITY_PAGE_SIZE = 20;

export function fetchOpportunityPage(
  filter: OpportunityFilter,
  cursor: string,
  limit = OPPORTUNITY_PAGE_SIZE,
): Promise<OpportunityList> {
  const sp = new URLSearchParams({ limit: String(limit) });
  if (filter !== "all") sp.set("filter", filter);
  if (cursor) sp.set("cursor", cursor);
  return ownerApi<OpportunityList>(`${OPPORTUNITY_API.list}?${sp}`);
}

export const fetchOpportunitySummary = () => ownerApi<OpportunitySummary>(OPPORTUNITY_API.summary);

export async function fetchRestriction(inquiryId: string): Promise<boolean> {
  const r = await ownerApi<{ restricted: boolean }>(
    `${OPPORTUNITY_API.restriction}?inquiryId=${encodeURIComponent(inquiryId)}`,
  );
  return r.restricted === true;
}

export const postOpportunityAction = (body: OpportunityActionRequest) =>
  ownerApi<{ ok: boolean; key: string; state: string; untilDate?: string; applied: boolean }>(
    OPPORTUNITY_API.action,
    { method: "POST", body: JSON.stringify(body) },
  );

export const postRestriction = (v: { inquiryId: string; restricted: boolean }) =>
  ownerApi<{ ok: boolean; inquiryId: string; restricted: boolean }>(OPPORTUNITY_API.restriction, {
    method: "POST",
    body: JSON.stringify(v),
  });

export async function fetchOpportunitySettings(): Promise<OpportunitySettings> {
  const r = await ownerApi<{ settings?: unknown } & Record<string, unknown>>(
    OPPORTUNITY_API.settings,
  );
  const s = r.settings ?? r;
  return isSettingsValid(s) ? s : DEFAULT_OPPORTUNITY_SETTINGS;
}

export async function putOpportunitySettings(s: OpportunitySettings): Promise<OpportunitySettings> {
  const r = await ownerApi<{ settings?: unknown }>(OPPORTUNITY_API.settings, {
    method: "PUT",
    body: JSON.stringify(s),
  });
  return isSettingsValid(r.settings) ? r.settings : s;
}
