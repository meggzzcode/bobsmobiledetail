import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useMemo } from "react";
import { FollowUpTag, LoadGate, formatDay } from "@/components/manager/ui";
import { useInquiries } from "@/features/manager/source";
import type { PartnerInquiry } from "@/features/manager/types";
import {
  formatLocalDateShort,
  formatMoney,
  formatTimeRange,
  todayLocal,
  useCommunitySettings,
  useVisits,
} from "@/features/scheduling";
import {
  attention,
  groupVisits,
  partnerNextAction,
  requestCount,
  visitOutcome,
  visitResults,
} from "@/features/toolkit/growth-model";
import { customerResources } from "@/features/toolkit/stages";
import { useToolkitPack } from "@/features/toolkit/source";
import type { ToolkitPack } from "@/features/toolkit/types";
import { effectiveStage, stageLabel } from "@/shared/outbound";
import type { VisitWithAppointments } from "@/shared/scheduling-types";
import { FindPartners } from "./FindPartners";
import { PartnerPromo } from "./PartnerPromo";
import { ResourceCard } from "./StageTemplates";
import { ErrorBox, Loading, Notice, Section, card } from "./kit";

const GROUPS: { id: string; title: string; stages: string[] }[] = [
  { id: "prospects", title: "Prospects", stages: ["prospect"] },
  {
    id: "talking",
    title: "In conversation",
    stages: ["outreach_sent", "in_conversation", "interested"],
  },
  { id: "active", title: "Active partnerships", stages: ["service_day_agreed", "active"] },
  { id: "closed", title: "Not proceeding", stages: ["not_proceeding"] },
];

function VisitRow({ v, name }: { v: VisitWithAppointments; name: string }) {
  const n = requestCount(v);
  return (
    <li>
      <Link
        to="/manager/visits/$id"
        params={{ id: v.id }}
        className="flex min-h-14 items-center justify-between gap-3 rounded-lg border border-line-light bg-white p-3"
      >
        <span className="min-w-0">
          <span className="block font-semibold text-ink">
            {formatLocalDateShort(v.localDate)} · {name}
          </span>
          <span className="block text-sm text-slate">
            {formatTimeRange(v.startAt, v.endAt)} · {v.service.name},{" "}
            {formatMoney(v.service.priceCents)}
          </span>
          <span className="block text-sm text-slate">
            {v.status === "proposed" || v.status === "confirmed"
              ? `${n} of ${v.slots.length} times requested`
              : visitOutcome(v)}
          </span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-slate" aria-hidden="true" />
      </Link>
    </li>
  );
}

function PartnerRow({
  p,
  visits,
  today,
}: {
  p: PartnerInquiry;
  visits: VisitWithAppointments[];
  today: string;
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
      <Link
        to="/manager/partners/$id"
        params={{ id: p.id }}
        className="flex min-h-16 items-center justify-between gap-3 rounded-lg border border-line-light bg-white p-3"
      >
        <span className="min-w-0 space-y-0.5">
          <span className="block font-semibold text-ink">{p.org || p.name}</span>
          <span className="block text-sm text-slate">
            {stageLabel(stage)}
            {on ? " · Community page on" : ""}
          </span>
          {next.kind !== "none" && <span className="block text-sm text-ink">{next.text}</span>}
          {p.followUpDate && (
            <span className="block text-sm text-slate">
              Follow-up {formatDay(p.followUpDate)} <FollowUpTag i={p} />
            </span>
          )}
        </span>
        <ChevronRight className="size-5 shrink-0 text-slate" aria-hidden="true" />
      </Link>
    </li>
  );
}

