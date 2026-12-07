import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { btn } from "@/components/site/btn";
import {
  describeSchedulingError,
  formatLocalDateLong,
  formatMoney,
  formatTime,
  formatTimeRange,
  todayLocal,
  useCommunityService,
  useCommunitySettings,
  useCreateVisit,
  usePreviewVisit,
  useSaveCommunityService,
  useUpdateVisit,
  useVisits,
} from "@/features/scheduling";
import { deadlineText } from "@/features/toolkit/promo/wording";
import {
  draftFromService,
  draftFromVisit,
  suggestDeadlineDate,
  validateDraft,
  type VisitDraft,
} from "@/features/toolkit/visit-plan";
import { localToUtc } from "@/shared/scheduling";
import type { Visit, VisitWithAppointments } from "@/shared/scheduling-types";
import { Field, Loading, Notice, area, card, field } from "./kit";

type Mode = { kind: "new" } | { kind: "edit"; visit: VisitWithAppointments };

const num = (props: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  invalid: boolean;
}) => (
  <input
    id={props.id}
    inputMode="numeric"
    className={field}
    value={props.value}
    aria-invalid={props.invalid}
    aria-describedby={props.invalid ? `${props.id}-err` : undefined}
    onChange={(e) => props.onChange(e.target.value.replace(/[^\d]/g, ""))}
  />
);

