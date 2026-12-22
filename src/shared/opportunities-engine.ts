/**
 * Customer Opportunities: pure rules engine (site demo store + Worker). No storage, no clock, no network,
 * no randomness: the same input always gives the same cards in the same order. Facts only: a missing or
 * unreliable date means "no opportunity" (cautious omission), and nothing is ever inferred or invented.
 *
 * Categories (contract: src/shared/opportunities.ts):
 *  returning   last completed service is `returningDays` or more ago
 *  maintenance customer asked for recurring care and `maintenanceDays` passed since the last service
 *  quote       a quote the owner actually communicated is `quoteDays` or more old, nothing booked
 *  vehicle     the customer said they have another vehicle; the first job is done or quoted; nothing booked
 *  partner     a partnership whose last completed visit is `partnerDays` or more ago, no visit planned
 *  review      completed within `reviewWindowDays`, once per job, only when a review destination exists
 *  referral    at least `referralMinJobs` completed jobs (lowest priority; never claims satisfaction)
 *
 * Consolidation: only records with the SAME name AND (same phone OR same email) are one customer.
 * Everything else stays a separate card and is reported through `possibleRelated` (a count, never a merge).
 */
import {
  CATEGORY_PRIORITY,
  filterOf,
  type ContactMethod,
  type EngineInput,
  type EngineRecord,
  type OpportunityCard,
  type OpportunityCategory,
  type OpportunityFilter,
  type OpportunityReason,
} from "./opportunities";

/* ------------------------------------------------------------------ dates (pure, no timezone) */

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar date in YYYY-MM-DD form (2026-02-30 is not one). */
export function isIsoDate(s: unknown): s is string {
  if (typeof s !== "string") return false;
  const m = ISO.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  return (
    d.getUTCFullYear() === +m[1]! && d.getUTCMonth() === +m[2]! - 1 && d.getUTCDate() === +m[3]!
  );
}

const dayNumber = (s: string): number => {
  const m = ISO.exec(s)!;
  return Math.round(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!) / 86_400_000);
};

/** Whole days from `from` to `to` (negative when `to` is earlier). Both must be real ISO dates. */
export const daysBetween = (from: string, to: string): number => dayNumber(to) - dayNumber(from);

const ago = (n: number) => (n === 0 ? "today" : n === 1 ? "1 day ago" : `${n} days ago`);

/* ------------------------------------------------------------------ state holds */

type Hold = "none" | "hidden";

/** Applies the persisted owner state for one reason key. Terminal states never regenerate that key. */
function holdOf(input: EngineInput, key: string): Hold {
  const st = input.state.byKey[key];
  if (!st) return "none";
  if (st.state === "snoozed") {
    // Hidden until the snooze date; on that date the reason is re-evaluated like any other.
    return isIsoDate(st.untilDate) && input.today >= st.untilDate ? "none" : "hidden";
  }
  if (st.state === "available") return "none";
  return "hidden"; // dismissed, reached_out, resolved, suppressed
}

/* ------------------------------------------------------------------ grouping */

const normName = (n: string) => n.trim().toLowerCase().replace(/\s+/g, " ");

interface Group {
  members: EngineRecord[]; // sorted by id
  cardId: string;
}

function groupRecords(records: EngineRecord[]): Group[] {
  const sorted = [...records].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const parent = sorted.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  const seen = new Map<string, number>();
  sorted.forEach((r, i) => {
    if (r.kind !== "quote") return; // a partnership record is its own card
    const name = normName(r.name);
    if (!name) return;
    for (const k of [
      r.phoneNorm ? `${name}|p|${r.phoneNorm}` : "",
      r.emailNorm ? `${name}|e|${r.emailNorm}` : "",
    ]) {
      if (!k) continue;
      const j = seen.get(k);
      if (j === undefined) seen.set(k, i);
      else parent[find(i)] = find(j);
    }
  });
  const by = new Map<number, EngineRecord[]>();
  sorted.forEach((r, i) => {
    const root = find(i);
    const list = by.get(root) ?? [];
    list.push(r);
    by.set(root, list);
  });
  return [...by.values()].map((members) => ({ members, cardId: members[0]!.id }));
}

