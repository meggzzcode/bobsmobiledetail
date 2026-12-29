import { Link } from "@tanstack/react-router";
import { DEMO_MODE } from "@/config/demo";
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
import { effectiveStage, followUpBucket, stageLabel } from "@/shared/outbound";
import { todayInGeorgia } from "@/shared/inquiry";
import { reminderLive, remindersPaused } from "@/shared/inquiry-filters";
import { listPreview } from "@/features/manager/quote-display";

/** A page's main button: on a phone it sits above the bottom bar, within reach of a thumb. */
export const BOTTOM_ACTION =
  "max-lg:fixed max-lg:inset-x-4 max-lg:bottom-[calc(4.75rem+env(safe-area-inset-bottom))] max-lg:z-20 max-lg:min-h-12 max-lg:shadow-lg";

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

/** "Follow up Dec 5", "Follow up today" or "Overdue since Dec 1". Finished records show nothing (except a "next wash" date on a completed job), and neither does a due date paused by an agreed appointment. */
export function FollowUpTag({
  i,
}: {
  i: Pick<Inquiry, "followUpDate" | "status" | "kind" | "completion">;
}) {
  if (!i.followUpDate || !reminderLive(i.status, i.followUpDate, i.completion?.completedOn))
    return null;
  const b = followUpBucket(i.followUpDate, todayInGeorgia());
  if (b !== "upcoming" && remindersPaused(i)) return null;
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
  return t || "No name yet";
}
export function inquirySubtitle(i: Inquiry) {
  if (i.kind === "quote")
    return [i.makeModel || i.vehicle, i.service || i.concern, i.name ? i.org : ""]
      .filter(Boolean)
      .join(" · ");
  return [i.propertyType, i.location].filter(Boolean).join(" · ");
}

/** Concise list preview of a quote request: vehicle, service, location, the estimate sentence, "another vehicle". */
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
            <span data-testid="row-estimate" className="font-semibold text-ink">
              {p.estimate}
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
  // Left accent separates the two kinds at a glance (teal = customer quote, magenta = partnership).
  // "Website" is the default source, so only the exception ("Added by you") and partnerships get a tag.
  const className = `card-press relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border border-line-light bg-white py-3.5 pr-3 pl-5 transition-colors duration-(--motion-fast) hover:border-ink/40`;
  const stripe = i.kind === "quote" ? "bg-teal" : "bg-pink";
  const body = (
    <>
      <span aria-hidden="true" className={`absolute inset-y-4 left-2 w-1 rounded-full ${stripe}`} />
      <span className="min-w-0">
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0 truncate font-display text-[1.3rem] leading-tight font-bold text-ink">
            {inquiryTitle(i)}
          </span>
          <StatusBadge status={i.status} />
        </span>
        {i.kind === "quote" ? (
          <QuotePreview i={i} />
        ) : (
          <span className="block truncate text-sm text-slate">{inquirySubtitle(i)}</span>
        )}
        {pref && (
          <span className="block truncate text-sm text-muted-ink">
            {i.kind === "quote" ? "Prefers" : "Timeframe"}: {pref}
          </span>
        )}
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-ink">
          {i.kind === "partnership" && <KindTag kind={i.kind} />}
          {i.kind === "partnership" && <StageBadge i={i} />}
          {i.addedBy === "manual" && <OriginChip i={i} />}
          <span>Received {formatWhen(i.receivedAt)}</span>
          {reminderLive(i.status, i.followUpDate, i.completion?.completedOn) && (
            <FollowUpTag i={i} />
          )}
        </span>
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
          <div key={n} className="h-24 skeleton rounded-md" />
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
