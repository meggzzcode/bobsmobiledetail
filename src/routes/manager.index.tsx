import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { DEMO_MODE } from "@/config/demo";
import {
  CalendarPlus,
  ChevronRight,
  PhoneCall,
  Plus,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";
import { useHealth, useInquirySearch, usePartnerOptions } from "@/features/manager/source";
import { managerHead } from "@/components/manager/head";
import { LoadGate } from "@/components/manager/ui";
import { FindCustomer } from "@/components/manager/FindCustomer";
import { HomeToday } from "@/components/manager/HomeToday";
import { DueForText } from "@/components/manager/DueForText";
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
import { SHOW_GROWTH, SHOW_VISITS } from "@/config/manager";
import { btn } from "@/components/site/btn";
import { useHydrated } from "@/hooks/use-hydrated";
import { utcToLocal } from "@/shared/scheduling";
import type { InquiryFilter } from "@/features/manager/types";

export const Route = createFileRoute("/manager/")({
  head: () => managerHead("Home"),
  component: ManagerHome,
});

const row =
  "card-press flex min-h-14 items-center gap-3 rounded-md border border-line-light bg-white py-2 pr-3 pl-3 transition-colors duration-(--motion-fast) hover:border-ink/40";

/** The tinted square behind a row's icon. */
const tile = "grid size-10 shrink-0 place-items-center rounded-2xl";

/** One big count. Tapping it opens exactly the list it counts; a zero is muted. */
function CountTile({
  id,
  countId,
  label,
  n,
  filter,
  alert,
}: {
  id: string;
  countId: string;
  label: string;
  n: number | null;
  /** The inquiry list it opens; none = the schedule. */
  filter?: InquiryFilter;
  alert?: boolean;
}) {
  const quiet = !n;
  const cls = `card-press flex min-h-24 flex-col justify-between gap-1 rounded-lg border border-line-light p-3 ${quiet ? "bg-transparent" : "bg-white shadow-soft"}`;
  const body = (
    <>
      <span
        data-testid={countId}
        className={`font-display text-[2.6rem] leading-none font-bold tabular-nums ${quiet ? "text-muted-ink" : alert ? "text-destructive" : "text-ink"}`}
      >
        {n ?? "–"}
      </span>
      <span
        className={`text-sm leading-tight font-semibold ${quiet ? "text-muted-ink" : "text-ink"}`}
      >
        {label}
      </span>
    </>
  );
  return filter ? (
    <Link to="/manager/inquiries" search={{ filter }} data-testid={id} className={cls}>
      {body}
    </Link>
  ) : (
    <Link to="/manager/schedule" data-testid={id} className={cls}>
      {body}
    </Link>
  );
}

/*
 * Manager Home, for the owner between jobs: four counts, the next job, one Add button, find a customer.
 *  - Counts come from the SAME search (and cache entry) as the list each tile opens. "Today" counts today's
 *    jobs (not blocked time) and opens the schedule.
 *  - Community decisions and jobs still to complete show only when they need action.
 */
function ManagerHome() {
  const hydrated = useHydrated();
  // Georgia's date and hour are only known in the browser; the prerendered page stays neutral.
  const now = useMemo(() => new Date(), [hydrated]); // eslint-disable-line react-hooks/exhaustive-deps
  const today = todayLocal(now);
  const newList = useInquirySearch({ q: "", filter: "new", kind: "all" });
  const dueList = useInquirySearch({ q: "", filter: "due", kind: "all" });
  const waitList = useInquirySearch({ q: "", filter: "follow-up", kind: "all" });
  const [adding, setAdding] = useState(false);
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

  const listGate =
    newList.state !== "ready" ? newList : dueList.state !== "ready" ? dueList : waitList;
  const todayN = todayQ.data ? agenda.filter((it) => it.kind !== "block").length : null;
  // Live only: a failed health check (database, schema, bot check) is told plainly on Home. Never in the demo.
  const health = useHealth();
  const problem = !DEMO_MODE && health.state === "ready" && !!health.report && !health.report.ok;
  const firstOverdue = dueList.inquiries[0]?.followUpDate;

  return (
    <div className="flex flex-col gap-4 max-lg:pb-16 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-x-10 lg:gap-y-6">
      {/* One line. Hidden (not replaced) until the browser knows the hour, so a neutral "Hello" never flashes. */}
      <header
        data-testid="home-greeting"
        className="flex flex-wrap items-baseline justify-between gap-x-3 lg:col-span-2"
      >
        <h1 className={`font-display text-2xl font-bold text-ink ${hydrated ? "" : "invisible"}`}>
          {hydrated ? greeting(now) : "Good day"}, {managerBrand.ownerName}.
        </h1>
        <p className={`text-sm text-muted-ink ${hydrated ? "" : "invisible"}`}>
          {hydrated ? formatLocalDateShort(today) : "Today"}
        </p>
      </header>

      {!DEMO_MODE && <HomeAppPrompt />}

      {problem && (
        <p
          role="status"
          data-testid="home-health-warning"
          className="rounded-lg border border-line-light border-l-4 border-l-destructive bg-white p-3 text-ink"
        >
          <span className="font-semibold">Requests may not be reaching you.</span>{" "}
          <Link
            to="/manager/more"
            className="font-semibold text-teal-deep underline underline-offset-4"
          >
            Check System health
          </Link>
        </p>
      )}
      <div className="min-w-0 space-y-4 max-lg:contents">
        {/* the four counts, then anything else that needs a decision */}
        <section
          aria-label="At a glance"
          data-testid="home-attention"
          className="space-y-2 max-lg:order-1"
        >
          <LoadGate list={listGate}>
            <div className="grid grid-cols-2 gap-2">
              <CountTile
                id="attn-new"
                countId="new-count"
                label="New requests"
                n={newList.total}
                filter="new"
              />
              <CountTile id="attn-today" countId="today-count" label="Today" n={todayN} />
              <CountTile
                id="attn-waiting"
                countId="waiting-count"
                label="Waiting on customer"
                n={waitList.total}
                filter="follow-up"
              />
              <CountTile
                id="attn-due"
                countId="followup-count"
                label="Follow up"
                n={dueList.total}
                filter="due"
                alert={!!firstOverdue && firstOverdue < today}
              />
            </div>
          </LoadGate>
          {SHOW_VISITS && visitsQ.isError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border-2 border-destructive bg-white p-3"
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
          )}
          {SHOW_VISITS && decide.length + contact.length > 0 && (
            <ul className="space-y-2">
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
                          {partnerName(v.partnerId)}: {n} {n === 1 ? "request" : "requests"} waiting
                        </span>
                        <span className="block break-words text-sm text-slate">
                          By {formatLocalDateShort(by)}, {formatTime(v.deadlineAt)}
                        </span>
                      </span>
                      <ChevronRight className="size-5 shrink-0 text-muted-ink" aria-hidden="true" />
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
                        off
                      </span>
                      <span className="block text-sm text-slate">
                        Tell {n} {n === 1 ? "person" : "people"}
                      </span>
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-muted-ink" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <DueForText />

        {/* the next job, plus anything still to complete */}
        <section
          aria-label="Next job"
          data-testid="home-today"
          className="space-y-2 max-lg:order-2"
        >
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

        {/* one Add button; on a phone it stays just above the bottom bar, like the other screens */}
        <section
          aria-label="Quick actions"
          data-testid="home-quick"
          className="flex flex-col-reverse gap-2 max-lg:fixed max-lg:inset-x-4 max-lg:bottom-[calc(4.75rem+env(safe-area-inset-bottom))] max-lg:z-20 lg:flex-col"
        >
          <button
            type="button"
            aria-expanded={adding}
            onClick={() => setAdding((v) => !v)}
            className={btn({
              variant: "primary",
              size: "md",
              className: "min-h-12 w-full max-lg:shadow-lg",
            })}
          >
            <Plus className="size-5" aria-hidden="true" /> Add
          </button>
          {adding && (
            <div className="grid grid-cols-2 gap-2 max-lg:rounded-3xl max-lg:bg-paper max-lg:p-2 max-lg:shadow-lg">
              <button
                type="button"
                onClick={() => {
                  setAdding(false);
                  flow.openAdd({ date: today });
                }}
                className={btn({ variant: "outlineLight", size: "md", className: "min-h-12 px-2" })}
              >
                <CalendarPlus className="size-5" aria-hidden="true" /> Appointment
              </button>
              <Link
                to="/manager/inquiries/new"
                className={btn({ variant: "outlineLight", size: "md", className: "min-h-12 px-2" })}
              >
                <UserPlus className="size-5" aria-hidden="true" /> Customer
              </Link>
            </div>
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
