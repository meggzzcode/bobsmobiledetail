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
import { SHOW_GROWTH } from "@/config/manager";

const noYear = (d: string) => formatLocalDateLong(d).replace(/,\s*\d{4}$/, "");

interface IntentDef {
  id: PromoteIntent;
  label: string;
  hint: string;
}

/**
 * Tools grouped by what the owner wants to do. The first three groups are community materials: they need a
 * partnership (and then everything in them comes from THAT partnership). Reviews and referrals are about the
 * customers the owner already has and never ask for a partnership.
 */
const GROUPS: { id: string; title: string; community: boolean; intents: IntentDef[] }[] = [
  {
    id: "visit",
    title: "Promote an upcoming community visit",
    community: true,
    intents: [
      {
        id: "visit",
        label: "Share an upcoming community visit",
        hint: "Link and message for one visit",
      },
    ],
  },
  {
    id: "link",
    title: "Share a community link",
    community: true,
    intents: [
      {
        id: "link",
        label: "Share the community booking link",
        hint: "The permanent page for this community",
      },
      { id: "qr", label: "Get a QR code", hint: "For a flyer, sign or table" },
    ],
  },
  {
    id: "flyer",
    title: "Create a flyer",
    community: true,
    intents: [{ id: "flyer", label: "Create a flyer", hint: "Print or download a flyer" }],
  },
  {
    id: "review",
    title: "Request a review",
    community: false,
    intents: [
      {
        id: "review",
        label: "Ask a customer for a review",
        hint: "Short message to send after a job",
      },
    ],
  },
  {
    id: "referral",
    title: "Encourage referrals",
    community: false,
    intents: [
      {
        id: "referral",
        label: "Share a referral message",
        hint: "A thank-you and referral request for customers",
      },
    ],
  },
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
  // Soonest first, so the next visit is the one already selected.
  const promotable = visits
    .filter((v) => promoState(v) !== "ended")
    .sort((a, b) => a.startAt.localeCompare(b.startAt));
  const visitTargets: Target[] = community
    ? promotable.map((v) => {
        const url = visitUrl(origin, community.communityId, v.publicId);
        return {
          key: `visit:${v.id}`,
          label: `${communityName} · ${noYear(v.localDate)} (${promoState(v) === "confirmed" ? "confirmed" : "proposed"})`,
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
          label: `${communityName} · community page (always open)`,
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
          label: `${communityName} · booking link`,
          kind: "quote",
          url: referralUrl(origin, code),
          text: `Want your car detailed? Book your detail with ${business.name}: ${referralUrl(origin, code)}`,
          flyer: null,
        },
      ]
    : [];
  const choose = (list: Target[]) => list.find((t) => t.key === pick) ?? list[0];
  const idBase = `promote-${p.id}`;
  const title = (t: Target) => `${org}: ${t.label}`;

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
    const options = [...communityTarget, ...quoteTarget];
    const t = choose(options) as Target;
    return (
      <div className="space-y-4" data-testid="promote-link">
        <p className="text-sm text-slate">
          {t.kind === "quote"
            ? `Customers who book through this link are tagged with ${org}.`
            : "A permanent link. It always shows the visits that are open right now."}
        </p>
        <TargetSelect
          id={`${idBase}-link-pick`}
          label="Which link?"
          options={options}
          value={t.key}
          onChange={setPick}
        />
        {!final && <PreviewNotice />}
        <LinkBlock idBase={`${idBase}-c`} url={t.url} title={title(t)} />
        <MessageBlock shareText={t.text} title={title(t)} />
        {!code && (
          <div className="space-y-2">
            <p className="text-sm text-slate">
              {org} does not have a booking link yet. It tags anyone who books through it.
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
              Create a booking link
            </button>
            {linkErr && <Notice tone="warn">{linkErr}</Notice>}
          </div>
        )}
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

/** One tool in the list: a heading button that opens its panel in place. */
function IntentRow({
  it,
  open,
  onToggle,
  children,
}: {
  it: IntentDef;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <li className="rounded-lg border border-line-light bg-white">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`intent-${it.id}`}
          onClick={onToggle}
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
      </h3>
      {open && (
        <div
          id={`intent-${it.id}`}
          role="region"
          // Not just the label: the group heading ("Create a flyer") already names a landmark, and landmark names must be unique.
          aria-label={`${it.label}: ${it.hint}`}
          className="px-4 pb-4"
        >
          {children}
        </div>
      )}
    </li>
  );
}

/** Community tools for the CHOSEN partnership: every link, QR code, flyer and message comes from it. */
function CommunityIntentBody({
  it,
  p,
  visits,
  pack,
  initialVisit,
}: {
  it: IntentDef;
  p: PartnerInquiry;
  visits: VisitWithAppointments[];
  pack: ToolkitPack;
  initialVisit: string | undefined;
}) {
  const q = useCommunitySettings(p.id);
  const community = q.data?.enabled && q.data.communityId ? q.data : null;
  if (q.isLoading) return <Loading label="Loading…" />;
  return (
    <IntentPanel
      intent={it.id}
      p={p}
      community={community}
      visits={visits}
      pack={pack}
      initialVisit={initialVisit}
    />
  );
}

/** Review and referral messages: about the owner's customers, not about any partnership. */
function CustomerIntentBody({ intent, pack }: { intent: PromoteIntent; pack: ToolkitPack }) {
  const key = intent === "review" ? "review" : "referral";
  const list = customerResources(pack).filter((r) => r.id.includes(key));
  return (
    <div className="space-y-3" data-testid={`promote-${key}`}>
      <p className="text-sm text-slate">
        {key === "review"
          ? "Ask once, a day or two after a job, and never offer anything in return. Edit before you use it; nothing is sent for you."
          : "Thank a happy customer and mention that new customers are welcome. Edit before you use it; nothing is sent for you."}
      </p>
      <ul className="space-y-2">
        {list.map((r) => (
          <ResourceCard key={r.id} r={r} />
        ))}
      </ul>
    </div>
  );
}

/**
 * Promote your business, grouped by purpose. Community tools use the partnership chosen here (never guessed
 * for the owner when there is more than one); review and referral tools need no partnership at all.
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
  // The partner is whoever the owner came from: the one named in the link, else the owner of the named visit,
  // else the only partnership there is. With several and no hint nothing is chosen for them.
  const fromVisit = initial.visit
    ? visits.find((v) => v.id === initial.visit)?.partnerId
    : undefined;
  const hinted = usable.find((p) => p.id === (initial.partner ?? fromVisit));
  const [partnerId, setPartnerId] = useState(
    hinted?.id ?? (usable.length === 1 ? usable[0]!.id : ""),
  );
  const [intent, setIntent] = useState<PromoteIntent | null>(initial.intent ?? null);
  const p = usable.find((x) => x.id === partnerId);
  const initialVisit =
    initial.visit && (initial.partner === p?.id || fromVisit === p?.id) ? initial.visit : undefined;
  const nameOf = (x: PartnerInquiry) => x.org || x.name;
  const hasWork = (x: PartnerInquiry) =>
    visits.some((v) => v.partnerId === x.id && promoState(v) !== "ended");
  // Partnerships with something to promote first, so the likely choice is near the top.
  const ordered = [...usable].sort(
    (a, b) => Number(hasWork(b)) - Number(hasWork(a)) || nameOf(a).localeCompare(nameOf(b)),
  );

  return (
    <div className="space-y-6 lg:max-w-3xl" data-testid="promote-intents">
      {GROUPS.filter((g) => SHOW_GROWTH || !g.community).map((g) => (
        <section key={g.id} aria-labelledby={`pg-${g.id}`} className="space-y-2">
          <h2 id={`pg-${g.id}`} className="font-display text-[1.4rem] font-bold text-ink">
            {g.title}
          </h2>
          {g.id === "visit" && (
            <div className="space-y-1" data-testid="promote-partner-pick">
              {usable.length === 0 ? (
                <p className="text-sm text-slate">
                  Visit links, QR codes and flyers are made for one partnership, so they appear once
                  you have one.
                </p>
              ) : (
                <>
                  <label htmlFor="promote-partner" className={labelCls}>
                    Community materials for which partnership?
                  </label>
                  <select
                    id="promote-partner"
                    className={field}
                    value={partnerId}
                    onChange={(e) => setPartnerId(e.target.value)}
                  >
                    {!p && (
                      <option value="" disabled>
                        Choose a partnership
                      </option>
                    )}
                    {ordered.map((x) => (
                      <option key={x.id} value={x.id}>
                        {nameOf(x)}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>
          )}
          <ul className="space-y-2">
            {g.intents.map((it) => (
              <IntentRow
                key={it.id}
                it={it}
                open={intent === it.id && (!g.community || !!p)}
                onToggle={() => setIntent(intent === it.id ? null : it.id)}
              >
                {g.community ? (
                  p ? (
                    <CommunityIntentBody
                      key={p.id}
                      it={it}
                      p={p}
                      visits={visits.filter((v) => v.partnerId === p.id)}
                      pack={pack}
                      initialVisit={initialVisit}
                    />
                  ) : null
                ) : (
                  <CustomerIntentBody intent={it.id} pack={pack} />
                )}
              </IntentRow>
            ))}
          </ul>
          {g.community && !p && usable.length > 0 && (
            <p className="text-sm text-slate" data-testid="promote-choose-partner">
              Choose a partnership above to use these.
            </p>
          )}
        </section>
      ))}
    </div>
  );
}
