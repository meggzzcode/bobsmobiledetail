import { useEffect, useId, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, RefreshCw, XCircle } from "lucide-react";
import { btn } from "@/components/site/btn";
import { useHealth, useRetentionSettings } from "@/features/manager/source";
import {
  MAX_RETENTION_DAYS,
  MIN_RETENTION_DAYS,
  healthRows,
  type RetentionMode,
  type Tone,
} from "@/features/manager/health";

function Card({ children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className="space-y-4 rounded-lg border border-line-light bg-white p-4" {...rest}>
      {children}
    </div>
  );
}

function ErrorBox({
  authExpired,
  retry,
  what,
}: {
  authExpired: boolean;
  retry: () => void;
  what: string;
}) {
  return (
    <div role="alert" className="space-y-3 rounded-md border-2 border-destructive p-4">
      <p className="font-semibold text-ink">
        {authExpired ? "Your sign-in has ended." : `We couldn't load ${what}.`}
      </p>
      <button
        type="button"
        onClick={() => (authExpired ? window.location.reload() : retry())}
        className={btn({ variant: "primary", size: "sm" })}
      >
        {authExpired ? "Sign in again" : "Try again"}
      </button>
    </div>
  );
}

/** Data retention: how long finished inquiries are kept. Saved only when the owner taps Save. */
export function RetentionCard() {
  const r = useRetentionSettings();
  const [mode, setMode] = useState<RetentionMode>("days");
  const [days, setDays] = useState("365");
  const [approved, setApproved] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const daysId = useId();
  const hintId = useId();
  const cur = r.settings;
  useEffect(() => {
    if (cur) {
      setMode(cur.mode);
      setDays(String(cur.days));
      setApproved(false);
    }
  }, [cur?.mode, cur?.days, cur?.source]); // eslint-disable-line react-hooks/exhaustive-deps

  const n = Number(days);
  const daysOk = Number.isInteger(n) && n >= MIN_RETENTION_DAYS && n <= MAX_RETENTION_DAYS;
  const changedToIndefinite = mode === "indefinite" && cur?.mode !== "indefinite";
  const dirty = !!cur && (mode !== cur.mode || (mode === "days" && n !== cur.days));
  const canSave = dirty && (mode === "indefinite" || daysOk) && (!changedToIndefinite || approved);

  async function save() {
    setMsg(null);
    try {
      await r.save({ mode, days: daysOk ? n : (cur?.days ?? 365) });
      setMsg({ kind: "ok", text: "Saved. This now applies to your records." });
    } catch {
      setMsg({
        kind: "error",
        text: "That wasn't saved. Check your connection and try again. Nothing was changed.",
      });
    }
  }

  const chip = (value: RetentionMode, label: string) => (
    <label
      key={value}
      className={`flex min-h-12 cursor-pointer items-center justify-center rounded-md border-2 px-3 py-2 text-center text-sm font-semibold has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-teal ${mode === value ? "border-teal-deep bg-teal-deep text-white" : "border-line-light bg-white text-ink"}`}
    >
      <input
        type="radio"
        name="retention-mode"
        value={value}
        checked={mode === value}
        onChange={() => {
          setMode(value);
          setMsg(null);
        }}
        className="sr-only"
      />
      {label}
    </label>
  );

  return (
    <Card data-testid="retention-card">
      <p className="text-sm text-slate">
        Choose how long finished inquiries (completed or closed) stay in your Business Manager. Open
        inquiries are never deleted automatically.
      </p>
      {r.state === "loading" && (
        <div role="status" className="h-24 skeleton rounded-md">
          <span className="sr-only">Loading your setting…</span>
        </div>
      )}
      {r.state === "error" && (
        <ErrorBox authExpired={r.authExpired} retry={r.retry} what="this setting" />
      )}
      {r.state === "ready" && cur && (
        <>
          <fieldset className="space-y-2">
            <legend className="sr-only">How long to keep finished inquiries</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {chip("days", "Delete finished inquiries after a set number of days")}
              {chip("indefinite", "Keep history indefinitely")}
            </div>
          </fieldset>
          {mode === "days" && (
            <div className="space-y-1.5">
              <label htmlFor={daysId} className="font-semibold text-ink">
                Days to keep finished inquiries
              </label>
              <input
                id={daysId}
                type="number"
                inputMode="numeric"
                min={MIN_RETENTION_DAYS}
                max={MAX_RETENTION_DAYS}
                step={1}
                value={days}
                onChange={(e) => {
                  setDays(e.target.value);
                  setMsg(null);
                }}
                aria-describedby={hintId}
                aria-invalid={!daysOk}
                className="block min-h-12 w-full max-w-40 rounded-md border border-input bg-white px-3 text-base text-ink focus:border-teal-deep"
              />
              <p
                id={hintId}
                className={`text-sm ${daysOk ? "text-muted-ink" : "text-destructive"}`}
              >
                {daysOk
                  ? `A completed or closed inquiry is deleted ${n} days after it was last updated. Between ${MIN_RETENTION_DAYS} and ${MAX_RETENTION_DAYS} days.`
                  : `Enter a whole number from ${MIN_RETENTION_DAYS} to ${MAX_RETENTION_DAYS}.`}
              </p>
            </div>
          )}
          {mode === "indefinite" && (
            <div className="space-y-3 rounded-md border-2 border-pink-deep/50 bg-paper p-3">
              <p className="flex gap-2 text-sm text-ink">
                <AlertTriangle
                  className="mt-0.5 size-4 shrink-0 text-pink-deep"
                  aria-hidden="true"
                />
                <span>
                  Keeping history indefinitely means customers' names, phone numbers and emails stay
                  stored until you delete each record yourself. Choose this only if you have decided
                  that is right for your business and your customers.
                </span>
              </p>
              {changedToIndefinite && (
                <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={approved}
                    onChange={(e) => setApproved(e.target.checked)}
                    className="mt-0.5 size-6 shrink-0 accent-[var(--teal-deep)]"
                  />
                  I approve keeping customer history indefinitely.
                </label>
              )}
            </div>
          )}
          <p className="text-sm text-muted-ink" data-testid="retention-source">
            Current setting:{" "}
            <strong>
              {cur.mode === "indefinite" ? "kept indefinitely" : `deleted after ${cur.days} days`}
            </strong>
            .{" "}
            {cur.source === "owner"
              ? "You chose this in the app."
              : "This is the default from your website's setup; saving here replaces it."}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void save()}
              disabled={!canSave || r.saving}
              className={btn({ variant: "primary", size: "sm" })}
            >
              {r.saving ? "Saving…" : "Save retention setting"}
            </button>
          </div>
          <p
            role={msg?.kind === "error" ? "alert" : "status"}
            aria-live="polite"
            className={`min-h-5 text-sm font-medium ${msg?.kind === "error" ? "text-destructive" : "text-teal-deep"}`}
          >
            {msg?.text ?? ""}
          </p>
        </>
      )}
    </Card>
  );
}

