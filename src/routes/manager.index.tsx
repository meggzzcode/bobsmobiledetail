import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { CalendarPlus, ChevronRight, PhoneCall, TrendingUp, UserPlus, Users } from "lucide-react";
import { useInquirySearch, usePartnerOptions } from "@/features/manager/source";
import { managerHead } from "@/components/manager/head";
import { LoadGate } from "@/components/manager/ui";
import { FollowUpsDue } from "@/components/manager/FollowUpsDue";
import { CustomerSearch } from "@/components/manager/schedule/customers";
import { AgendaList } from "@/components/manager/schedule/AgendaList";
import { buildAgenda, greeting, visitCounts } from "@/components/manager/schedule/agenda";
import { visitLink } from "@/features/manager/links";
import { useOpportunitySummary } from "@/features/opportunities/hooks";
import { useAppointmentFlow } from "@/components/manager/schedule/flow";
import {
  formatLocalDateLong,
  formatLocalDateShort,
  formatTime,
  formatTimeRange,
  todayLocal,
  useToday,
  useVisits,
} from "@/features/scheduling";
import { managerBrand } from "@/config/brand";
import { btn } from "@/components/site/btn";
import { useHydrated } from "@/hooks/use-hydrated";
import { utcToLocal } from "@/shared/scheduling";

export const Route = createFileRoute("/manager/")({
  head: () => managerHead("Home"),
  component: ManagerHome,
});

const card =
  "flex min-h-14 items-center gap-3 rounded-md border border-line-light bg-white px-3.5 py-2.5 transition-colors duration-(--motion-fast) hover:border-ink/40";