/** Short form to arrange (or, while it has no requests, change) a proposed community visit. */
export function VisitForm({
  partnerId,
  partnerName,
  mode,
}: {
  partnerId: string;
  partnerName: string;
  mode: Mode;
}) {
  const navigate = useNavigate();
  const settings = useCommunitySettings(partnerId);
  const service = useCommunityService();
  const visits = useVisits(partnerId);
  const create = useCreateVisit();
  const update = useUpdateVisit();
  const saveService = useSaveCommunityService();
  const preview = usePreviewVisit();
  const [draft, setDraft] = useState<VisitDraft | null>(null);
  const [touched, setTouched] = useState(false);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const [updateSaved, setUpdateSaved] = useState(false);
  const seeded = useRef(false);

  const ready = settings.isSuccess && service.isSuccess && visits.isSuccess;
  const last = useMemo(
    () =>
      [...(visits.data ?? [])]
        .filter((v) => v.status !== "draft")
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0],
    [visits.data],
  );
  // Seed once: from the visit being edited, else the previous visit (arrange another), else the saved service.
  useEffect(() => {
    if (seeded.current || !ready) return;
    seeded.current = true;
    const arrival = settings.data?.publicArrival ?? "";
    if (mode.kind === "edit") {
      const v = mode.visit;
      const clock = (iso: string) =>
        new Intl.DateTimeFormat("en-GB", {
          timeZone: "America/New_York",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        }).format(new Date(iso));
      setDraft({
        ...draftFromVisit(v),
        localDate: v.localDate,
        deadlineDate: new Intl.DateTimeFormat("en-CA", {
          timeZone: "America/New_York",
        }).format(new Date(v.deadlineAt)),
        deadlineTime: clock(v.deadlineAt),
      });
    } else if (last) setDraft(draftFromVisit(last));
    else setDraft(draftFromService(service.data ?? null, arrival));
  }, [ready, settings.data, service.data, last, mode]);

  const set = <K extends keyof VisitDraft>(k: K, v: VisitDraft[K]) =>
    setDraft((d) => (d ? { ...d, [k]: v } : d));
  const result = useMemo(() => (draft ? validateDraft(draft) : null), [draft]);
  const errs = touched ? (result?.errors ?? {}) : {};

  // Live factual review from the same rules the server uses (debounced).
  const inputKey = result?.input ? JSON.stringify(result.input) : "";
  const { mutate: runPreview, reset: resetPreview } = preview;
  useEffect(() => {
    if (!result?.input) {
      resetPreview();
      return;
    }
    const t = setTimeout(() => runPreview({ partnerId, ...result.input! }), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputKey, partnerId]);

  if (settings.isError || service.isError || visits.isError)
    return (
      <Notice tone="warn">This could not be loaded. Check your connection and try again.</Notice>
    );
  if (!ready || !draft) return <Loading label="Loading…" />;
  if (!settings.data?.enabled)
    return (
      <div className={card}>
        <p className="text-ink">
          Turn on the community page for {partnerName} before you arrange a visit.
        </p>
        <Link
          to="/manager/partners/$id"
          params={{ id: partnerId }}
          className={btn({ variant: "primary", size: "sm" })}
        >
          Go to {partnerName}
        </Link>
      </div>
    );

  const pv = preview.data;
  const slots = pv?.slots ?? [];
  const conflicts = pv?.conflicts ?? [];
  const busy = create.isPending || update.isPending || saveService.isPending;
  const saved = service.data;
  const differs =
    !!saved &&
    !!result?.service &&
    JSON.stringify({ ...saved }) !== JSON.stringify({ ...result.service });
  const needsFix = !!result && Object.keys(result.errors).length > 0;

  async function publish(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    setError("");
    if (!result?.input || !result.service || conflicts.length > 0 || busy) return;
    try {
      if (!saved || (differs && updateSaved)) await saveService.mutateAsync(result.service);
      if (mode.kind === "edit") {
        const { service: svc, ...rest } = result.input;
        await update.mutateAsync({ id: mode.visit.id, patch: { ...rest, service: svc } });
        void navigate({ to: "/manager/visits/$id", params: { id: mode.visit.id } });
      } else {
        const v = await create.mutateAsync({ partnerId, ...result.input });
        void navigate({ to: "/manager/visits/$id", params: { id: (v as Visit).id } });
      }
    } catch (err) {
      setError(describeSchedulingError(err));
    }
  }

  const when =
    result?.input &&
    `${formatLocalDateLong(result.input.localDate)}, ${formatTimeRange(
      localToUtc(result.input.localDate, result.input.startTime),
      localToUtc(result.input.localDate, result.input.endTime),
    )}`;
  const deadlineIso =
    result?.input && localToUtc(result.input.deadlineLocalDate, result.input.deadlineTime);

  return (
    <form onSubmit={(e) => void publish(e)} noValidate className="space-y-6">
      {mode.kind === "new" && last && (
        <Notice>
          Using the service, price and timing from your last visit. Choose a new date and deadline.
          Nobody from that visit is copied over.
        </Notice>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="v-date" label="Date" error={errs.localDate}>
          <input
            id="v-date"
            type="date"
            className={field}
            min={todayLocal()}
            value={draft.localDate}
            aria-invalid={!!errs.localDate}
            aria-describedby={errs.localDate ? "v-date-err" : undefined}
            onChange={(e) => {
              const d = e.target.value;
              setDraft((x) =>
                x
                  ? {
                      ...x,
                      localDate: d,
                      deadlineDate: x.deadlineDate || suggestDeadlineDate(d),
                    }
                  : x,
              );
            }}
          />
        </Field>
        <Field id="v-start" label="Start" error={errs.startTime}>
          <input
            id="v-start"
            type="time"
            className={field}
            value={draft.startTime}
            aria-invalid={!!errs.startTime}
            aria-describedby={errs.startTime ? "v-start-err" : undefined}
            onChange={(e) => set("startTime", e.target.value)}
          />
        </Field>
        <Field id="v-end" label="End" error={errs.endTime}>
          <input
            id="v-end"
            type="time"
            className={field}
            value={draft.endTime}
            aria-invalid={!!errs.endTime}
            aria-describedby={errs.endTime ? "v-end-err" : undefined}
            onChange={(e) => set("endTime", e.target.value)}
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="v-service" label="Service" error={errs.serviceName}>
          <input
            id="v-service"
            className={field}
            maxLength={80}
            value={draft.serviceName}
            aria-invalid={!!errs.serviceName}
            aria-describedby={errs.serviceName ? "v-service-err" : undefined}
            onChange={(e) => set("serviceName", e.target.value)}
          />
        </Field>
        <Field id="v-price" label="Price per vehicle ($)" error={errs.price}>
          <input
            id="v-price"
            inputMode="decimal"
            className={field}
            value={draft.price}
            aria-invalid={!!errs.price}
            aria-describedby={errs.price ? "v-price-err" : undefined}
            onChange={(e) => set("price", e.target.value.replace(/[^\d.]/g, ""))}
          />
        </Field>
        <Field id="v-duration" label="Appointment length (minutes)" error={errs.durationMin}>
          {num({
            id: "v-duration",
            value: draft.durationMin,
            onChange: (v) => set("durationMin", v),
            invalid: !!errs.durationMin,
          })}
        </Field>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-slate">Decide by</legend>
        <p className="text-xs text-muted-ink">
          Residents can request times until this deadline. It must be before the visit.
        </p>
        <div className="grid grid-cols-2 gap-4">
          <Field id="v-deadline-date" label="Deadline date" error={errs.deadlineDate}>
            <input
              id="v-deadline-date"
              type="date"
              className={field}
              min={todayLocal()}
              value={draft.deadlineDate}
              aria-invalid={!!errs.deadlineDate}
              aria-describedby={errs.deadlineDate ? "v-deadline-date-err" : undefined}
              onChange={(e) => set("deadlineDate", e.target.value)}
            />
          </Field>
          <Field id="v-deadline-time" label="Deadline time">
            <input
              id="v-deadline-time"
              type="time"
              className={field}
              value={draft.deadlineTime}
              onChange={(e) => set("deadlineTime", e.target.value)}
            />
          </Field>
        </div>
      </fieldset>

      <div>
        <button
          type="button"
          aria-expanded={more}
          aria-controls="v-more"
          onClick={() => setMore((m) => !m)}
          className="inline-flex min-h-11 items-center font-semibold text-ink underline underline-offset-4"
        >
          Adjust visit details
        </button>
        {more && (
          <div
            id="v-more"
            className="mt-3 space-y-4 rounded-lg border border-line-light bg-white p-4"
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <Field id="v-buffer" label="Buffer between cars (minutes)" error={errs.bufferMin}>
                {num({
                  id: "v-buffer",
                  value: draft.bufferMin,
                  onChange: (v) => set("bufferMin", v),
                  invalid: !!errs.bufferMin,
                })}
              </Field>
              <Field
                id="v-setup"
                label="Setup before the first car (minutes)"
                error={errs.setupMin}
              >
                {num({
                  id: "v-setup",
                  value: draft.setupMin,
                  onChange: (v) => set("setupMin", v),
                  invalid: !!errs.setupMin,
                })}
              </Field>
              <Field id="v-pack" label="Packing after the last car (minutes)" error={errs.packMin}>
                {num({
                  id: "v-pack",
                  value: draft.packMin,
                  onChange: (v) => set("packMin", v),
                  invalid: !!errs.packMin,
                })}
              </Field>
            </div>
            <Field
              id="v-arrival"
              label="Arrival and parking text residents will see"
              hint="Shown publicly. Do not put gate codes here."
              error={errs.publicArrival}
            >
              <textarea
                id="v-arrival"
                rows={2}
                className={area}
                maxLength={300}
                value={draft.publicArrival}
                onChange={(e) => set("publicArrival", e.target.value)}
              />
            </Field>
            <Field id="v-desc" label="What is included" error={errs.description}>
              <textarea
                id="v-desc"
                rows={2}
                className={area}
                maxLength={400}
                value={draft.description}
                onChange={(e) => set("description", e.target.value)}
              />
            </Field>
            <Field id="v-suit" label="Which vehicles it suits (optional)" error={errs.suitability}>
              <textarea
                id="v-suit"
                rows={2}
                className={area}
                maxLength={300}
                value={draft.suitability}
                onChange={(e) => set("suitability", e.target.value)}
              />
            </Field>
          </div>
        )}
      </div>

      <section aria-labelledby="v-review" className={card} data-testid="visit-review">
        <h2 id="v-review" className="font-display text-[1.4rem] font-bold text-ink">
          Review
        </h2>
        {!result?.input ? (
          <p className="text-slate">Fill in the details above to see the appointment times.</p>
        ) : (
          <dl className="space-y-1.5 text-[0.95rem]" aria-live="polite">
            <Row k="Community" v={partnerName} />
            <Row k="Date and window" v={when ?? ""} />
            <Row
              k="Service and price"
              v={`${result.service?.name} · ${formatMoney(result.service?.priceCents)} per vehicle`}
            />
            <Row
              k="Appointment times"
              v={
                slots.length
                  ? slots.map((s) => formatTime(s.startAt)).join(", ")
                  : "Working it out…"
              }
            />
            <Row k="Total appointments" v={String(slots.length || result.slots || 0)} />
            <Row
              k="Decision deadline"
              v={deadlineIso ? deadlineText({ deadlineAt: deadlineIso }) : ""}
            />
            <Row k="Conflicts" v={conflicts.length ? conflicts.join(" ") : "None"} />
          </dl>
        )}
        {conflicts.length > 0 && (
          <Notice tone="warn">
            This overlaps other work on your schedule. Choose a different time.
          </Notice>
        )}
      </section>

      {differs && (
        <label className="flex min-h-11 items-start gap-3">
          <input
            type="checkbox"
            checked={updateSaved}
            onChange={(e) => setUpdateSaved(e.target.checked)}
            className="mt-0.5 size-6 shrink-0 accent-[var(--teal-deep)]"
          />
          <span className="text-ink">Remember these service details for future visits</span>
        </label>
      )}
      {!saved && (
        <p className="text-sm text-slate">
          Your service and price will be saved so the next visit starts filled in.
        </p>
      )}
      {error && <Notice tone="warn">{error}</Notice>}
      {touched && needsFix && (
        <Notice tone="warn">Please fix the highlighted details above.</Notice>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={busy || conflicts.length > 0}
          className={btn({ variant: "primary", size: "lg" })}
        >
          {mode.kind === "edit" ? "Save changes" : "Publish proposed visit"}
        </button>
        <p className="text-sm text-slate">
          {mode.kind === "edit"
            ? "Changes apply to the public page right away."
            : "Publishing does not confirm the visit. You decide after residents request times."}
        </p>
      </div>
    </form>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex flex-col sm:flex-row sm:gap-3">
      <dt className="font-semibold text-ink sm:w-44 sm:shrink-0">{k}</dt>
      <dd className="text-slate">{v}</dd>
    </div>
  );
}
