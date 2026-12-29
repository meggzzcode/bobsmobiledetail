import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import {
  describeSchedulingError,
  formatLocalDateLong,
  formatLocalDateShort,
  shiftWeek,
  todayLocal,
  useCancelAppointment,
  useSchedule,
  weekDays,
} from "@/features/scheduling";
import { managerHead } from "@/components/manager/head";
import { AgendaList } from "@/components/manager/schedule/AgendaList";
import { BlockTimeForm } from "@/components/manager/schedule/BlockTimeForm";
import { Sheet } from "@/components/manager/schedule/Sheet";
import { buildAgenda } from "@/components/manager/schedule/agenda";
import { useAppointmentFlow } from "@/components/manager/schedule/flow";
import { btn } from "@/components/site/btn";
import { BOTTOM_ACTION } from "@/components/manager/ui";

export const Route = createFileRoute("/manager/schedule")({
  head: () => managerHead("Schedule"),
  component: SchedulePage,
});

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
type View = "day" | "week";

function SchedulePage() {
  // Georgia's "today" is only known in the browser: the prerendered page waits for it.
  const [today, setToday] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<View>("day");
  useEffect(() => {
    const t = todayLocal();
    setToday(t);
    setSelected(t);
  }, []);
  const flow = useAppointmentFlow();
  return (
    <div className="space-y-5 max-lg:pb-16">
      <div className="flex items-center justify-between gap-3">
        <h1 className="h-section text-ink">Schedule</h1>
        <button
          type="button"
          onClick={() =>
            flow.openAdd(selected && today && selected >= today ? { date: selected } : undefined)
          }
          className={btn({
            variant: "primary",
            size: "sm",
            className: `shrink-0 ${BOTTOM_ACTION}`,
          })}
        >
          <Plus className="size-4" aria-hidden="true" /> Add appointment
        </button>
      </div>
      {today && selected ? (
        <Body
          today={today}
          selected={selected}
          setSelected={setSelected}
          view={view}
          setView={setView}
          flow={flow}
        />
      ) : (
        <div className="h-40 skeleton rounded-md" />
      )}
      {flow.node}
    </div>
  );
}

