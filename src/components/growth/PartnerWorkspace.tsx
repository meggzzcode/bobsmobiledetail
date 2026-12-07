import { Link } from "@tanstack/react-router";
import { growthLink, visitLink, newVisitLink } from "@/features/manager/links";
import { ChevronRight, Mail, MessageSquare, Phone } from "lucide-react";
import { FollowUpEditor, PartnerPanel } from "@/components/manager/outbound";
import { LoadGate, formatDay } from "@/components/manager/ui";
import { btn } from "@/components/site/btn";
import { useInquiry, useInquiryActions, usePartnerActivity } from "@/features/manager/source";
import type { PartnerInquiry } from "@/features/manager/types";
import {
  describeSchedulingError,
  formatLocalDateShort,
  formatMoney,
  formatTimeRange,
  smsUrl,
  telUrl,
  todayLocal,
  useCommunitySettings,
  useVisits,
} from "@/features/scheduling";
import {
  groupVisits,
  partnerNextAction,
  requestCount,
  visitOutcome,
} from "@/features/toolkit/growth-model";
import { useToolkitPack } from "@/features/toolkit/source";
import { effectiveStage, stageLabel } from "@/shared/outbound";
import { useState } from "react";
import { ActivateCommunity, CommunitySettingsForm, ServiceEditor } from "./CommunitySetup";
import { communityUrl, promoOrigin, qrAllowed } from "@/features/toolkit/promo/links";
import { LinkBlock, PreviewNotice } from "./PromoPanel";
import { StageTemplates } from "./StageTemplates";
import { Notice, OwnerOnly, Section, card } from "./kit";

