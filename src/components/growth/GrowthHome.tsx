import { Link, useCanGoBack, useRouter } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { LoadGate } from "@/components/manager/ui";
import {
  growthLink,
  visitLink,
  type GrowthSearch,
  type GrowthSection,
} from "@/features/manager/links";
import { useInquiries } from "@/features/manager/source";
import { useOpportunitySummary } from "@/features/opportunities/hooks";
import { opportunitiesLink } from "@/features/opportunities/links";
import { useHydrated } from "@/hooks/use-hydrated";
import type { PartnerInquiry } from "@/features/manager/types";
import { useVisits } from "@/features/scheduling";
import { attention } from "@/features/toolkit/growth-model";
import { useToolkitPack } from "@/features/toolkit/source";
import { FindPartners } from "./FindPartners";
import { MyPartnerships } from "./MyPartnerships";
import { partnershipSummary } from "./summary";
import { PromoteView } from "./PromoteView";
import { SHOW_GROWTH } from "@/config/manager";
import { ErrorBox, Loading, Notice } from "./kit";

const TITLES: Record<GrowthSection, string> = {
  partnerships: "My partnerships",
  find: "Find new partners",
  promote: "Promote your business",
};

const BACK =
  "inline-flex min-h-11 items-center text-sm font-semibold text-ink underline underline-offset-4";