function Body({
  today,
  selected,
  setSelected,
  view,
  setView,
  flow,
}: {
  today: string;
  selected: string;
  setSelected: (d: string) => void;
  view: View;
  setView: (v: View) => void;
  flow: ReturnType<typeof useAppointmentFlow>;
}) {
  const days = useMemo(() => weekDays(selected), [selected]);
  const first = days[0]!;
  const last = days[6]!;
  const q = useSchedule(first, last);
  const agenda = useMemo(() => buildAgenda(q.data), [q.data]);
  const onDay = (d: string) => agenda.filter((i) => i.localDate === d);
  const thisWeek = days.includes(today);
  // The week list starts at today: days that already passed are one tap away, not a screen of empty cards.
  const [showEarlier, setShowEarlier] = useState(false);
  const earlier = thisWeek ? days.filter((d) => d < today) : [];
  const listDays = thisWeek && !showEarlier ? days.filter((d) => d >= today) : days;
  const [blocking, setBlocking] = useState(false);
  const removeBlock = useCancelAppointment();
  const range = `${formatLocalDateShort(first)} – ${formatLocalDateShort(last)}`;

  const seg = (v: View, label: string) => (
    <button
      type="button"
      aria-pressed={view === v}
      onClick={() => setView(v)}
      className={`min-h-11 flex-1 rounded-full px-4 text-sm font-semibold ${view === v ? "bg-ink text-white" : "text-ink"}`}
    >
      {label}
    </button>
  );
  const dayList = (d: string) => {
    const items = onDay(d);
    return items.length ? (
      <AgendaList
        items={items}
        onView={flow.openView}
        onComplete={flow.openComplete}
        onRemoveBlock={(a) => removeBlock.mutate(a.id)}
      />
    ) : (
      <p className="rounded-lg border border-dashed border-line-light bg-white p-4 text-center text-slate">
        No appointments scheduled.
      </p>
    );
  };

  return (
    <>
      <div
        className="flex rounded-full border border-line-light bg-white p-1"
        role="group"
        aria-label="Show"
      >
        {seg("day", selected === today ? "Today" : "Day")}
        {seg("week", thisWeek ? "This week" : "Week")}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="Previous week"
            onClick={() => setSelected(shiftWeek(selected, -1))}
            className="grid size-11 place-items-center rounded-full border border-line-light bg-white"
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>
          <p className="text-center font-semibold text-ink" data-testid="week-range">
            {range}
          </p>
          <button
            type="button"
            aria-label="Next week"
            onClick={() => setSelected(shiftWeek(selected, 1))}
            className="grid size-11 place-items-center rounded-full border border-line-light bg-white"
          >
            <ChevronRight className="size-5" aria-hidden="true" />
          </button>
        </div>
        <ol className="grid grid-cols-7 gap-1" aria-label="Days of the week">
          {days.map((d) => {
            const n = onDay(d).length;
            const sel = d === selected;
            const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
            return (
              <li key={d}>
                <button
                  type="button"
                  aria-pressed={sel}
                  onClick={() => {
                    setSelected(d);
                    setView("day");
                  }}
                  aria-current={d === today ? "date" : undefined}
                  className={`flex min-h-16 w-full flex-col items-center justify-center rounded-lg border-2 text-sm ${sel ? "border-teal-deep bg-teal-deep text-white" : d === today ? "border-dashed border-teal-deep bg-white text-ink" : "border-line-light bg-white text-ink"}`}
                >
                  <span className="text-xs">{WEEKDAY[dow]}</span>{" "}
                  <span className="font-display text-xl leading-none font-bold">
                    {Number(d.slice(8))}
                  </span>
                  <span className="sr-only">
                    {" "}
                    {formatLocalDateLong(d).split(", ").slice(1).join(", ")}
                    {d === today ? ", today" : ""}
                    {n
                      ? `, ${n} ${n === 1 ? "appointment" : "appointments"}`
                      : ", nothing scheduled"}
                    {sel ? ", selected" : ""}
                  </span>
                  <span aria-hidden="true" className="mt-1 flex h-1.5 gap-0.5">
                    {Array.from({ length: Math.min(n, 3) }, (_, k) => (
                      <span
                        key={k}
                        className={`size-1.5 rounded-full ${sel ? "bg-white" : "bg-teal-deep"}`}
                      />
                    ))}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        {selected !== today && (
          <button
            type="button"
            onClick={() => {
              setSelected(today);
              setView("day");
            }}
            className={btn({ variant: "outlineLight", size: "sm", className: "w-full sm:w-auto" })}
          >
            Back to today
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={() => setBlocking(true)}
        className={btn({ variant: "outlineLight", size: "sm", className: "w-full sm:w-auto" })}
      >
        Block time off
      </button>
      {removeBlock.isError && (
        <p role="alert" className="font-semibold text-destructive">
          {describeSchedulingError(removeBlock.error)}
        </p>
      )}
      <Sheet open={blocking} onClose={() => setBlocking(false)} title="Block time off">
        <BlockTimeForm
          date={selected >= today ? selected : today}
          today={today}
          onSaved={(d) => {
            setBlocking(false);
            setSelected(d);
            setView("day");
          }}
        />
      </Sheet>

      {q.isError ? (
        <div
          role="alert"
          className="space-y-3 rounded-md border-2 border-destructive bg-white p-5 text-center"
        >
          <p className="font-semibold text-ink">We couldn't load your schedule.</p>
          <button
            type="button"
            onClick={() => void q.refetch()}
            className={btn({ variant: "primary", size: "sm" })}
          >
            Try again
          </button>
        </div>
      ) : !q.data ? (
        <div role="status" className="h-32 skeleton rounded-md">
          <span className="sr-only">Loading your schedule…</span>
        </div>
      ) : view === "day" ? (
        <section aria-labelledby="day-h" className="space-y-3">
          <h2 id="day-h" className="h-sub text-ink">
            {selected === today ? "Today, " : ""}
            {formatLocalDateLong(selected)}
          </h2>
          {dayList(selected)}
        </section>
      ) : (
        <div className="space-y-6 lg:grid lg:grid-cols-2 lg:gap-x-8 lg:space-y-0 lg:gap-y-6">
          {earlier.length > 0 && !showEarlier && (
            <div className="lg:col-span-2">
              <button
                type="button"
                data-testid="show-earlier-days"
                onClick={() => setShowEarlier(true)}
                className={btn({
                  variant: "outlineLight",
                  size: "sm",
                  className: "w-full sm:w-auto",
                })}
              >
                Show earlier days this week ({earlier.length})
              </button>
            </div>
          )}
          {listDays.map((d) => (
            <section key={d} aria-labelledby={`wk-${d}`} className="space-y-2">
              <h2 id={`wk-${d}`} className="font-display text-[1.3rem] font-bold text-ink">
                {formatLocalDateShort(d)}
                {d === today && (
                  <span className="ml-2 text-sm font-semibold text-teal-deep">Today</span>
                )}
              </h2>
              {dayList(d)}
            </section>
          ))}
        </div>
      )}
    </>
  );
}
