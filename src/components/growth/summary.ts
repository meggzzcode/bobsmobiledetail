import type { PartnerInquiry } from "@/features/manager/types";
import { attention, groupVisits } from "@/features/toolkit/growth-model";
import { effectiveStage, followUpBucket } from "@/shared/outbound";
import { todayInGeorgia } from "@/shared/inquiry";
import type { VisitWithAppointments } from "@/shared/scheduling-types";

/** Counts used by the Growth overview, from the same rules as the list below. */
export function partnershipSummary(
  partnerships: PartnerInquiry[],
  visits: VisitWithAppointments[],
) {
  const nameOf = (id: string) => {
    const p = partnerships.find((x) => x.id === id);
    return p ? p.org || p.name : "Community";
  };
  const g = groupVisits(visits);
  const needs = attention(visits, nameOf);
  const dueFollowUps = partnerships.filter(isDueFollowUp);
  return {
    total: partnerships.length,
    decisions: needs.length,
    followUps: dueFollowUps.length,
    upcoming: g.confirmed.length,
    proposed: g.proposed.length,
  };
}

export function isDueFollowUp(p: PartnerInquiry): boolean {
  if (!p.followUpDate || p.status === "closed" || p.status === "completed") return false;
  if (effectiveStage(p.extras?.stage ?? null, p.status) === "not_proceeding") return false;
  const b = followUpBucket(p.followUpDate, todayInGeorgia());
  return b === "overdue" || b === "today";
}