function Workspace({ p }: { p: PartnerInquiry }) {
  const settings = useCommunitySettings(p.id);
  const visitsQ = useVisits(p.id);
  const activity = usePartnerActivity(p.id);
  const pack = useToolkitPack();
  const actions = useInquiryActions();
  const [linkErr, setLinkErr] = useState("");
  const org = p.org || p.name;
  const stage = effectiveStage(p.extras?.stage ?? null, p.status);
  const visits = visitsQ.data ?? [];
  const g = groupVisits(visits);
  const on = !!settings.data?.enabled;
  const next = partnerNextAction({
    stage,
    followUpDate: p.followUpDate ?? "",
    today: todayLocal(),
    communityOn: on,
    visits,
  });
  const current = g.proposed[0] ?? g.confirmed[0];
  const act = activity.activity;
  const s = settings.data;
  return (
    <div className="space-y-10 lg:max-w-3xl">
      <div className="space-y-2">
        <Link
          to="/manager/growth"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-ink underline underline-offset-4"
        >
          ← Grow My Business
        </Link>
        <h1 className="font-display text-[2.2rem] font-bold leading-none text-ink">{org}</h1>
        <p className="text-slate" data-testid="relationship-status">
          {stageLabel(stage)}
          {on ? " · Community visits on" : ""}
        </p>
      </div>

      <Section id="ws-next" title="What to do next">
        <div className={card}>
          <p className="text-[1.1rem] font-semibold text-ink">{next.text}</p>
          {next.kind === "visit" && next.visitId && (
            <Link {...visitLink(next.visitId)} className={btn({ variant: "primary", size: "sm" })}>
              Open the visit
            </Link>
          )}
          {next.kind === "arrange" && (
            <Link {...newVisitLink(p.id)} className={btn({ variant: "primary", size: "sm" })}>
              {g.previous.length ? "Arrange another visit" : "Arrange a visit"}
            </Link>
          )}
        </div>
        {pack.state === "ready" && (
          <details
            className="rounded-lg border border-line-light bg-white"
            open={next.kind === "message"}
          >
            <summary className="min-h-12 cursor-pointer px-4 py-3 font-semibold text-ink">
              Messages for this stage
            </summary>
            <div className="px-3 pb-3">
              <StageTemplates
                pack={pack.pack}
                stage={stage}
                ctx={{ organization: org, contactName: p.name, city: p.location }}
                phone={p.phone}
                email={p.email}
              />
            </div>
          </details>
        )}
      </Section>

      {on ? (
        <Section id="ws-visit" title="Community visits">
          {current ? (
            <Link
              {...visitLink(current.id)}
              className="flex min-h-16 items-center justify-between gap-3 rounded-lg border-2 border-teal-deep bg-white p-4"
              data-testid="current-visit"
            >
              <span>
                <span className="block font-semibold text-ink">
                  {current.status === "confirmed" ? "Confirmed" : "Proposed"} ·{" "}
                  {formatLocalDateShort(current.localDate)}
                </span>
                <span className="block text-sm text-slate">
                  {formatTimeRange(current.startAt, current.endAt)} · {current.service.name},{" "}
                  {formatMoney(current.service.priceCents)}
                </span>
                <span className="block text-sm text-slate">
                  {requestCount(current)} of {current.slots.length} times requested
                </span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-teal-deep" aria-hidden="true" />
            </Link>
          ) : (
            <p className="text-slate">No visit is planned right now.</p>
          )}
          <Link
            {...newVisitLink(p.id)}
            className={btn({ variant: current ? "outlineLight" : "primary", size: "sm" })}
          >
            {g.previous.length ? "Arrange another visit" : "Arrange a visit"}
          </Link>
        </Section>
      ) : (
        <details
          className="rounded-lg border border-line-light bg-white"
          data-testid="community-off"
        >
          <summary className="min-h-12 cursor-pointer px-4 py-3 font-semibold text-ink">
            Use community visits with this partner
          </summary>
          <div className="px-3 pb-3">
            <ActivateCommunity partnerId={p.id} orgName={org} />
          </div>
        </details>
      )}

      <Section
        id="promote"
        title="Your link and sharing"
        intro="Permanent links never change. Share them yourself; nothing is sent for you."
      >
        {s?.enabled && s.communityId && (
          <div className={card} data-testid="workspace-share">
            {!qrAllowed(promoOrigin()) && <PreviewNotice />}
            <LinkBlock
              idBase={`ws-${p.id}`}
              url={communityUrl(promoOrigin(), s.communityId)}
              title={`${s.publicName}: community page`}
            />
          </div>
        )}
        <Link
          {...growthLink("promote", { partner: p.id })}
          className={btn({ variant: "outlineLight", size: "sm" })}
        >
          Flyer, QR code and messages
        </Link>
        {!p.extras?.linkCode && (
          <div className="space-y-2">
            <button
              type="button"
              className={btn({ variant: "outlineLight", size: "sm" })}
              onClick={() => {
                setLinkErr("");
                void actions
                  .linkCode(p.id, "generate")
                  .catch((e) => setLinkErr(describeSchedulingError(e)));
              }}
            >
              Create a quote link
            </button>
            <p className="text-sm text-slate">
              For partners who simply send you customers: anyone who requests a quote through it is
              tagged with this partnership.
            </p>
            {linkErr && <Notice tone="warn">{linkErr}</Notice>}
          </div>
        )}
      </Section>

      <Section id="ws-contact" title="Contact and property">
        <dl className="space-y-2 rounded-lg border border-line-light bg-white p-4 text-[0.95rem]">
          <Row k="Contact" v={p.name || "Not added yet"} />
          <Row k="Property type" v={p.propertyType || "Not added yet"} />
          <Row k="Location" v={p.location || "Not added yet"} />
          {s?.enabled && <Row k="Property address" v={s.address || "Not added yet"} owner />}
          {s?.enabled && <Row k="Access instructions" v={s.privateAccess || "None added"} owner />}
          {s?.enabled && <Row k="Permission notes" v={s.permissionNotes || "None added"} owner />}
          {s?.enabled && <Row k="Water and power" v={s.utilities || "None added"} owner />}
        </dl>
        <div className="flex flex-wrap gap-2">
          {p.phone && (
            <>
              <a href={telUrl(p.phone)} className={btn({ variant: "outlineLight", size: "sm" })}>
                <Phone className="size-4" aria-hidden="true" /> Call
              </a>
              <a href={smsUrl(p.phone)} className={btn({ variant: "outlineLight", size: "sm" })}>
                <MessageSquare className="size-4" aria-hidden="true" /> Text
              </a>
            </>
          )}
          {p.email && (
            <a href={`mailto:${p.email}`} className={btn({ variant: "outlineLight", size: "sm" })}>
              <Mail className="size-4" aria-hidden="true" /> Email
            </a>
          )}
        </div>
        {p.followUpDate && (
          <p className="text-sm text-slate">Follow-up reminder: {formatDay(p.followUpDate)}</p>
        )}
      </Section>

      <Section id="ws-history" title="Previous visits and customers">
        {g.previous.length === 0 ? (
          <p className="text-slate">No previous visits yet.</p>
        ) : (
          <ul className="space-y-2">
            {g.previous.map((v) => (
              <li key={v.id}>
                <Link
                  {...visitLink(v.id)}
                  className="block rounded-lg border border-line-light bg-white p-3"
                >
                  <span className="block font-semibold text-ink">
                    {formatLocalDateShort(v.localDate)}
                  </span>
                  <span className="block text-sm text-slate">{visitOutcome(v)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {act && act.inquiries.length > 0 && (
          <div className="space-y-2">
            <h3 className="font-semibold text-ink">Customers from this partner</h3>
            <ul className="space-y-1.5">
              {act.inquiries.slice(0, 20).map((c) => (
                <li
                  key={c.id}
                  className="rounded-lg border border-line-light bg-white p-3 text-sm text-slate"
                >
                  <span className="font-semibold text-ink">{c.name}</span>
                  {c.service ? ` · ${c.service}` : ""}
                  {c.status === "completed" ? " · completed" : ""}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      <Section id="ws-results" title="Results so far">
        {!act ? (
          <p className="text-slate">Loading…</p>
        ) : (
          <dl
            className="space-y-1 rounded-lg border border-line-light bg-white p-4 text-[0.95rem]"
            data-testid="results"
          >
            <Row k="Customers" v={String(act.associatedCount)} />
            <Row k="Completed jobs" v={String(act.completedCount)} />
            <Row
              k="Amounts you recorded"
              v={
                act.completedCount > 0 && act.revenueCents > 0
                  ? formatMoney(act.revenueCents)
                  : "None recorded yet"
              }
            />
          </dl>
        )}
        <p className="text-sm text-slate">
          These are only jobs you marked complete and the amounts you entered. Nothing is estimated.
        </p>
      </Section>

      <details
        className="rounded-lg border border-line-light bg-white"
        data-testid="notes-settings"
      >
        <summary className="min-h-12 cursor-pointer px-4 py-3 font-semibold text-ink">
          Private notes and settings
        </summary>
        <div className="space-y-8 px-4 pb-5">
          <PartnerPanel i={p} inWorkspace />
          <FollowUpEditor i={p} />
          {on && (
            <section aria-labelledby="ws-cs" className="space-y-3">
              <h2 id="ws-cs" className="font-display text-[1.5rem] font-bold text-ink">
                Community details
              </h2>
              <CommunitySettingsForm partnerId={p.id} />
            </section>
          )}
          <section aria-labelledby="ws-svc" className="space-y-3">
            <h2 id="ws-svc" className="font-display text-[1.5rem] font-bold text-ink">
              Your community service
            </h2>
            <ServiceEditor />
          </section>
        </div>
      </details>
    </div>
  );
}

function Row({ k, v, owner }: { k: string; v: string; owner?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
      <dt className="font-semibold text-ink sm:w-44 sm:shrink-0">
        {k} {owner && <OwnerOnly />}
      </dt>
      <dd className="min-w-0 break-words text-slate">{v}</dd>
    </div>
  );
}

export function PartnerWorkspace({ id }: { id: string }) {
  const q = useInquiry(id);
  return (
    <LoadGate list={{ state: q.state, authExpired: q.authExpired, retry: q.retry }}>
      {q.inquiry?.kind === "partnership" ? (
        <Workspace p={q.inquiry} />
      ) : (
        <div className="space-y-3">
          <p className="text-ink">That partnership could not be found.</p>
          <Link to="/manager/growth" className={btn({ variant: "primary", size: "sm" })}>
            Back to Grow My Business
          </Link>
        </div>
      )}
    </LoadGate>
  );
}
