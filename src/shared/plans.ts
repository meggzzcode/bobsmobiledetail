/** Membership plans. SAMPLE plans for the preview only: replace with Bob's real ones before any release. */
export const PLANS = [
  { id: "monthly", label: "Monthly (sample plan)", visitsPerMonth: 1 },
  { id: "twice-monthly", label: "Twice a month (sample plan)", visitsPerMonth: 2 },
] as const;

export type PlanId = (typeof PLANS)[number]["id"];
export const planById = (id: string) => PLANS.find((p) => p.id === id);

export interface NextVisitDto {
  /** YYYY-MM-DD and a display time, Georgia. */
  date: string;
  time: string;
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