/** How many OTHER quote records share this group's name, phone or email (never merged, only counted). */
function relatedCounts(groups: Group[]): Map<string, number> {
  const byName = new Map<string, Set<string>>();
  const byPhone = new Map<string, Set<string>>();
  const byEmail = new Map<string, Set<string>>();
  const add = (m: Map<string, Set<string>>, k: string, id: string) => {
    if (!k) return;
    const s = m.get(k) ?? new Set<string>();
    s.add(id);
    m.set(k, s);
  };
  for (const g of groups)
    for (const r of g.members) {
      if (r.kind !== "quote") continue;
      add(byName, normName(r.name), r.id);
      add(byPhone, r.phoneNorm, r.id);
      add(byEmail, r.emailNorm, r.id);
    }
  const out = new Map<string, number>();
  for (const g of groups) {
    if (g.members[0]!.kind !== "quote") {
      out.set(g.cardId, 0);
      continue;
    }
    const own = new Set(g.members.map((m) => m.id));
    const others = new Set<string>();
    for (const r of g.members)
      for (const [m, k] of [
        [byName, normName(r.name)],
        [byPhone, r.phoneNorm],
        [byEmail, r.emailNorm],
      ] as const)
        for (const id of m.get(k) ?? []) if (!own.has(id)) others.add(id);
    out.set(g.cardId, others.size);
  }
  return out;
}

/* ------------------------------------------------------------------ reasons */

interface Candidate {
  reason: OpportunityReason;
  recordId: string;
  quoteAmountCents?: number | null;
}

const NOT_OPEN = new Set(["completed", "closed", "declined", "lost", "not_proceeding"]);

export interface EngineResult {
  cards: OpportunityCard[];
  /**
   * Keys that would be offered but for a saved appointment made on/after the reason's date. The Worker
   * persists them as `resolved`, so cancelling that appointment later never brings the reason back.
   */
  resolvedKeys: string[];
}