function MyPartnerships({
  partnerships,
  visits,
}: {
  partnerships: PartnerInquiry[];
  visits: VisitWithAppointments[];
}) {
  const today = todayLocal();
  const nameOf = (id: string) => {
    const p = partnerships.find((x) => x.id === id);
    return p ? p.org || p.name : "Community";
  };
  const g = groupVisits(visits);
  const needs = attention(visits, nameOf);
  const followUps = partnerships
    .filter((p) => p.followUpDate && p.status !== "closed" && p.status !== "completed")
    .sort((a, b) => (a.followUpDate ?? "").localeCompare(b.followUpDate ?? ""));
  return (
    <div className="space-y-6">
      {needs.length > 0 && (
        <div className="space-y-2" data-testid="needs-attention">
          <h3 className="font-semibold text-ink">Needs your attention</h3>
          <ul className="space-y-2">
            {needs.map((a) => (
              <li key={a.visitId}>
                <Link
                  to="/manager/visits/$id"
                  params={{ id: a.visitId }}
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
          </ul>
        </div>
      )}

      {(g.proposed.length > 0 || g.confirmed.length > 0) && (
        <div className="space-y-4">
          {g.proposed.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-semibold text-ink">Proposed visits</h3>
              <ul className="space-y-2">
                {g.proposed.map((v) => (
                  <VisitRow key={v.id} v={v} name={nameOf(v.partnerId)} />
                ))}
              </ul>
            </div>
          )}
          {g.confirmed.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-semibold text-ink">Upcoming confirmed visits</h3>
              <ul className="space-y-2">
                {g.confirmed.map((v) => (
                  <VisitRow key={v.id} v={v} name={nameOf(v.partnerId)} />
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {partnerships.length === 0 ? (
        <p className="rounded-lg border border-dashed border-ink/30 bg-white p-4 text-slate">
          No partnerships yet. Save one of the researched organizations below, or add your own.
        </p>
      ) : (
        GROUPS.map((grp) => {
          const list = partnerships.filter((p) =>
            grp.stages.includes(effectiveStage(p.extras?.stage ?? null, p.status)),
          );
          if (!list.length) return null;
          const body = (
            <ul className="space-y-2">
              {list.map((p) => (
                <PartnerRow key={p.id} p={p} visits={visits} today={today} />
              ))}
            </ul>
          );
          return grp.id === "closed" ? (
            <details key={grp.id}>
              <summary className="min-h-11 cursor-pointer py-2 font-semibold text-ink">
                {grp.title} ({list.length})
              </summary>
              {body}
            </details>
          ) : (
            <div key={grp.id} className="space-y-2">
              <h3 className="font-semibold text-ink">
                {grp.title} ({list.length})
              </h3>
              {body}
            </div>
          );
        })
      )}

      {followUps.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-semibold text-ink">Follow-ups</h3>
          <ul className="space-y-2">
            {followUps.map((p) => (
              <li key={p.id}>
                <Link
                  to="/manager/partners/$id"
                  params={{ id: p.id }}
                  className="flex min-h-12 items-center justify-between gap-2 rounded-lg border border-line-light bg-white p-3"
                >
                  <span className="font-semibold text-ink">{p.org || p.name}</span>
                  <span className="text-sm text-slate">
                    {formatDay(p.followUpDate ?? "")} <FollowUpTag i={p} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {g.previous.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer py-2 font-semibold text-ink">
            Previous visits and results ({g.previous.length})
          </summary>
          <ul className="space-y-2">
            {g.previous.map((v) => {
              const r = visitResults(v);
              return (
                <li key={v.id}>
                  <Link
                    to="/manager/visits/$id"
                    params={{ id: v.id }}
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
        </details>
      )}
    </div>
  );
}

function PromoteYourBusiness({
  pack,
  partnerships,
  visits,
}: {
  pack: ToolkitPack;
  partnerships: PartnerInquiry[];
  visits: VisitWithAppointments[];
}) {
  const customer = customerResources(pack);
  const withLinks = partnerships.filter((p) => p.extras?.stage !== "not_proceeding");
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <h3 className="font-semibold text-ink">Links, QR codes and flyers</h3>
        {withLinks.length === 0 ? (
          <p className="text-slate">
            Once you have a partnership, its permanent link, QR code and flyer appear here.
          </p>
        ) : (
          <ul className="space-y-2">
            {withLinks.map((p) => (
              <li key={p.id} className="rounded-lg border border-line-light bg-white">
                <details>
                  <summary className="min-h-12 cursor-pointer px-4 py-3 font-semibold text-ink">
                    {p.org || p.name}
                  </summary>
                  <div className="space-y-3 px-3 pb-3">
                    <PartnerPromo
                      partnerId={p.id}
                      orgName={p.org || p.name}
                      linkCode={p.extras?.linkCode}
                      visits={visits.filter((v) => v.partnerId === p.id)}
                    />
                    <Link
                      to="/manager/partners/$id"
                      params={{ id: p.id }}
                      className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-deep underline underline-offset-2"
                    >
                      Open this partnership
                    </Link>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </div>
      {customer.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-semibold text-ink">Messages for customers</h3>
          <p className="text-sm text-slate">
            Review and referral requests. Ask once, and never offer anything in return.
          </p>
          <ul className="space-y-2">
            {customer.map((r) => (
              <ResourceCard key={r.id} r={r} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Growth: exactly three sections. My partnerships, Find new partners, Promote your business. */
export function GrowthHome() {
  const list = useInquiries();
  const pack = useToolkitPack();
  const vq = useVisits();
  const partnerships = useMemo(
    () => list.inquiries.filter((i): i is PartnerInquiry => i.kind === "partnership"),
    [list.inquiries],
  );
  const visits = vq.data ?? [];
  return (
    <div className="space-y-10 lg:max-w-4xl">
      <div className="space-y-1">
        <Link
          to="/manager/more"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-ink underline underline-offset-4"
        >
          ← More
        </Link>
        <h1 className="font-display text-[2.4rem] font-bold leading-none text-ink">Growth</h1>
        <p className="text-slate">
          Find partners, work with them, and turn that into customers. You decide and send
          everything yourself.
        </p>
      </div>

      <Section id="my-partnerships" title="My partnerships">
        <LoadGate list={list}>
          {vq.isError && (
            <Notice tone="warn">
              Visits could not be loaded. Partnerships are shown without them.
            </Notice>
          )}
          <MyPartnerships partnerships={partnerships} visits={visits} />
        </LoadGate>
      </Section>

      <Section
        id="find-partners"
        title="Find new partners"
        intro="Places that may want a convenient on-site detailing day, or that could simply send you customers."
      >
        {pack.state === "loading" && <Loading label="Loading researched organizations…" />}
        {pack.state === "error" && (
          <ErrorBox
            message={
              pack.kind === "auth" ? "Your sign-in has ended." : "We couldn't load your research."
            }
            retry={() => (pack.kind === "auth" ? window.location.reload() : pack.retry())}
          />
        )}
        {pack.state === "ready" && (
          <FindPartners
            pack={pack.pack}
            partnerships={partnerships.map((p) => ({ id: p.id, org: p.org || p.name }))}
          />
        )}
      </Section>

      <Section
        id="promote"
        title="Promote your business"
        intro="Links, QR codes, flyers and ready-to-share wording. Copy or share them yourself."
      >
        {pack.state === "ready" ? (
          <PromoteYourBusiness pack={pack.pack} partnerships={partnerships} visits={visits} />
        ) : (
          <div className={card}>
            <p className="text-slate">Loading your materials…</p>
          </div>
        )}
      </Section>
    </div>
  );
}
