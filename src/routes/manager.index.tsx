import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { DEMO_MODE } from "@/config/demo";
import {
  CalendarClock,
  CalendarPlus,
  Check,
  ChevronRight,
  CircleDot,
  PhoneCall,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";
import { useHealth, useInquirySearch, usePartnerOptions } from "@/features/manager/source";
import { managerHead } from "@/components/manager/head";
import { LoadGate, formatDay, inquiryTitle } from "@/components/manager/ui";
import { FindCustomer } from "@/components/manager/FindCustomer";
import { HomeToday } from "@/components/manager/HomeToday";
import { HomeAppPrompt } from "@/components/manager/InstallApp";
import { buildAgenda, greeting, visitCounts } from "@/components/manager/schedule/agenda";
import { visitLink } from "@/features/manager/links";
import { useOpportunitySummary } from "@/features/opportunities/hooks";
import { useAppointmentFlow } from "@/components/manager/schedule/flow";
import {
  addDaysLocal,
  formatLocalDateLong,
  formatLocalDateShort,
  formatTime,
  todayLocal,
  useScheduleSpan,
  useToday,
  useVisits,
} from "@/features/scheduling";
import { splitToday } from "@/features/manager/home";
import { managerBrand } from "@/config/brand";
import { SHOW_GROWTH } from "@/config/manager";
import { btn } from "@/components/site/btn";
import { useHydrated } from "@/hooks/use-hydrated";
import { utcToLocal } from "@/shared/scheduling";
import type { Inquiry } from "@/features/manager/types";

export const Route = createFileRoute("/manager/")({
  head: () => managerHead("Home"),
  component: ManagerHome,
});

const row =
  "card-press flex min-h-16 items-center gap-3 rounded-md border border-line-light bg-white py-2.5 pr-3 pl-3 transition-colors duration-(--motion-fast) hover:border-ink/40";

/** The tinted tile behind each row's icon: what kind of thing needs the owner, at a glance. */
const tile = "grid size-11 shrink-0 place-items-center rounded-2xl";

/** "Jordan (sample), Taylor (sample) and 2 more": who is behind a count, so the number is not abstract. */
function whoLine(list: Inquiry[], total: number): string {
  const names = list.slice(0, 2).map(inquiryTitle);
  const more = total - names.length;
  return `${names.join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
}

/*
 * Manager Home, for the owner between jobs.
 *  - User/task: begin the day and keep it moving. Principal action: do the next job; see what needs me.
 *  - Essential: what needs me now (new inquiries, follow-ups actually due, community decisions) and the next
 *    appointment. Secondary: later appointments (one line each), quick actions, the Grow entry.
 *  - Counts come from the SAME search (and cache entry) as the list each row opens, filtered by the same
 *    definition: "New" = status New; "Follow-ups due" = follow-up date today or earlier on an open inquiry.
 *    A row that would say zero is not shown, and nothing says "Contacted or quoted" here: that is not urgent.
 */
function ManagerHome() {
  const hydrated = useHydrated();
  // Georgia's date and hour are only known in the browser; the prerendered page stays neutral.
  const now = useMemo(() => new Date(), [hydrated]); // eslint-disable-line react-hooks/exhaustive-deps
  const today = todayLocal(now);
  const newList = useInquirySearch({ q: "", filter: "new", kind: "all" });
  const dueList = useInquirySearch({ q: "", filter: "due", kind: "all" });
  const todayQ = useToday(now);
  const visitsQ = useVisits();
  const partners = usePartnerOptions();
  const flow = useAppointmentFlow();
  const opps = useOpportunitySummary();
  // Today's date decides this number, so it appears only in the browser, and never as a zero.
  const oppCount = hydrated && opps.state === "ready" ? opps.total : 0;
  const oppText = `${oppCount} customer ${oppCount === 1 ? "opportunity" : "opportunities"}`;

  const agenda = buildAgenda(todayQ.data, today);
  const nothingLeftToday = !!todayQ.data && !splitToday(agenda, now.getTime()).next;
  // Only when nothing is left today: the first appointment on a later day, with its date.
  const ahead = useScheduleSpan(addDaysLocal(today, 1), addDaysLocal(today, 14), nothingLeftToday);
  const nextAfterToday =
    (ahead.data?.appointments ?? [])
      .filter((a) => a.kind === "private" && a.status === "confirmed")
      .sort((a, b) => (a.startAt < b.startAt ? -1 : 1))[0] ?? null;

  const visits = visitsQ.data ?? [];
  const partnerName = (id: string) => partners.find((p) => p.id === id)?.label || "A community";
  const decide = visits.filter(
    (v) =>
      v.status === "proposed" && v.deadlineAt > now.toISOString() && visitCounts(v).requested > 0,
  );
  const contact = visits
    .filter((v) => (v.status === "canceled" || v.status === "closed") && v.localDate >= today)
    .map((v) => ({
      v,
      n: v.appointments.filter((a) => a.status === "not_proceeding" || a.status === "canceled")
        .length,
    }))
    .filter((x) => x.n > 0);

  const newN = newList.total;
  const dueN = dueList.total;
  const inquiriesReady = newList.state === "ready" && dueList.state === "ready";
  // Live only: a failed health check (database, schema, bot check) is told plainly on Home. Never in the demo.
  const health = useHealth();
  const problem = !DEMO_MODE && health.state === "ready" && !!health.report && !health.report.ok;
  const attentionCount = (newN > 0 ? 1 : 0) + (dueN > 0 ? 1 : 0) + decide.length + contact.length;
  const visitsReady = visitsQ.isSuccess || visitsQ.isError;
  const firstOverdue = dueList.inquiries[0]?.followUpDate;

  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-x-10 lg:gap-y-6">
      {/* B. greeting and the date in Georgia. Hidden (not replaced) until the browser knows the hour, so a
          neutral "Hello" never flashes before the real greeting. */}
      <header
        data-testid="home-greeting"
        className="on-dark ink-glow next-settle rounded-3xl px-5 py-4 shadow-soft lg:col-span-2"
      >
        <h1 className={`page-title page-title-dark ${hydrated ? "" : "invisible"}`}>
          {hydrated ? greeting(now) : "Good day"}, {managerBrand.ownerName}.
        </h1>
        <p className={`mt-2 text-mist ${hydrated ? "" : "invisible"}`}>
          {hydrated ? formatLocalDateLong(today) : "Today"}
        </p>
      </header>

      {!DEMO_MODE && <HomeAppPrompt />}

      {problem && (
        <p
          role="status"
          data-testid="home-health-warning"
          className="rounded-lg border border-line-light border-l-4 border-l-destructive bg-white p-3 text-ink"
        >
          <span className="font-semibold">Something may be wrong with how requests reach you.</span>{" "}
          <Link
            to="/manager/more"
            className="font-semibold text-teal-deep underline underline-offset-4"
          >
            Check System health
          </Link>
        </p>
      )}
      <div className="min-w-0 space-y-4 max-lg:contents">
        {/* C. only what needs the owner, each row opening the list or record it counts */}
        <section
          aria-labelledby="attn-h"
          data-testid="home-attention"
          className="space-y-2 max-lg:order-1"
        >
          <h2 id="attn-h" className="h-sub text-ink">
            Needs your attention
            {attentionCount > 0 && (
              <span
                role="img"
                aria-label={`${attentionCount} ${attentionCount === 1 ? "item" : "items"}`}
                key={attentionCount}
                className="pop-in ml-2 inline-flex min-w-6 items-center justify-center rounded-full bg-teal-deep px-2 text-sm font-semibold text-white"
              >
                {attentionCount}
              </span>
            )}
          </h2>
          <LoadGate list={newList.state !== "ready" ? newList : dueList}>
            {attentionCount === 0 ? (
              visitsQ.isError ? (
                <div
                  role="alert"
                  className="space-y-2 rounded-md border-2 border-destructive bg-white p-4"
                >
                  <p className="font-semibold text-ink">We couldn't check community visits.</p>
                  <button
                    type="button"
                    onClick={() => void visitsQ.refetch()}
                    className={btn({ variant: "primary", size: "sm" })}
                  >
                    Try again
                  </button>
                </div>
              ) : visitsReady && inquiriesReady ? (
                <p
                  data-testid="attention-clear"
                  className="flex items-center gap-2 text-slate"
                  role="status"
                >
                  <Check className="size-5 text-teal-deep" aria-hidden="true" />
                  Nothing needs your attention right now.
                </p>
              ) : null
            ) : (
              <ul className="stagger space-y-2.5">
                {newN > 0 && (
                  <li>
                    <Link
                      to="/manager/inquiries"
                      search={{ filter: "new" }}
                      data-testid="attn-new"
                      className={row}
                    >
                      <span className={`${tile} bg-teal-deep/10 text-teal-deep`}>
                        <CircleDot className="size-5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block font-semibold text-ink">
                          <span data-testid="new-count">{newN}</span> new{" "}
                          {newN === 1 ? "inquiry" : "inquiries"}
                        </span>
                        <span className="block break-words text-sm text-slate">
                          {whoLine(newList.inquiries, newN)}
                        </span>
                      </span>
                      <ChevronRight className="size-5 shrink-0 text-muted-ink" aria-hidden="true" />
                    </Link>
                  </li>
                )}
                {dueN > 0 && (
                  <li>
                    <Link
                      to="/manager/inquiries"
                      search={{ filter: "due" }}
                      data-testid="attn-due"
                      className={row}
                    >
                      <span
                        className={`${tile} ${firstOverdue && firstOverdue < today ? "bg-destructive/10 text-destructive" : "bg-teal-deep/10 text-teal-deep"}`}
                      >
                        <CalendarClock className="size-5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block font-semibold text-ink">
                          <span data-testid="followup-count">{dueN}</span>{" "}
                          {dueN === 1 ? "follow-up" : "follow-ups"} due
                        </span>
                        <span className="block break-words text-sm text-slate">
                          {whoLine(dueList.inquiries, dueN)}
                          {firstOverdue && firstOverdue < today
                            ? `, since ${formatDay(firstOverdue).replace(/, \d{4}$/, "")}`
                            : ""}
                        </span>
                      </span>
                      <ChevronRight className="size-5 shrink-0 text-muted-ink" aria-hidden="true" />
                    </Link>
                  </li>
                )}
                {decide.map((v) => {
                  const n = visitCounts(v).requested;
                  const by = utcToLocal(v.deadlineAt).date;
                  return (
                    <li key={`d-${v.id}`}>
                      <Link {...visitLink(v.id)} className={row}>
                        <span className={`${tile} bg-pink-deep/10 text-pink-deep`}>
                          <Users className="size-5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1 leading-tight">
                          <span className="block break-words font-semibold text-ink">
                            {partnerName(v.partnerId)}: {n} {n === 1 ? "request" : "requests"}{" "}
                            waiting
                          </span>
                          <span className="block break-words text-sm text-slate">
                            Decide by {formatLocalDateShort(by)}, {formatTime(v.deadlineAt)}
                          </span>
                        </span>
                        <ChevronRight
                          className="size-5 shrink-0 text-muted-ink"
                          aria-hidden="true"
                        />
                      </Link>
                    </li>
                  );
                })}
                {contact.map(({ v, n }) => (
                  <li key={`c-${v.id}`}>
                    <Link {...visitLink(v.id)} className={row}>
                      <span className={`${tile} bg-destructive/10 text-destructive`}>
                        <PhoneCall className="size-5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block font-semibold text-ink">
                          {partnerName(v.partnerId)} visit on {formatLocalDateShort(v.localDate)} is
                          not happening
                        </span>
                        <span className="block text-sm text-slate">
                          Let {n} {n === 1 ? "person" : "people"} know by phone or text.
                        </span>
                      </span>
                      <ChevronRight className="size-5 shrink-0 text-muted-ink" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </LoadGate>
        </section>

        {/* C2. quick actions directly under the attention list, so a phone call can start a booking
            without scrolling past today's work */}
        <section aria-label="Quick actions" data-testid="home-quick" className="max-lg:order-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => flow.openAdd({ date: today })}
              className={btn({ variant: "primary", size: "md", className: "min-h-12" })}
            >
              <CalendarPlus className="size-5" aria-hidden="true" /> Add appointment
            </button>
            <Link
              to="/manager/inquiries/new"
              className={btn({ variant: "outlineLight", size: "md", className: "min-h-12" })}
            >
              <UserPlus className="size-5" aria-hidden="true" /> Add customer
            </Link>
          </div>
        </section>

        {/* D. today's work: the next job in full, the rest one line each */}
        <section
          aria-labelledby="today-h"
          data-testid="home-today"
          className="space-y-3 max-lg:order-3"
        >
          <div className="flex items-end justify-between gap-3">
            <h2 id="today-h" className="h-sub text-ink">
              Today's work
            </h2>
            <Link
              to="/manager/schedule"
              className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-teal-deep underline underline-offset-4"
            >
              Open schedule
            </Link>
          </div>
          {todayQ.isError ? (
            <div
              role="alert"
              className="space-y-3 rounded-md border-2 border-destructive bg-white p-5 text-center"
            >
              <p className="font-semibold text-ink">We couldn't load today's work.</p>
              <button
                type="button"
                onClick={() => void todayQ.refetch()}
                className={btn({ variant: "primary", size: "sm" })}
              >
                Try again
              </button>
            </div>
          ) : !todayQ.data ? (
            <div role="status" className="h-28 skeleton rounded-md">
              <span className="sr-only">Loading today's work…</span>
            </div>
          ) : (
            <HomeToday
              agenda={agenda}
              nowMs={now.getTime()}
              onView={flow.openView}
              onComplete={flow.openComplete}
              nextAfterToday={nextAfterToday}
            />
          )}
        </section>
      </div>

      <div className="min-w-0 space-y-4 max-lg:contents">
        {/* E. find a customer */}
        <section aria-label="Search" className="space-y-3 max-lg:order-4">
          <div data-testid="home-search">
            <FindCustomer />
          </div>
        </section>

        {/* F. one compact Grow entry (follow-ups and community decisions are above, not repeated here) */}
        {SHOW_GROWTH && (
          <section
            data-testid="home-growth"
            aria-label="Grow My Business"
            className="max-lg:order-5"
          >
            <Link
              to="/manager/growth"
              className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-teal-deep underline underline-offset-4"
            >
              <TrendingUp className="size-4" aria-hidden="true" /> Grow My Business
              {oppCount > 0 && ` · ${oppText}`}
            </Link>
          </section>
        )}
      </div>

      {flow.node}
    </div>
  );
}
