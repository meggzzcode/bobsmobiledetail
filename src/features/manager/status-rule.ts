import type { InquiryStatus } from "./types";

export type StatusRule =
  | { kind: "plain"; hint?: undefined }
  | { kind: "arrange" | "complete" | "blocked" | "record-quote"; hint: string }
  | { kind: "plain"; hint: string };

/**
 * What choosing a status means for a customer record (the Worker enforces the same rules on every API path):
 *  - Appointment agreed needs an appointment on the schedule: with none, it opens "Arrange appointment";
 *  - Completed with an open appointment opens "Complete job" for it; with none it records work that was never
 *    scheduled (nothing is forced through the other stages);
 *  - Quote provided needs the price the customer was given: with no recorded quote, choosing it opens a short
 *    "what price did you give?" step (covers a quote given by phone or in person), and the status changes when
 *    that is recorded. The label is never changed on its own, so "Quote provided" never sits beside "No quote yet";
 *  - Completed / Closed cannot be chosen while an appointment is still open, and an agreed record is not moved
 *    back to New / Contacted / Quote provided while its appointment exists: finish or cancel it first.
 */
export function statusRule(
  st: InquiryStatus,
  cur: InquiryStatus,
  sched: { upcoming: unknown[]; any: boolean },
  /** True when the owner has already recorded giving the customer a price (quote status "communicated"). */
  quoteProvided = false,
): StatusRule {
  const open = sched.any || sched.upcoming.length > 0;
  if (st === "quoted" && !quoteProvided && !(cur === "agreed" && open))
    return {
      kind: "record-quote",
      hint: "Asks for the price you gave. The status changes when you record it.",
    };
  if (st === "agreed")
    return open
      ? { kind: "plain" }
      : {
          kind: "arrange",
          hint: "There is no appointment yet. This opens Arrange appointment; the status changes when you save it.",
        };
  if (st === "completed")
    return sched.upcoming.length > 0
      ? { kind: "complete", hint: "Opens Complete job for this customer's appointment." }
      : open
        ? {
            kind: "blocked",
            hint: "Complete the resident booking from its community visit first.",
          }
        : { kind: "plain", hint: "Also for work that was never scheduled." };
  if (st === "closed")
    return open
      ? { kind: "blocked", hint: "Complete or cancel the appointment first." }
      : { kind: "plain" };
  if (cur === "agreed" && open)
    return {
      kind: "blocked",
      hint: "Cancel the appointment first (the status then updates by itself).",
    };
  return { kind: "plain" };
}