function ManagerHome() {
  const hydrated = useHydrated();
  // Georgia's date and hour are only known in the browser; the prerendered page stays neutral.
  const now = useMemo(() => new Date(), [hydrated]); // eslint-disable-line react-hooks/exhaustive-deps
  const today = todayLocal(now);
  // Home's three counts come from the SAME search call (and cache entry) as the unfiltered Inquiries list,
  // so each number equals what its link then lists (src/test/manager-home-counts.test.tsx).
  const list = useInquirySearch({ q: "", filter: "all", kind: "all" });
  const todayQ = useToday(now);
  const visitsQ = useVisits();
  const partners = usePartnerOptions();
  const flow = useAppointmentFlow();
  const opps = useOpportunitySummary();
  // Today's date decides this number, so it appears only in the browser, and never as a zero.
  const oppCount = hydrated && opps.state === "ready" ? opps.total : 0;
  const oppText = `${oppCount} customer ${oppCount === 1 ? "opportunity" : "opportunities"}`;

  const newCount = list.counts.new;
  const needsResponse = list.counts["follow-up"];
  const dueCount = list.counts.due;
  const agenda = buildAgenda(todayQ.data, today);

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
  const hasCommunityAttention = decide.length > 0 || contact.length > 0;
  const waiting = decide.reduce((n, v) => n + visitCounts(v).requested, 0);

  return (
    <div className="space-y-7 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-x-10 lg:gap-y-7 lg:space-y-0">
      <header data-testid="home-greeting" className="lg:col-span-2">
        <h1 className="h-section text-ink">
          {hydrated ? greeting(now) : "Hello"}, {managerBrand.ownerName}.
        </h1>
        <p className="mt-1 text-slate">{hydrated ? formatLocalDateLong(today) : " "}</p>
      </header>

      <div className="min-w-0 space-y-7">
        <LoadGate list={list}>
          <section aria-label="Needs a look" data-testid="home-counts" className="space-y-1.5">
            <ul className="grid grid-cols-3 gap-2">
              {(
                [
                  ["new", newCount, "new-count", "New"],
                  ["follow-up", needsResponse, "needs-response-count", "Contacted or quoted"],
                  ["due", dueCount, "followup-count", "Follow-ups due"],
                ] as const
              ).map(([filter, n, testId, label]) => (
                <li key={filter}>
                  <Link
                    to="/manager/inquiries"
                    search={{ filter }}
                    aria-label={`${label}: ${n}. Show the list`}
                    className="flex min-h-16 flex-col justify-between rounded-md border border-line-light bg-white px-3 py-2 transition-colors duration-(--motion-fast) hover:border-ink/40"
                  >
                    <span
                      className="block font-display text-2xl leading-none font-bold text-ink"
                      data-testid={testId}
                    >
                      {n}
                    </span>
                    <span className="block text-xs leading-tight font-semibold text-slate">
                      {label}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-ink" data-testid="counts-note">
              Counts can overlap: a follow-up due may also be new, contacted or quoted.
            </p>
          </section>
        </LoadGate>

        {hasCommunityAttention && (
          <section aria-labelledby="attn-h" data-testid="home-attention" className="space-y-2">
            <h2 id="attn-h" className="sr-only">
              Community visits that need you
            </h2>
            <ul className="space-y-2">
              {decide.map((v) => {
                const n = visitCounts(v).requested;
                const by = utcToLocal(v.deadlineAt).date;
                return (
                  <li key={`d-${v.id}`}>
                    <Link {...visitLink(v.id)} className={card}>
                      <Users className="size-5 shrink-0 text-pink-deep" aria-hidden="true" />
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block font-semibold text-ink">
                          {partnerName(v.partnerId)}: {n} {n === 1 ? "request" : "requests"} waiting
                        </span>
                        <span className="block text-sm text-slate">
                          Visit {formatLocalDateShort(v.localDate)},{" "}
                          {formatTimeRange(v.startAt, v.endAt)}. Decide by{" "}
                          {formatLocalDateShort(by)}, {formatTime(v.deadlineAt)}.
                        </span>
                      </span>
                      <ChevronRight className="size-5 shrink-0 text-muted-ink" aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
              {contact.map(({ v, n }) => (
                <li key={`c-${v.id}`}>
                  <Link {...visitLink(v.id)} className={card}>
                    <PhoneCall className="size-5 shrink-0 text-destructive" aria-hidden="true" />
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
          </section>
        )}
        <section aria-labelledby="today-h" data-testid="home-today" className="space-y-3">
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
            <div
              role="status"
              className="h-28 animate-pulse rounded-md bg-line-light/60 motion-reduce:animate-none"
            >
              <span className="sr-only">Loading today's work…</span>
            </div>
          ) : agenda.length === 0 ? (
            <div
              data-testid="today-empty"
              className="space-y-3 rounded-lg border border-dashed border-line-light bg-white p-6 text-center"
            >
              <p className="text-lg text-slate">No appointments scheduled today.</p>
              <button
                type="button"
                onClick={() => flow.openAdd({ date: today })}
                className={btn({ variant: "primary" })}
              >
                <CalendarPlus className="size-5" aria-hidden="true" /> Add appointment
              </button>
            </div>
          ) : (
            <AgendaList items={agenda} onView={flow.openView} onComplete={flow.openComplete} />
          )}
        </section>

        <FollowUpsDue dueOnly />
      </div>

      <div className="min-w-0 space-y-7">
        <section
          aria-label="Quick actions"
          data-testid="home-quick"
          className="grid grid-cols-2 gap-3"
        >
          <Link
            to="/manager/inquiries/new"
            className="flex min-h-20 flex-col items-center justify-center gap-1 rounded-md border-2 border-ink bg-white px-2 text-center font-semibold text-ink hover:bg-stone"
          >
            <UserPlus className="size-6 text-teal-deep" aria-hidden="true" />
            Add customer
          </Link>
          <button
            type="button"
            onClick={() => flow.openAdd({ date: today })}
            className="on-dark flex min-h-20 flex-col items-center justify-center gap-1 rounded-md bg-ink px-2 text-center font-semibold text-white hover:bg-surface"
          >
            <CalendarPlus className="size-6 text-teal" aria-hidden="true" />
            Add appointment
          </button>
        </section>

        <section data-testid="home-search" aria-label="Customer search">
          <CustomerSearch />
        </section>

        <section data-testid="home-growth" aria-label="Grow My Business">
          {decide.length > 0 ? (
            <Link
              to="/manager/growth"
              className="on-dark grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg bg-ink p-4 text-white hover:bg-ink-2"
            >
              <span className="grid size-11 place-items-center rounded-full bg-teal/15">
                <TrendingUp className="size-5 text-teal" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block font-display text-[1.3rem] leading-tight font-bold">
                  Grow My Business
                </span>
                <span className="block text-sm text-mist">
                  {waiting} {waiting === 1 ? "request needs" : "requests need"} your decision
                  {oppCount > 0 && ` · ${oppText}`}
                </span>
              </span>
              <ChevronRight className="size-5 text-teal" aria-hidden="true" />
            </Link>
          ) : (
            <Link
              to="/manager/growth"
              className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-teal-deep underline underline-offset-4"
            >
              <TrendingUp className="size-4" aria-hidden="true" /> Grow My Business
              {oppCount > 0 && ` · ${oppText}`}
            </Link>
          )}
        </section>
      </div>

      {flow.node}
    </div>
  );
}
