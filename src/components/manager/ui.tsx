import { Link } from "@tanstack/react-router";
import { DEMO_MODE } from "@/config/demo";
import { managerBrand } from "@/config/brand";
import {
  Briefcase,
  CalendarClock,
  Car,
  Check,
  ChevronRight,
  CircleDot,
  FileText,
  Handshake,
  MessageCircle,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { STATUS_LABELS, type Inquiry, type InquiryStatus } from "@/features/manager/types";
import { effectiveStage, followUpBucket, isOpenStatus, stageLabel } from "@/shared/outbound";
import { todayInGeorgia } from "@/shared/inquiry";
import { listPreview, TO_CONFIRM } from "@/features/manager/quote-display";

/** Owner pages are never indexed, whatever the site's demo setting. */
export function managerHead(title: string) {
  const t = `${title} — ${managerBrand.titleOwner} ${managerBrand.productName}${DEMO_MODE ? " (demo)" : ""}`;
  return {
    meta: [
      { title: t },
      {
        name: "description",
        content: DEMO_MODE
          ? `Demonstration of the owner ${managerBrand.productName} for ${managerBrand.businessName}.`
          : "Private owner app.",
      },
      { property: "og:title", content: t },
      {
        property: "og:description",
        content: DEMO_MODE ? "Demonstration of the owner Business Manager." : "Private owner app.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  };
}

export function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Every status has its own icon and its label: it is never shown by colour alone. */
const TONE: Record<InquiryStatus, { cls: string; Icon: LucideIcon }> = {
  new: { cls: "bg-teal-deep text-white border-teal-deep", Icon: CircleDot },
  contacted: { cls: "bg-stone text-ink border-line-light", Icon: MessageCircle },
  quoted: { cls: "bg-stone text-ink border-line-light", Icon: FileText },
  agreed: { cls: "bg-white text-teal-deep border-teal-deep", Icon: Handshake },
  completed: { cls: "bg-teal-deep/10 text-teal-deep border-teal-deep/40", Icon: Check },
  closed: { cls: "bg-transparent text-muted-ink border-dashed border-input", Icon: XCircle },
};

export function StatusBadge({ status }: { status: InquiryStatus }) {
  const { cls, Icon } = TONE[status];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cls}`}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {STATUS_LABELS[status]}
    </span>
  );
}

export function KindTag({ kind }: { kind: Inquiry["kind"] }) {
  const Icon = kind === "quote" ? Car : Briefcase;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.7rem] font-semibold uppercase tracking-wider ${kind === "quote" ? "bg-teal/15 text-teal-deep" : "bg-pink/15 text-pink-deep"}`}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {kind === "quote" ? "Quote request" : "Partnership"}
    </span>
  );
}

/** "Added by you" (owner-created) or "Website" (submitted through the public form). */
export function OriginChip({ i }: { i: Pick<Inquiry, "addedBy"> }) {
  const manual = i.addedBy === "manual";
  return (
    <span
      data-testid="origin-chip"
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[0.7rem] font-semibold ${manual ? "border-teal-deep bg-teal-deep text-white" : "border-line-light bg-white text-slate"}`}
    >
      {manual ? "Added by you" : "Website"}
    </span>
  );
}

/** Partnership pipeline stage (the stored stage, or the displayed default). */
export function StageBadge({ i }: { i: Inquiry }) {
  if (i.kind !== "partnership") return null;
  return (
    <span
      data-testid="stage-badge"
      className="inline-flex items-center rounded-full border border-pink-deep/40 bg-white px-2.5 py-0.5 text-xs font-semibold text-pink-deep"
    >
      {stageLabel(effectiveStage(i.extras?.stage ?? null, i.status))}
    </span>
  );
}

const DAY = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});
/** "Dec 5, 2026" from YYYY-MM-DD (no timezone drift). */
export function formatDay(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? ymd : DAY.format(d);
}

/** "Follow up Dec 5", "Follow up today" or "Overdue since Dec 1". Finished records show nothing. */
export function FollowUpTag({ i }: { i: Pick<Inquiry, "followUpDate" | "status"> }) {
  if (!i.followUpDate || !isOpenStatus(i.status)) return null;
  const b = followUpBucket(i.followUpDate, todayInGeorgia());
  const tone =
    b === "overdue" ? "text-destructive" : b === "today" ? "text-teal-deep" : "text-slate";
  const text =
    b === "today"
      ? "Follow up today"
      : b === "overdue"
        ? `Overdue since ${formatDay(i.followUpDate)}`
        : `Follow up ${formatDay(i.followUpDate)}`;
  return (
    <span
      data-testid="followup-tag"
      data-bucket={b}
      className={`inline-flex items-center gap-1 text-sm font-semibold ${tone}`}
    >
      <CalendarClock className="size-4" aria-hidden="true" />
      {text}
    </span>
  );
}

export function inquiryTitle(i: Inquiry) {
  const t = i.kind === "quote" ? i.name || i.org : i.org || i.name;
  return t || "Unnamed record";
}
export function inquirySubtitle(i: Inquiry) {
  if (i.kind === "quote")
    return [i.makeModel || i.vehicle, i.service || i.concern, i.name ? i.org : ""]
      .filter(Boolean)
      .join(" · ");
  return [i.propertyType, i.location].filter(Boolean).join(" · ");
}

/** Concise list preview of a quote request: vehicle, service, location, estimate, "another vehicle". */
function QuotePreview({ i }: { i: Extract<Inquiry, { kind: "quote" }> }) {
  const p = listPreview(i);
  const veh = [i.makeModel || i.vehicle, i.makeModel && i.vehicle ? `(${i.vehicle})` : ""]
    .filter(Boolean)
    .join(" ");
  return (
    <>
      <span data-testid="row-what" className="block truncate text-sm text-ink">
        {[veh, p.service].filter(Boolean).join(" · ")}
      </span>
      {(p.location || p.estimate) && (
        <span className="block text-sm text-slate">
          {p.location}
          {p.location && p.estimate ? " · " : ""}
          {p.estimate && (
            <span data-testid="row-estimate">
              Estimate{" "}
              <span className="font-semibold text-ink">
                {p.estimate === TO_CONFIRM ? TO_CONFIRM.toLowerCase() : p.estimate}
              </span>
            </span>
          )}
        </span>
      )}
      {p.another && (
        <span data-testid="row-another" className="block truncate text-sm text-muted-ink">
          Also interested in another vehicle
        </span>
      )}
    </>
  );
}

export function InquiryRow({ i }: { i: Inquiry }) {
  const pref =
    i.kind === "quote"
      ? [i.preferredDate, i.preferredTime.split(" — ")[0]].filter(Boolean).join(", ")
      : i.timeframe;
  // Left accent separates the two kinds at a glance (teal = customer quote, magenta = partnership);
  // a filled dot marks anything still new.
  const className = `relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border border-l-4 border-line-light bg-white py-3 pr-3 pl-3.5 transition-colors duration-(--motion-fast) hover:border-ink/40 ${i.kind === "quote" ? "border-l-teal" : "border-l-pink"}`;
  const body = (
    <>
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <KindTag kind={i.kind} />
          <OriginChip i={i} />
          <span className="text-xs text-muted-ink">{formatWhen(i.receivedAt)}</span>
        </span>
        <span className="mt-1 block truncate font-display text-[1.35rem] leading-tight font-bold text-ink">
          {inquiryTitle(i)}
        </span>
        {i.kind === "quote" ? (
          <QuotePreview i={i} />
        ) : (
          <span className="block truncate text-sm text-slate">{inquirySubtitle(i)}</span>
        )}
        {pref && (
          <span className="mt-0.5 block truncate text-sm text-muted-ink">Prefers: {pref}</span>
        )}
        <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <StatusBadge status={i.status} />
          <StageBadge i={i} />
        </span>
        {i.followUpDate && isOpenStatus(i.status) && (
          <span className="mt-1 block">
            <FollowUpTag i={i} />
          </span>
        )}
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted-ink" aria-hidden="true" />
    </>
  );
  return (
    <InquiryLink id={i.id} className={className}>
      {body}
    </InquiryLink>
  );
}

/** Demo uses prerendered /manager/inquiries/<id> pages; live uses the single /manager/inquiry?id= page. */
export function InquiryLink({
  id,
  className,
  children,
}: {
  id: string;
  className?: string;
  children: ReactNode;
}) {
  return DEMO_MODE ? (
    <Link to="/manager/inquiries/$id" params={{ id }} className={className}>
      {children}
    </Link>
  ) : (
    <Link to="/manager/inquiry" search={{ id }} className={className}>
      {children}
    </Link>
  );
}

export function Panel({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <h2 className="h-sub text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function DemoPill({ children = "Demo" }: { children?: ReactNode }) {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-dashed border-pink-deep/50 px-2 py-0.5 text-[0.7rem] font-semibold uppercase tracking-wider text-pink-deep">
      {children}
    </span>
  );
}

/** Loading / error / retry wrapper used by every screen that reads inquiries. */
export function LoadGate({
  list,
  children,
}: {
  list: { state: "loading" | "ready" | "error"; authExpired: boolean; retry: () => void };
  children: React.ReactNode;
}) {
  if (list.state === "ready") return <>{children}</>;
  if (list.state === "loading")
    return (
      <div role="status" aria-live="polite" className="space-y-3" data-testid="loading">
        <span className="sr-only">Loading your inquiries…</span>
        {[0, 1, 2].map((n) => (
          <div
            key={n}
            className="h-24 animate-pulse rounded-md bg-line-light/60 motion-reduce:animate-none"
          />
        ))}
      </div>
    );
  return (
    <div
      role="alert"
      className="space-y-3 rounded-md border-2 border-destructive bg-white p-6 text-center"
    >
      <p className="font-display text-2xl font-bold text-ink">
        {list.authExpired ? "Your sign-in has ended." : "We couldn't load your inquiries."}
      </p>
      <p className="text-slate">
        {list.authExpired
          ? "Reload the page to sign in again."
          : "Check your connection. Your inquiries are safe; they are stored on the server."}
      </p>
      <button
        type="button"
        onClick={() => (list.authExpired ? window.location.reload() : list.retry())}
        className="inline-flex min-h-12 items-center rounded-md bg-teal-deep px-5 font-semibold text-white"
      >
        {list.authExpired ? "Sign in again" : "Try again"}
      </button>
    </div>
  );
}
