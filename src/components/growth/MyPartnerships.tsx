import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { FollowUpTag, formatDay } from "@/components/manager/ui";
import { growthLink, partnerLink, visitLink } from "@/features/manager/links";
import { useOpportunities } from "@/features/opportunities/hooks";
import { opportunitiesLink } from "@/features/opportunities/links";
import type { PartnerInquiry } from "@/features/manager/types";
import {
  formatLocalDateShort,
  formatMoney,
  formatTimeRange,
  todayLocal,
  useCommunitySettings,
} from "@/features/scheduling";
import {
  attention,
  groupVisits,
  partnerNextAction,
  requestCount,
  visitOutcome,
  visitResults,
} from "@/features/toolkit/growth-model";
import { effectiveStage, stageLabel } from "@/shared/outbound";
import type { VisitWithAppointments } from "@/shared/scheduling-types";
import { isDueFollowUp } from "./summary";

const STAGE_GROUPS: { id: string; title: string; stages: string[] }[] = [
  {
    id: "talking",
    title: "In conversation",
    stages: ["outreach_sent", "in_conversation", "interested"],
  },
  { id: "active", title: "Active partnerships", stages: ["service_day_agreed", "active"] },
  { id: "prospects", title: "Saved prospects", stages: ["prospect"] },
];

const rowCls =
  "flex min-h-14 items-center justify-between gap-3 rounded-lg border border-line-light bg-white p-3";

function VisitRow({ v, name }: { v: VisitWithAppointments; name: string }) {
  const n = requestCount(v);
  return (
    <li>
      <Link {...visitLink(v.id)} className={rowCls}>
        <span className="min-w-0">
          <span className="block font-semibold text-ink">
            {formatLocalDateShort(v.localDate)} · {name}
          </span>
          <span className="block text-sm text-slate">
            {formatTimeRange(v.startAt, v.endAt)} · {v.service.name},{" "}
            {formatMoney(v.service.priceCents)}
          </span>
          <span className="block text-sm text-slate">
            {n === 0
              ? "No requests yet"
              : `${n} of ${v.slots.length} times ${v.status === "confirmed" ? "booked" : "requested"}`}
          </span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-slate" aria-hidden="true" />
      </Link>
    </li>
  );
}

/** One partnership: organization, stage, next action. No research; that lives in the detail page. */
function PartnerRow({
  p,
  visits,
  today,
  suggestion,
}: {
  p: PartnerInquiry;
  visits: VisitWithAppointments[];
  today: string;
  /** A "previous partner" customer opportunity for this partnership, when there is one. */
  suggestion?: { cardId: string; label: string } | undefined;
}) {
  const s = useCommunitySettings(p.id);
  const on = !!s.data?.enabled;
  const stage = effectiveStage(p.extras?.stage ?? null, p.status);
  const next = partnerNextAction({
    stage,
    followUpDate: p.followUpDate ?? "",
    today,
    communityOn: on,
    visits: visits.filter((v) => v.partnerId === p.id),
  });
  return (
    <li>
      <Link {...partnerLink(p.id)} className={`${rowCls} min-h-16`}>
        <span className="min-w-0 space-y-0.5">
          <span className="block font-semibold text-ink">{p.org || p.name}</span>
          <span className="block text-sm text-slate">
            {stageLabel(stage)}
            {on ? " · Community page on" : ""}
          </span>
          {/* A visit has its own row above; repeating "Review Monday's proposed visit" here is noise. */}
          {next.kind !== "none" && next.kind !== "visit" && (
            <span className="block text-sm text-ink">{next.text}</span>
          )}
          {p.followUpDate && next.kind !== "message" && (
            <span className="block text-sm text-slate">
              Follow-up {formatDay(p.followUpDate)} <FollowUpTag i={p} />
            </span>
          )}
        </span>
        <ChevronRight className="size-5 shrink-0 text-slate" aria-hidden="true" />
      </Link>
      {suggestion && (
        <Link
          {...opportunitiesLink({ id: suggestion.cardId })}
          data-testid="partner-opportunity"
          className="inline-flex min-h-11 items-center px-1 text-sm font-semibold text-teal-deep underline underline-offset-4"
        >
          Customer opportunity: {suggestion.label}
        </Link>
      )}
    </li>
  );
}

function Group({
  title,
  count,
  children,
  testId,
}: {
  title: string;
  count?: number;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <div className="space-y-2" {...(testId ? { "data-testid": testId } : {})}>
      <h2 className="font-semibold text-ink">
        {title}
        {count !== undefined ? ` (${count})` : ""}
      </h2>
      {children}
    </div>
  );
}

function Collapsed({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <details className="rounded-lg border border-line-light bg-white">
      <summary className="min-h-12 cursor-pointer px-4 py-3 font-semibold text-ink">
        {title} ({count})
      </summary>
      <div className="px-3 pb-3">{children}</div>
    </details>
  );
}

/**
 * My partnerships, in the order an owner acts: what needs attention, proposed visits, upcoming
 * confirmed visits, active conversations, then the rest. History is collapsed.
 */