const TONE_UI: Record<Tone, { icon: typeof Info; cls: string; word: string }> = {
  good: { icon: CheckCircle2, cls: "text-teal-deep", word: "Good" },
  warn: { icon: AlertTriangle, cls: "text-pink-deep", word: "Needs attention" },
  bad: { icon: XCircle, cls: "text-destructive", word: "Problem" },
  info: { icon: Info, cls: "text-slate", word: "Info" },
};

/** Plain-language system health. Read-only; "set" never claims a secret is valid. */
export function HealthCard() {
  const h = useHealth();
  const rows = h.report ? healthRows(h.report) : [];
  return (
    <Card data-testid="health-card">
      <p className="text-sm text-slate">
        A quick check that your inquiry system is working. It never shows passwords or keys. “Set
        up” only means a setting is switched on, not that it is correct.
      </p>
      {h.state === "loading" && (
        <div role="status" className="h-32 skeleton rounded-md">
          <span className="sr-only">Checking your system…</span>
        </div>
      )}
      {h.state === "error" && (
        <ErrorBox authExpired={h.authExpired} retry={h.refresh} what="the system check" />
      )}
      {h.state === "ready" && h.report && (
        <>
          <p
            role="status"
            data-testid="health-summary"
            className={`font-display text-xl font-bold ${h.report.ok && !rows.some((r) => r.tone === "warn") ? "text-teal-deep" : "text-destructive"}`}
          >
            {h.report.ok && !rows.some((r) => r.tone === "warn")
              ? "Everything needed is working."
              : "Something needs attention."}
          </p>
          <ul className="divide-y divide-line-light rounded-md border border-line-light">
            {rows.map((r) => {
              const t = TONE_UI[r.tone];
              return (
                <li key={r.id} data-testid={`health-${r.id}`} className="space-y-0.5 px-3 py-3">
                  <p className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <span className="font-semibold text-ink">{r.label}</span>
                    <span
                      className={`inline-flex items-center gap-1.5 text-sm font-semibold ${t.cls}`}
                    >
                      <t.icon className="size-4 shrink-0" aria-hidden="true" />
                      <span className="sr-only">{t.word}: </span>
                      {r.value}
                    </span>
                  </p>
                  <p className="text-sm text-muted-ink">{r.help}</p>
                </li>
              );
            })}
          </ul>
          {h.report.notes.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate">
              {h.report.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
        </>
      )}
      <button
        type="button"
        onClick={h.refresh}
        disabled={h.refreshing}
        className={btn({ variant: "outlineLight", size: "sm" })}
      >
        <RefreshCw className={`size-4 ${h.refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
        {h.refreshing ? "Checking…" : "Check again"}
      </button>
    </Card>
  );
}
