import { business } from "@/content";
import {
  formatLocalDateLong,
  formatMoney,
  formatTimeRange,
  useCommunitySettings,
} from "@/features/scheduling";
import type { FlyerModel } from "@/features/toolkit/promo/flyer";
import {
  communityUrl,
  referralUrl,
  promoOrigin,
  visitUrl,
  type PromoOrigin,
} from "@/features/toolkit/promo/links";
import {
  announcement,
  communityShareText,
  deadlineText,
  promoState,
} from "@/features/toolkit/promo/wording";
import type { CommunitySettings, VisitWithAppointments } from "@/shared/scheduling-types";
import { Notice } from "./kit";
import { PromoPanel } from "./PromoPanel";

function durationText(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return min % 60 ? `${h} hr ${min % 60} min` : `${h} hr`;
}

const noYear = (d: string) => formatLocalDateLong(d).replace(/,\s*\d{4}$/, "");

export function visitFlyer(
  v: VisitWithAppointments,
  s: CommunitySettings,
  url: string,
): FlyerModel | null {
  const st = promoState(v);
  if (st === "ended") return null;
  return {
    kind: "visit",
    businessName: business.name,
    phone: business.phoneDisplay,
    communityName: s.publicName,
    url,
    date: noYear(v.localDate),
    time: formatTimeRange(v.startAt, v.endAt),
    service: v.service.name,
    price: formatMoney(v.service.priceCents),
    duration: `about ${durationText(v.service.durationMin)}`,
    ...(s.publicWorkArea ? { workArea: s.publicWorkArea } : {}),
    status: st,
    deadline: deadlineText(v),
  };
}

export function communityFlyer(s: CommunitySettings, url: string): FlyerModel {
  return {
    kind: "community",
    businessName: business.name,
    phone: business.phoneDisplay,
    communityName: s.publicName,
    url,
  };
}

/**
 * Promotion material for one partnership: its permanent community link, each visit that can still be
 * promoted, and the permanent referral link. Ended visits are never promoted.
 */
export function PartnerPromo({
  partnerId,
  orgName,
  linkCode,
  visits,
  only,
}: {
  partnerId: string;
  orgName: string;
  linkCode?: string | null | undefined;
  visits: VisitWithAppointments[];
  /** Show just this visit (and the permanent link). */
  only?: VisitWithAppointments | undefined;
}) {
  const q = useCommunitySettings(partnerId);
  const origin = promoOrigin();
  const s = q.data;
  const list = (only ? [only] : visits).filter((v) => promoState(v) !== "ended");
  const community = s?.enabled && s.communityId ? s : null;
  const cUrl = community ? communityUrl(origin, community.communityId) : "";
  const ctx = (v?: VisitWithAppointments) => ({
    businessName: business.name,
    communityName: community?.publicName ?? orgName,
    communityUrl: cUrl,
    visitUrl: v && community ? visitUrl(origin, community.communityId, v.publicId) : cUrl,
  });
  return (
    <div className="space-y-4">
      {only && promoState(only) === "ended" && (
        <Notice>
          This visit is not going ahead, so it is not promoted. Share the community page instead.
        </Notice>
      )}
      {community && (
        <PromoPanel
          idBase={`community-${partnerId}`}
          title={`${community.publicName}: community page`}
          note="A permanent link. It always shows the visits that are open right now."
          url={cUrl}
          origin={origin}
          shareText={communityShareText(ctx())}
          flyer={communityFlyer(community, cUrl)}
        />
      )}
      {community &&
        list.map((v) => {
          const url = visitUrl(origin, community.communityId, v.publicId);
          return (
            <PromoPanel
              key={v.id}
              idBase={`visit-${v.id}`}
              title={`${noYear(v.localDate)}: ${promoState(v) === "confirmed" ? "confirmed" : "proposed"} visit`}
              url={url}
              origin={origin}
              shareText={announcement(v, ctx(v))}
              flyer={visitFlyer(v, community, url)}
            />
          );
        })}
      {!only && linkCode && (
        <PromoPanel
          idBase={`referral-${partnerId}`}
          title={`${orgName}: quote request link`}
          note="Customers who request a quote through this link are tagged with this partnership."
          url={referralUrl(origin, linkCode)}
          origin={origin}
          shareText={`Want your car detailed? Request a quote from ${business.name}: ${referralUrl(origin, linkCode)}`}
        />
      )}
      {!community && !linkCode && (
        <p className="text-sm text-slate">
          No links yet. Turn on the community page, or create a quote link, to get something to
          share.
        </p>
      )}
    </div>
  );
}