/** Full evaluation (cards plus the keys an appointment resolved). */
export function evaluateOpportunities(input: EngineInput): EngineResult {
  const { today, settings } = input;
  const cards: OpportunityCard[] = [];
  const resolvedKeys: string[] = [];
  if (!isIsoDate(today)) return { cards, resolvedKeys };
  const on = settings.enabled;
  const groups = groupRecords(input.records);
  const related = relatedCounts(groups);

  for (const g of groups) {
    const ms = g.members;
    if (ms.some((m) => m.restricted)) continue; // promotional restriction: no card, records untouched
    const isPartner = ms[0]!.kind === "partnership";
    const cands: Candidate[] = [];
    const key = (c: OpportunityCategory, id: string, date: string) => `${c}:${id}:${date}`;

    // Reliable completed jobs only: status completed AND a real date that is not in the future.
    const jobs = ms
      .filter((m) => m.kind === "quote" && m.status === "completed" && isIsoDate(m.completedOn))
      .filter((m) => m.completedOn! <= today)
      .sort((a, b) =>
        a.completedOn! !== b.completedOn!
          ? a.completedOn! < b.completedOn!
            ? 1
            : -1
          : a.id < b.id
            ? -1
            : 1,
      );
    const last = jobs[0];
    const upcoming = ms.some((m) => m.hasUpcomingAppointment);
    const upcomingMaint = ms.some((m) => m.hasUpcomingMaintenanceAppointment);
    const savedOn = ms
      .map((m) => m.appointmentOnOrAfter)
      .filter(isIsoDate)
      .sort()
      .pop();
    const futureFollowUp = (r: EngineRecord) => isIsoDate(r.followUpDate) && r.followUpDate > today;

    /** Offer a reason, or record it as resolved by a saved appointment, or drop it (held/suppressed). */
    const offer = (
      c: OpportunityCategory,
      rec: EngineRecord,
      since: string,
      label: string,
      topic: string,
      opts: { followUp?: boolean; appt?: boolean; extra?: Partial<Candidate> } = {},
    ) => {
      const k = key(c, rec.id, since);
      if (holdOf(input, k) === "hidden") return;
      if (opts.followUp && futureFollowUp(rec)) return; // the existing follow-up already covers it
      if (opts.appt) {
        if (savedOn !== undefined && savedOn >= since) {
          resolvedKeys.push(k);
          return;
        }
        if (upcoming) return;
      }
      cands.push({
        recordId: rec.id,
        reason: { category: c, key: k, label, topic, sinceDate: since, state: "available" },
        ...opts.extra,
      });
    };

    if (isPartner) {
      const p = ms[0]!;
      if (
        on.partner &&
        p.id &&
        isIsoDate(p.lastCompletedVisitOn) &&
        p.lastCompletedVisitOn <= today &&
        !p.partnershipEnded &&
        !p.hasUpcomingVisit &&
        daysBetween(p.lastCompletedVisitOn, today) >= settings.partnerDays
      ) {
        const n = daysBetween(p.lastCompletedVisitOn, today);
        offer(
          "partner",
          p,
          p.lastCompletedVisitOn,
          `Last community visit ${ago(n)}`,
          "Ask whether another service day would help their residents",
          { followUp: true },
        );
      }
    } else {
      if (last) {
        const n = daysBetween(last.completedOn!, today);
        const since = last.completedOn!;
        if (on.returning && n >= settings.returningDays)
          offer("returning", last, since, `Last service ${ago(n)}`, "Check in and offer to book", {
            followUp: true,
            appt: true,
          });
        // A "next wash" reminder the owner set himself (follow-up date on or after the job, now reached) is shown
        // even before the usual number of days, because he asked for it. Finished records never reach Home's
        // follow-up list, so this is where such a reminder surfaces.
        else if (
          on.returning &&
          isIsoDate(last.followUpDate) &&
          last.followUpDate <= today &&
          last.followUpDate >= last.completedOn!
        )
          offer(
            "returning",
            last,
            since,
            `Reminder you set for ${last.followUpDate}`,
            "Ask about the next wash",
            { appt: true },
          );
        if (
          on.maintenance &&
          n >= settings.maintenanceDays &&
          !upcomingMaint &&
          ms.some((m) => m.recurringInterest)
        )
          offer(
            "maintenance",
            last,
            since,
            `Last service ${ago(n)}; asked about regular care`,
            "Ask about a maintenance visit",
            { followUp: true, appt: true },
          );
        if (on.review && input.reviewLinkConfigured && n <= settings.reviewWindowDays)
          offer("review", last, since, `Completed ${ago(n)}`, "Ask for an honest review, once");
        if (on.referral && jobs.length >= settings.referralMinJobs)
          offer(
            "referral",
            // Keyed on the FIRST completed job so later jobs never re-prompt the same customer.
            jobs[jobs.length - 1]!,
            jobs[jobs.length - 1]!.completedOn!,
            `${jobs.length} completed jobs`,
            "Mention that new customers are welcome",
          );
      }
      for (const r of ms) {
        if (r.kind !== "quote") continue;
        if (
          on.quote &&
          isIsoDate(r.quoteCommunicatedOn) &&
          r.quoteCommunicatedOn <= today &&
          !NOT_OPEN.has(r.status) &&
          daysBetween(r.quoteCommunicatedOn, today) >= settings.quoteDays
        ) {
          const n = daysBetween(r.quoteCommunicatedOn, today);
          offer(
            "quote",
            r,
            r.quoteCommunicatedOn,
            `Quote given ${ago(n)}`,
            "Ask whether they have questions about the quote",
            { followUp: true, appt: true, extra: { quoteAmountCents: r.quoteAmountCents ?? null } },
          );
        }
        if (on.vehicle && r.additionalVehicleInterest && r.status !== "closed") {
          // The event is the first job being done or the quote being given. Without one there is no fact to act on.
          const since = r.status === "completed" ? r.completedOn : r.quoteCommunicatedOn;
          const fulfilled = jobs.some((j) => j.id !== r.id && j.completedOn! > (since ?? ""));
          if (isIsoDate(since) && since <= today && !fulfilled)
            offer(
              "vehicle",
              r,
              since,
              "Mentioned another vehicle",
              "Ask whether they would like it detailed too",
              { followUp: true, appt: true },
            );
        }
      }
    }

    if (!cands.length) continue;
    // Contact methods: only ones that exist, preferred first. No method => nothing to act on => no card.
    cands.sort(
      (a, b) =>
        CATEGORY_PRIORITY[a.reason.category] - CATEGORY_PRIORITY[b.reason.category] ||
        (a.reason.sinceDate < b.reason.sinceDate
          ? -1
          : a.reason.sinceDate > b.reason.sinceDate
            ? 1
            : 0) ||
        (a.reason.key < b.reason.key ? -1 : 1),
    );
    const primary = cands[0]!;
    const prec = ms.find((m) => m.id === primary.recordId)!;
    const methods = methodsFor(ms, prec);
    if (!methods.length) continue;
    const anchor = last && !isPartner ? last : prec;
    const card: OpportunityCard = {
      cardId: g.cardId,
      inquiryId: prec.id,
      name: prec.name,
      vehicle: prec.vehicle || anchor.vehicle,
      primary: primary.reason,
      secondary: cands.slice(1).map((c) => c.reason),
      methods,
      possibleRelated: related.get(g.cardId) ?? 0,
      reviewLinkConfigured: input.reviewLinkConfigured,
    };
    if (isPartner) card.partnerInquiryId = prec.id;
    if (last)
      card.lastService = {
        date: last.completedOn!,
        service: last.completedService ?? "",
        amountCents: last.completedAmountCents ?? null,
      };
    const q = cands.find((c) => c.reason.category === "quote");
    if (q) card.quoteAmountCents = q.quoteAmountCents ?? null;
    cards.push(card);
  }

  cards.sort(
    (a, b) =>
      CATEGORY_PRIORITY[a.primary.category] - CATEGORY_PRIORITY[b.primary.category] ||
      (a.primary.sinceDate < b.primary.sinceDate
        ? -1
        : a.primary.sinceDate > b.primary.sinceDate
          ? 1
          : 0) ||
      (a.cardId < b.cardId ? -1 : a.cardId > b.cardId ? 1 : 0),
  );
  return { cards, resolvedKeys: [...new Set(resolvedKeys)].sort() };
}

