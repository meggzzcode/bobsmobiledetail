import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import { business } from "@/content";
import { btn } from "@/components/site/btn";
import { newVisitLink, partnerLink, type PromoteIntent } from "@/features/manager/links";
import { useInquiryActions } from "@/features/manager/source";
import type { PartnerInquiry } from "@/features/manager/types";
import {
  describeSchedulingError,
  formatLocalDateLong,
  useCommunitySettings,
} from "@/features/scheduling";
import {
  communityUrl,
  qrAllowed,
  promoOrigin,
  referralUrl,
  visitUrl,
} from "@/features/toolkit/promo/links";
import { announcement, communityShareText, promoState } from "@/features/toolkit/promo/wording";
import type { FlyerModel } from "@/features/toolkit/promo/flyer";
import { customerResources } from "@/features/toolkit/stages";
import type { ToolkitPack } from "@/features/toolkit/types";
import { effectiveStage } from "@/shared/outbound";
import type { CommunitySettings, VisitWithAppointments } from "@/shared/scheduling-types";
import { communityFlyer, visitFlyer } from "./PartnerPromo";
import { FlyerCard, LinkBlock, MessageBlock, PreviewNotice, QrBlock } from "./PromoPanel";
import { ResourceCard } from "./StageTemplates";
import { Loading, Notice, card, field, labelCls } from "./kit";

const noYear = (d: string) => formatLocalDateLong(d).replace(/,\s*\d{4}$/, "");

const INTENTS: { id: PromoteIntent; label: string; hint: string }[] = [
  {
    id: "visit",
    label: "Share an upcoming community visit",
    hint: "Link and message for one visit",
  },
  { id: "flyer", label: "Create a flyer", hint: "Print or download a flyer" },
  {
    id: "link",
    label: "Share the community booking link",
    hint: "The permanent page for this community",
  },
  { id: "qr", label: "Get a QR code", hint: "For a flyer, sign or table" },
  { id: "review", label: "Ask a customer for a review", hint: "Short message to send after a job" },
  { id: "referral", label: "Share a referral message", hint: "For partners and happy customers" },
];

/** One shareable destination for the chosen partnership. Every URL comes from the published-path builders. */
interface Target {
  key: string;
  label: string;
  kind: "visit" | "community" | "quote";
  url: string;
  text: string;
  flyer: FlyerModel | null;
}

function NeedsCommunity({ p }: { p: PartnerInquiry }) {
  return (
    <p className="text-slate">
      Community visits are not turned on for {p.org || p.name} yet.{" "}
      <Link
        {...partnerLink(p.id)}
        className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-2"
      >
        Open this partnership
      </Link>{" "}
      to turn them on.
    </p>
  );
}

