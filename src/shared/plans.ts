/**
 * Maintenance plans, edited by the owner (src/content/plans.json, Pages CMS "Maintenance plans"). Used by the
 * site, the Manager and the Worker. PLANS holds every plan so an existing member always shows its name;
 * OFFERED_PLANS is what can be advertised or newly added (empty when the main switch is off).
 */
import plansRaw from "../content/plans.json";
import { fillFile } from "../../scripts/content-shapes.mjs";

const file = fillFile("plans", plansRaw);

export const PLANS = file.plans
  .filter((p) => p.id)
  .map((p) => ({
    id: p.id,
    label: p.name.trim() || "Maintenance plan",
    visitsPerMonth: p.visitsPerMonth,
    /** Per visit, by vehicle size: text dollars as the owner typed them. */
    prices: p.prices,
    offered: file.offered && p.offered && !!p.name.trim(),
  }));
export const OFFERED_PLANS = PLANS.filter((p) => p.offered);
export const planById = (id: string) => PLANS.find((p) => p.id === id);

export interface NextVisitDto {
  /** YYYY-MM-DD and a display time, Georgia. */
  date: string;
  time: string;
  /** The price agreed for that visit, when Bob entered one. Still an estimate. */
  priceCents?: number | null;
}
export interface PlanStatusDto {
  plan: string;
  visitsPerMonth: number;
  visitsLeft: number;
  next: NextVisitDto | null;
  paused: boolean;
}
export interface MemberDto extends PlanStatusDto {
  planId: string;
  token: string;
}
export interface LastVisitDto {
  service: string;
  date: string;
  /** Price category of that visit's vehicle, "" when unknown. */
  vehicle: string;
  /** Add-on ids from Bob's quote for that visit, else from the request. No prices: today's apply. */
  extraIds: string[];
  /** Extra work Bob wrote on the quote, "" when none. */
  also: string;
}
export interface PublicPlanDto extends PlanStatusDto {
  firstName: string;
  last: LastVisitDto | null;
}

/** Answer to the returning-customer lookup: deliberately nothing that identifies or locates the person further. */
export interface LookupMatchDto {
  firstName: string;
  last: { service: string; vehicle: string; extraIds: string[] } | null;
}