function Entry({
  section,
  title,
  line,
}: {
  section: GrowthSection | "opportunities";
  title: string;
  line: string;
}) {
  return (
    <li>
      <Link
        {...(section === "opportunities" ? opportunitiesLink() : growthLink(section))}
        className="grid min-h-20 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-line-light bg-white p-4 hover:border-ink"
        data-testid={`growth-${section}`}
      >
        <span className="min-w-0">
          <span className="block font-display text-[1.4rem] font-bold leading-tight text-ink">
            {title}
          </span>
          <span className="block text-sm text-slate">{line}</span>
        </span>
        <ChevronRight className="size-5 text-slate" aria-hidden="true" />
      </Link>
    </li>
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function Overview({
  partnerships,
  loaded,
  prospectCount,
}: {
  partnerships: PartnerInquiry[];
  loaded: boolean;
  prospectCount: number | null;
}) {
  const vq = useVisits();
  const visits = vq.data ?? [];
  const sum = partnershipSummary(partnerships, visits);
  const hydrated = useHydrated();
  const [showTools, setShowTools] = useState(false);
  const opps = useOpportunitySummary();
  // The count is only known in the browser (it depends on today's date); no permanent zero.
  const oppCount = hydrated && opps.state === "ready" ? opps.total : 0;
  const nameOf = (id: string) => {
    const p = partnerships.find((x) => x.id === id);
    return p ? p.org || p.name : "Community";
  };
  const needs = attention(visits, nameOf);
  // Until there is a partnership (or he asks), keep it to the one section most owners use: customers who already
  // know him. Partner tools are one tap away, never removed.
  const tools = showTools || (loaded && partnerships.length > 0);
  const mine = !loaded
    ? "Loading…"
    : partnerships.length === 0
      ? "None yet. Save one from Find new partners."
      : [plural(sum.total, "partnership"), sum.upcoming ? `${sum.upcoming} confirmed` : ""]
          .filter(Boolean)
          .join(" · ");
  return (
    <div className="space-y-6">
      {needs.length > 0 && (
        <div className="space-y-2" data-testid="growth-attention">
          <h2 className="font-semibold text-ink">Needs your decision</h2>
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
          </ul>
        </div>
      )}
      <ul className="space-y-3">
        <Entry
          section="opportunities"
          title="Customer opportunities"
          line={
            oppCount > 0
              ? plural(oppCount, "customer opportunity", "customer opportunities")
              : "Customers and businesses that already know you"
          }
        />
        {tools && (
          <>
            <Entry section="partnerships" title="My partnerships" line={mine} />
            <Entry
              section="find"
              title="Find new partners"
              line={
                prospectCount === null
                  ? "Researched places and where to look"
                  : `${plural(prospectCount, "researched place")} to review, plus where to look`
              }
            />
            <Entry
              section="promote"
              title="Promote your business"
              line="Links, QR codes, flyers and review requests"
            />
          </>
        )}
      </ul>
      {!tools && loaded && (
        <button
          type="button"
          onClick={() => setShowTools(true)}
          data-testid="growth-show-tools"
          className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
        >
          Partner tools: find places, flyers and QR codes
        </button>
      )}
    </div>
  );
}

/**
 * Grow My Business: a short overview and four views of ONE static page, chosen with ?section=.
 * 1 My partnerships, 2 Find new partners, 3 Promote your business.
 */
export function GrowthHome({ search = {} }: { search?: GrowthSearch }) {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const list = useInquiries();
  const pack = useToolkitPack();
  const vq = useVisits();
  const partnerships = useMemo(
    () => list.inquiries.filter((i): i is PartnerInquiry => i.kind === "partnership"),
    [list.inquiries],
  );
  // With the partner tools hidden, only the review and referral messages remain.
  const section = SHOW_GROWTH ? search.section : "promote";
  const prospects = pack.state === "ready" ? pack.pack.prospects.length : null;

  let body: ReactNode;
  if (!section) {
    body = (
      <LoadGate list={list}>
        <Overview partnerships={partnerships} loaded prospectCount={prospects} />
      </LoadGate>
    );
  } else if (section === "partnerships") {
    body = (
      <LoadGate list={list}>
        {vq.isError && (
          <Notice tone="warn">
            Visits could not be loaded. Partnerships are shown without them.
          </Notice>
        )}
        <MyPartnerships partnerships={partnerships} visits={vq.data ?? []} />
      </LoadGate>
    );
  } else {
    const toolkit = (
      render: (p: Extract<typeof pack, { state: "ready" }>["pack"]) => ReactNode,
    ) => (
      <>
        {pack.state === "loading" && <Loading label="Loading your materials…" />}
        {pack.state === "error" && (
          <ErrorBox
            message={
              pack.kind === "auth" ? "Your sign-in has ended." : "We couldn't load your research."
            }
            retry={() => (pack.kind === "auth" ? window.location.reload() : pack.retry())}
          />
        )}
        {pack.state === "ready" && render(pack.pack)}
      </>
    );
    body =
      section === "find" ? (
        toolkit((tp) => (
          <FindPartners
            pack={tp}
            partnerships={partnerships.map((p) => ({ id: p.id, org: p.org || p.name }))}
          />
        ))
      ) : (
        <LoadGate list={list}>
          {toolkit((tp) => (
            <PromoteView
              pack={tp}
              partnerships={partnerships}
              visits={vq.data ?? []}
              initial={{ partner: search.partner, visit: search.visit, intent: search.intent }}
            />
          ))}
        </LoadGate>
      );
  }

  return (
    <div className="space-y-6 lg:max-w-3xl">
      <div className="space-y-1">
        {section && SHOW_GROWTH ? (
          <Link {...growthLink()} className={BACK}>
            ← Grow My Business
          </Link>
        ) : canGoBack ? (
          // Reached from Home or from More: back goes to wherever the owner came from.
          <button type="button" onClick={() => router.history.back()} className={BACK}>
            ← Back
          </button>
        ) : (
          <Link to="/manager" className={BACK}>
            ← Home
          </Link>
        )}
        <h1 className="page-title">
          {!SHOW_GROWTH ? "Reviews and referrals" : section ? TITLES[section] : "Grow My Business"}
        </h1>
        {!section && (
          <p className="pt-1 text-slate">
            Start with customers who may want to hear from you, then work with partners. You decide
            and send everything yourself.
          </p>
        )}
        {section === "find" && (
          <p className="pt-1 text-[0.95rem] text-slate">
            Places that may want a convenient on-site detailing day, or could simply send you
            customers.
          </p>
        )}
        {section === "promote" && (
          <p className="pt-1 text-[0.95rem] text-slate">
            Choose what you want to do. Copy or share it yourself; nothing is sent for you.
          </p>
        )}
      </div>
      {body}
    </div>
  );
}