/** Contact methods that exist for this customer, the preferred one first. Never invented. */
function methodsFor(group: EngineRecord[], primary: EngineRecord): ContactMethod[] {
  const has: Record<ContactMethod, boolean> = {
    call: group.some((m) => m.hasPhone),
    text: group.some((m) => m.hasPhone),
    email: group.some((m) => m.hasEmail),
  };
  const order: ContactMethod[] = ["call", "text", "email"];
  const pref = primary.contactPreference;
  const sorted = pref ? [pref, ...order.filter((m) => m !== pref)] : order;
  return sorted.filter((m) => has[m]);
}

/** The contract entry point: cards in deterministic order. */
export function buildOpportunities(input: EngineInput): OpportunityCard[] {
  return evaluateOpportunities(input).cards;
}

/** Counts per owner-facing filter chip. `all` is the number of cards. */
export function countCards(cards: OpportunityCard[]): Record<OpportunityFilter, number> {
  const counts: Record<OpportunityFilter, number> = {
    all: cards.length,
    returning: 0,
    quote: 0,
    maintenance: 0,
    other: 0,
  };
  for (const c of cards) counts[filterOf(c.primary.category)]++;
  return counts;
}

/** Cards for one filter chip (`all` keeps everything). */
export function cardsForFilter(cards: OpportunityCard[], f: OpportunityFilter): OpportunityCard[] {
  return f === "all" ? cards : cards.filter((c) => filterOf(c.primary.category) === f);
}