function TargetSelect({
  id,
  options,
  value,
  onChange,
  label,
}: {
  id: string;
  options: Target[];
  value: string;
  onChange: (k: string) => void;
  label: string;
}) {
  if (options.length < 2) return null;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className={labelCls}>
        {label}
      </label>
      <select id={id} className={field} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.key} value={o.key}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function IntentPanel({
  intent,
  p,
  community,
  visits,
  pack,
  initialVisit,
}: {
  intent: PromoteIntent;
  p: PartnerInquiry;
  community: CommunitySettings | null;
  visits: VisitWithAppointments[];
  pack: ToolkitPack;
  initialVisit: string | undefined;
}) {
  const origin = promoOrigin();
  const final = qrAllowed(origin);
  const org = p.org || p.name;
  const actions = useInquiryActions();
  const [pick, setPick] = useState<string>(initialVisit ? `visit:${initialVisit}` : "");
  const [linkErr, setLinkErr] = useState("");
  const code = p.extras?.linkCode ?? null;

  const communityName = community?.publicName ?? org;
  const cUrl = community ? communityUrl(origin, community.communityId) : "";
  const ctx = (v?: VisitWithAppointments) => ({
    businessName: business.name,
    communityName,
    communityUrl: cUrl,
    visitUrl: v && community ? visitUrl(origin, community.communityId, v.publicId) : cUrl,
  });
  const promotable = visits.filter((v) => promoState(v) !== "ended");
  const visitTargets: Target[] = community
    ? promotable.map((v) => {
        const url = visitUrl(origin, community.communityId, v.publicId);
        return {
          key: `visit:${v.id}`,
          label: `${noYear(v.localDate)} (${promoState(v) === "confirmed" ? "confirmed" : "proposed"})`,
          kind: "visit" as const,
          url,
          text: announcement(v, ctx(v)),
          flyer: visitFlyer(v, community, url),
        };
      })
    : [];
  const communityTarget: Target[] = community
    ? [
        {
          key: "community",
          label: "Community page (always open)",
          kind: "community",
          url: cUrl,
          text: communityShareText(ctx()),
          flyer: communityFlyer(community, cUrl),
        },
      ]
    : [];
  const quoteTarget: Target[] = code
    ? [
        {
          key: "quote",
          label: "Quote request link",
          kind: "quote",
          url: referralUrl(origin, code),
          text: `Want your car detailed? Request a quote from ${business.name}: ${referralUrl(origin, code)}`,
          flyer: null,
        },
      ]
    : [];
  const choose = (list: Target[]) => list.find((t) => t.key === pick) ?? list[0];
  const idBase = `promote-${p.id}`;
  const title = (t: Target) => `${org}: ${t.label}`;

  if (intent === "review") {
    const list = customerResources(pack).filter((r) => r.id.includes("review"));
    return (
      <div className="space-y-3">
        <p className="text-sm text-slate">
          Ask once, a day or two after a job, and never offer anything in return. Edit before you
          use it; nothing is sent for you.
        </p>
        <ul className="space-y-2">
          {list.map((r) => (
            <ResourceCard key={r.id} r={r} />
          ))}
        </ul>
      </div>
    );
  }

  if (intent === "referral") {
    const t = quoteTarget[0];
    const list = customerResources(pack).filter((r) => r.id.includes("referral"));
    return (
      <div className="space-y-4">
        {t ? (
          <div className="space-y-3">
            <p className="text-sm text-slate">
              Customers who request a quote through this link are tagged with {org}.
            </p>
            {!final && <PreviewNotice />}
            <LinkBlock idBase={`${idBase}-quote`} url={t.url} title={title(t)} />
            <MessageBlock shareText={t.text} title={title(t)} />
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-slate">
              {org} does not have a quote link yet. It tags anyone who requests a quote through it.
            </p>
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
            {linkErr && <Notice tone="warn">{linkErr}</Notice>}
          </div>
        )}
        {list.length > 0 && (
          <div className="space-y-2">
            <h3 className="font-semibold text-ink">
              Thank-you and referral request for a customer
            </h3>
            <ul className="space-y-2">
              {list.map((r) => (
                <ResourceCard key={r.id} r={r} />
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  // The remaining intents need the community page.
  if (!community) return <NeedsCommunity p={p} />;

  if (intent === "visit") {
    const t = choose(visitTargets);
    if (!t)
      return (
        <div className="space-y-2">
          <p className="text-slate">There is no open or confirmed visit to share right now.</p>
          <Link {...newVisitLink(p.id)} className={btn({ variant: "primary", size: "sm" })}>
            Arrange a visit
          </Link>
        </div>
      );
    return (
      <div className="space-y-4" data-testid="promote-visit">
        <TargetSelect
          id={`${idBase}-visit`}
          label="Which visit?"
          options={visitTargets}
          value={t.key}
          onChange={setPick}
        />
        {!final && <PreviewNotice />}
        <LinkBlock idBase={`${idBase}-v`} url={t.url} title={title(t)} />
        <MessageBlock shareText={t.text} title={title(t)} />
      </div>
    );
  }

  if (intent === "link") {
    const t = communityTarget[0] as Target;
    return (
      <div className="space-y-4" data-testid="promote-link">
        <p className="text-sm text-slate">
          A permanent link. It always shows the visits that are open right now.
        </p>
        {!final && <PreviewNotice />}
        <LinkBlock idBase={`${idBase}-c`} url={t.url} title={title(t)} />
        <MessageBlock shareText={t.text} title={title(t)} />
      </div>
    );
  }

  if (intent === "flyer") {
    const options = [...visitTargets, ...communityTarget];
    const t = choose(options) as Target;
    return (
      <div className="space-y-4" data-testid="promote-flyer">
        <TargetSelect
          id={`${idBase}-flyer-pick`}
          label="What is the flyer for?"
          options={options}
          value={t.key}
          onChange={setPick}
        />
        {t.flyer ? (
          <FlyerCard
            key={t.key}
            model={t.flyer}
            fileName={`${idBase}-${t.key.replace(/\W+/g, "-")}`}
            final={final}
          />
        ) : null}
      </div>
    );
  }

  // qr
  const options = [...visitTargets, ...communityTarget, ...quoteTarget];
  const t = choose(options) as Target;
  return (
    <div className="space-y-4" data-testid="promote-qr">
      <TargetSelect
        id={`${idBase}-qr-pick`}
        label="Where should the QR code lead?"
        options={options}
        value={t.key}
        onChange={setPick}
      />
      {final ? (
        <QrBlock key={t.key} url={t.url} title={title(t)} />
      ) : (
        <>
          <PreviewNotice />
          <p className="text-sm text-slate">
            A QR code is only made for a final public address, so it never points to a link that
            will not work.
          </p>
        </>
      )}
    </div>
  );
}

function PartnerIntents({
  p,
  visits,
  pack,
  intent,
  setIntent,
  initialVisit,
}: {
  p: PartnerInquiry;
  visits: VisitWithAppointments[];
  pack: ToolkitPack;
  intent: PromoteIntent | null;
  setIntent: (i: PromoteIntent | null) => void;
  initialVisit: string | undefined;
}) {
  const q = useCommunitySettings(p.id);
  const community = q.data?.enabled && q.data.communityId ? q.data : null;
  return (
    <ul className="space-y-2" data-testid="promote-intents">
      {INTENTS.map((it) => {
        const open = intent === it.id;
        return (
          <li key={it.id} className="rounded-lg border border-line-light bg-white">
            <h2>
              <button
                type="button"
                aria-expanded={open}
                aria-controls={`intent-${it.id}`}
                onClick={() => setIntent(open ? null : it.id)}
                className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2 text-left"
              >
                <span>
                  <span className="block font-semibold text-ink">{it.label}</span>
                  <span className="block text-sm text-slate">{it.hint}</span>
                </span>
                <ChevronDown
                  className={`size-5 shrink-0 text-slate transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>
            </h2>
            {open && (
              <div id={`intent-${it.id}`} role="region" aria-label={it.label} className="px-4 pb-4">
                {q.isLoading && it.id !== "review" ? (
                  <Loading label="Loading…" />
                ) : (
                  <IntentPanel
                    intent={it.id}
                    p={p}
                    community={community}
                    visits={visits}
                    pack={pack}
                    initialVisit={initialVisit}
                  />
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Promote your business, organized by what the owner wants to do. Everything is generated from the
 * chosen partnership and its real visits, with the published URL builders. Nothing is sent.
 */
export function PromoteView({
  pack,
  partnerships,
  visits,
  initial,
}: {
  pack: ToolkitPack;
  partnerships: PartnerInquiry[];
  visits: VisitWithAppointments[];
  initial: {
    partner?: string | undefined;
    visit?: string | undefined;
    intent?: PromoteIntent | undefined;
  };
}): ReactNode {
  const usable = partnerships.filter(
    (p) => effectiveStage(p.extras?.stage ?? null, p.status) !== "not_proceeding",
  );
  const withVisit = usable.find((p) =>
    visits.some((v) => v.partnerId === p.id && promoState(v) !== "ended"),
  );
  const [partnerId, setPartnerId] = useState(
    usable.find((p) => p.id === initial.partner)?.id ?? withVisit?.id ?? usable[0]?.id ?? "",
  );
  const [intent, setIntent] = useState<PromoteIntent | null>(initial.intent ?? null);
  const p = usable.find((x) => x.id === partnerId);

  return (
    <div className="space-y-5 lg:max-w-3xl">
      {usable.length === 0 ? (
        <div className={card}>
          <p className="text-slate">
            Review and referral messages work without a partnership. Links, QR codes and flyers
            appear once you have one.
          </p>
        </div>
      ) : (
        <div className="space-y-1">
          <label htmlFor="promote-partner" className={labelCls}>
            For which partnership?
          </label>
          <select
            id="promote-partner"
            className={field}
            value={partnerId}
            onChange={(e) => setPartnerId(e.target.value)}
          >
            {usable.map((x) => (
              <option key={x.id} value={x.id}>
                {x.org || x.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {p ? (
        <PartnerIntents
          key={p.id}
          p={p}
          visits={visits.filter((v) => v.partnerId === p.id)}
          pack={pack}
          intent={intent}
          setIntent={setIntent}
          initialVisit={initial.partner === p.id ? initial.visit : undefined}
        />
      ) : (
        <ul className="space-y-2">
          {customerResources(pack).map((r) => (
            <ResourceCard key={r.id} r={r} />
          ))}
        </ul>
      )}
    </div>
  );
}
