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
  /** What Bob charged, in cents, when he recorded it. */
  amountCents: number | null;
}
export interface PublicPlanDto extends PlanStatusDto {
  firstName: string;
  last: LastVisitDto | null;
}
