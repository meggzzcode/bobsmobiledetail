import { useState } from "react";
import { describeSchedulingError, useBlockTime } from "@/features/scheduling";
import { btn } from "@/components/site/btn";
import { field, labelCls } from "./Sheet";

/** One block can be at most 12 hours, so a day off covers the working day. */
const ALL_DAY = { startTime: "07:00", endTime: "19:00" };

/** Mark a day (or part of it) as not available. It shows on the schedule and nothing can be booked over it. */
export function BlockTimeForm({
  date,
  today,
  onSaved,
}: {
  date: string;
  today: string;
  onSaved: (date: string) => void;
}) {
  const block = useBlockTime();
  const [day, setDay] = useState(date);
  const [allDay, setAllDay] = useState(true);
  const [start, setStart] = useState("12:00");
  const [end, setEnd] = useState("13:00");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (block.isPending) return;
    const times = allDay ? ALL_DAY : { startTime: start, endTime: end };
    if (!day || day < today) return setError("Choose today or a later day.");
    if (!times.startTime || !times.endTime || times.endTime <= times.startTime)
      return setError("The end time must be after the start time.");
    setError("");
    try {
      await block.mutateAsync({
        localDate: day,
        ...times,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      onSaved(day);
    } catch (err) {
      setError(describeSchedulingError(err));
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="space-y-1">
        <label htmlFor="bt-date" className={labelCls}>
          Day
        </label>
        <input
          id="bt-date"
          type="date"
          className={field}
          min={today}
          value={day}
          onChange={(e) => setDay(e.target.value)}
        />
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-ink">
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-[var(--color-teal-deep)]"
          checked={allDay}
          onChange={(e) => setAllDay(e.target.checked)}
        />
        All day (7 AM to 7 PM)
      </label>
      {!allDay && (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="bt-start" className={labelCls}>
              From
            </label>
            <input
              id="bt-start"
              type="time"
              className={field}
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="bt-end" className={labelCls}>
              To
            </label>
            <input
              id="bt-end"
              type="time"
              className={field}
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </div>
        </div>
      )}
      <div className="space-y-1">
        <label htmlFor="bt-notes" className={labelCls}>
          Note to yourself <span className="font-normal text-muted-ink">(optional)</span>
        </label>
        <input
          id="bt-notes"
          className={field}
          autoComplete="off"
          maxLength={200}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="font-semibold text-destructive">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={block.isPending}
        className={btn({ variant: "primary", size: "lg", className: "w-full" })}
      >
        {block.isPending ? "Saving…" : "Block this time"}
      </button>
    </form>
  );
}