export function MyPartnerships({
  partnerships,
  visits,
}: {
  partnerships: PartnerInquiry[];
  visits: VisitWithAppointments[];
}) {
  const today = todayLocal();
  const opps = useOpportunities("all");
  const suggestionFor = (id: string) => {
    const c = opps.cards.find((x) => x.primary.category === "partner" && x.inquiryId === id);
    return c ? { cardId: c.cardId, label: c.primary.label } : undefined;
  };
  const nameOf = (id: string) => {
    const p = partnerships.find((x) => x.id === id);
    return p ? p.org || p.name : "Community";
  };
  const g = groupVisits(visits);
  const needs = attention(visits, nameOf);
  const needIds = new Set(needs.map((n) => n.visitId));
  const proposedQuiet = g.proposed.filter((v) => !needIds.has(v.id));
  const dueFollowUps = partnerships
    .filter(isDueFollowUp)
    .sort((a, b) => (a.followUpDate ?? "").localeCompare(b.followUpDate ?? ""));
  const stageOf = (p: PartnerInquiry) => effectiveStage(p.extras?.stage ?? null, p.status);
  const closed = partnerships.filter((p) => stageOf(p) === "not_proceeding");

  if (partnerships.length === 0 && visits.length === 0)
    return (
      <div className="space-y-3 rounded-lg border border-dashed border-ink/30 bg-white p-4">
        <p className="text-slate">
          No partnerships yet. Save one of the researched organizations, or add your own.
        </p>
        <Link
          {...growthLink("find")}
          className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
        >
          Find new partners
        </Link>
      </div>
    );

  return (
    <div className="space-y-6">
      {(needs.length > 0 || dueFollowUps.length > 0) && (
        <Group title="Needs your attention" testId="needs-attention">
          <ul className="space-y-2">
            {needs.map((a) => (
              <li key={a.visitId}>
                <Link
                  {...visitLink(a.visitId)}
                  className="flex min-h-14 items-center justify-between gap-3 rounded-lg border-2 border-teal-deep bg-white p-3"
                >
                  <span>
                    <span className="block font-semibold text-ink">{a.text}</span>
                    <span className="block text-sm text-slate">{a.detail}</span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-teal-deep" aria-hidden="true" />
                </Link>
              </li>
            ))}
            {dueFollowUps.map((p) => (
              <li key={p.id}>
                <Link
                  {...partnerLink(p.id)}
                  className="flex min-h-14 items-center justify-between gap-3 rounded-lg border-2 border-teal-deep bg-white p-3"
                >
                  <span>
                    <span className="block font-semibold text-ink">
                      Follow up with {p.org || p.name}
                    </span>
                    <span className="block text-sm text-slate">
                      {formatDay(p.followUpDate ?? "")} <FollowUpTag i={p} />
                    </span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-teal-deep" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </Group>
      )}

      {proposedQuiet.length > 0 && (
        <Group title="Proposed visits" count={proposedQuiet.length}>
          <ul className="space-y-2">
            {proposedQuiet.map((v) => (
              <VisitRow key={v.id} v={v} name={nameOf(v.partnerId)} />
            ))}
          </ul>
        </Group>
      )}

      {g.confirmed.length > 0 && (
        <Group title="Upcoming confirmed visits" count={g.confirmed.length}>
          <ul className="space-y-2">
            {g.confirmed.map((v) => (
              <VisitRow key={v.id} v={v} name={nameOf(v.partnerId)} />
            ))}
          </ul>
        </Group>
      )}

      {STAGE_GROUPS.map((grp) => {
        const list = partnerships.filter((p) => grp.stages.includes(stageOf(p)));
        if (!list.length) return null;
        return (
          <Group key={grp.id} title={grp.title} count={list.length}>
            <ul className="space-y-2">
              {list.map((p) => (
                <PartnerRow
                  key={p.id}
                  p={p}
                  visits={visits}
                  today={today}
                  suggestion={suggestionFor(p.id)}
                />
              ))}
            </ul>
          </Group>
        );
      })}

      {g.previous.length > 0 && (
        <Collapsed title="Previous visits and results" count={g.previous.length}>
          <ul className="space-y-2">
            {g.previous.map((v) => {
              const r = visitResults(v);
              return (
                <li key={v.id}>
                  <Link
                    {...visitLink(v.id)}
                    className="block rounded-lg border border-line-light bg-white p-3"
                  >
                    <span className="block font-semibold text-ink">
                      {formatLocalDateShort(v.localDate)} · {nameOf(v.partnerId)}
                    </span>
                    <span className="block text-sm text-slate">{visitOutcome(v)}</span>
                    {r.completed > 0 && (
                      <span className="block text-sm text-slate">
                        {r.completed} job{r.completed === 1 ? "" : "s"} completed
                        {r.recordedCents > 0 ? ` · ${formatMoney(r.recordedCents)} recorded` : ""}
                        {r.amountsMissing > 0
                          ? ` · ${r.amountsMissing} amount${r.amountsMissing === 1 ? "" : "s"} not recorded`
                          : ""}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </Collapsed>
      )}

      {closed.length > 0 && (
        <Collapsed title="Closed opportunities" count={closed.length}>
          <ul className="space-y-2">
            {closed.map((p) => (
              <PartnerRow
                key={p.id}
                p={p}
                visits={visits}
                today={today}
                suggestion={suggestionFor(p.id)}
              />
            ))}
          </ul>
        </Collapsed>
      )}
    </div>
  );
}
