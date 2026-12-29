import { quotePath } from "@/shared/community-paths";
import { Link } from "@tanstack/react-router";
import { partnerLink } from "@/features/manager/links";
import { useEffect, useState, type ReactNode } from "react";
import { Copy, Trash2 } from "lucide-react";
import { DEMO_MODE } from "@/config/demo";
import { SITE_URL } from "@/config/runtime";
import {
  partnerLabelOf,
  useInquiryActions,
  usePartnerActivity,
  usePartnerOptions,
} from "@/features/manager/source";
import type { Inquiry, PartnerInquiry, QuoteInquiry } from "@/features/manager/types";
import {
  MAX_ARRANGEMENT,
  MAX_LOG_ENTRIES,
  MAX_LOG_TEXT,
  MAX_SERVICE_DAYS,
  PARTNER_STAGES,
  effectiveStage,
  type OwnerPatch,
} from "@/shared/outbound";
import { todayInGeorgia } from "@/shared/inquiry";
import { btn } from "@/components/site/btn";
import { FollowUpTag, InquiryLink, formatDay, formatWhen } from "@/components/manager/ui";
import { reminderLive, remindersPaused } from "@/shared/inquiry-filters";

const field =
  "block min-h-12 w-full rounded-md border border-input bg-white px-3 text-base text-ink focus:border-teal-deep";
const area =
  "block w-full rounded-md border border-input bg-white p-3 text-base text-ink focus:border-teal-deep";
const label = "text-sm font-medium text-slate";
const small =
  "inline-flex min-h-11 items-center justify-center rounded-md border border-input px-3 text-sm font-semibold text-ink";

const usd = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

function Section({
  id,
  title,
  hint,
  children,
}: {
  id: string;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2 id={id} className="font-display text-[1.5rem] font-bold text-ink">
        {title}
      </h2>
      {hint && <p className="text-sm text-muted-ink">{hint}</p>}
      {children}
    </section>
  );
}

/** Runs an owner update and reports a plain-language error instead of throwing into the UI. */
function useSaver() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>): Promise<boolean> => {
    setBusy(true);
    try {
      await fn();
      setError("");
      return true;
    } catch {
      setError("That was not saved. Check the details and your connection, then try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { error, busy, run };
}

const Err = ({ children }: { children: string }) =>
  children ? (
    <p role="alert" className="font-semibold text-destructive">
      {children}
    </p>
  ) : null;

/** Keeps a reached follow-up date visible when its reminder is hidden by an agreed appointment. */
function PausedNote({ i }: { i: Inquiry }) {
  if (!i.followUpDate || i.followUpDate > todayInGeorgia() || !remindersPaused(i)) return null;
  return (
    <p className="text-sm text-muted-ink" data-testid="followup-paused">
      Follow-up date {formatDay(i.followUpDate)}. No reminder while an appointment is agreed.
    </p>
  );
}

/** Follow-up date for any record (a reminder for the owner; nothing is sent automatically). */
export function FollowUpEditor({ i, compact = false }: { i: Inquiry; compact?: boolean }) {
  const actions = useInquiryActions();
  const s = useSaver();
  const [value, setValue] = useState(i.followUpDate ?? "");
  const [editing, setEditing] = useState(false);
  useEffect(() => setValue(i.followUpDate ?? ""), [i.id, i.followUpDate]);
  const save = (v: string) => s.run(() => actions.update(i.id, { followUpDate: v }));
  // Compact (inquiry detail): a set date shows as one line (overdue stays visible); "Add follow-up" opens the field.
  if (compact && !editing) {
    return (
      <section aria-labelledby="followup-h" className="space-y-1" data-testid="followup-summary">
        <h2 id="followup-h" className="font-display text-[1.25rem] font-bold text-ink">
          Follow-up
        </h2>
        {i.followUpDate ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <FollowUpTag i={i} />
            <PausedNote i={i} />
            <button type="button" className={small} onClick={() => setEditing(true)}>
              Change
            </button>
          </div>
        ) : (
          <button type="button" className={small} onClick={() => setEditing(true)}>
            Add follow-up
          </button>
        )}
        {i.followUpDate && !reminderLive(i.status, i.followUpDate, i.completion?.completedOn) && (
          <p className="text-sm text-muted-ink">
            This record is finished, so it no longer shows in your follow-ups.
          </p>
        )}
      </section>
    );
  }
  return (
    <Section
      id="followup-h"
      title="Follow-up"
      hint="A reminder for you. It shows on your Home screen. Nothing is sent to anyone."
    >
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <label htmlFor="followup-date" className={label}>
            Follow up on
          </label>
          <input
            id="followup-date"
            type="date"
            className={field}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (e.target.value) void save(e.target.value);
            }}
          />
        </div>
        {value && (
          <button
            type="button"
            className={`${small} shrink-0`}
            onClick={() => {
              setValue("");
              void save("");
            }}
          >
            Clear
          </button>
        )}
      </div>
      <FollowUpTag i={i} />
      <PausedNote i={i} />
      {i.followUpDate && !reminderLive(i.status, i.followUpDate, i.completion?.completedOn) && (
        <p className="text-sm text-muted-ink">
          This record is finished, so it no longer shows in your follow-ups.
        </p>
      )}
      <Err>{s.error}</Err>
    </Section>
  );
}

/** Customer record: which partnership (if any) referred them. */
export function ReferredBy({ i, compact = false }: { i: QuoteInquiry; compact?: boolean }) {
  const options = usePartnerOptions();
  const actions = useInquiryActions();
  const s = useSaver();
  const [editing, setEditing] = useState(false);
  const current = i.partnerId ?? "";
  const known = options.some((o) => o.id === current);
  // Compact (inquiry detail): the partner shows as one line, or "Add referral" when there is none.
  // The attribution itself is kept automatically (website partner links and appointments never clear it).
  if (compact && !editing) {
    return (
      <section aria-labelledby="referred-h" className="space-y-1" data-testid="referral-summary">
        <h2 id="referred-h" className="font-display text-[1.25rem] font-bold text-ink">
          Referred by partner
        </h2>
        {current ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <InquiryLink
              id={current}
              className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
            >
              Open{" "}
              {options.find((o) => o.id === current)?.label || i.partnerLabel || "the partnership"}
            </InquiryLink>
            <button type="button" className={small} onClick={() => setEditing(true)}>
              Change
            </button>
          </div>
        ) : (
          <button type="button" className={small} onClick={() => setEditing(true)}>
            Add referral
          </button>
        )}
      </section>
    );
  }
  return (
    <Section
      id="referred-h"
      title="Referred by partner"
      hint="Optional. Link this customer to a community or business you partner with."
    >
      <label htmlFor="referred-by" className="sr-only">
        Referred by partner
      </label>
      <select
        id="referred-by"
        className={field}
        value={current}
        onChange={(e) =>
          void s.run(() => actions.update(i.id, { partnerId: e.target.value || null }))
        }
      >
        <option value="">No partner</option>
        {/* A linked partner that is not in the loaded list still shows by name. */}
        {current && !known && <option value={current}>{i.partnerLabel || current}</option>}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      {current && (
        <InquiryLink
          id={current}
          className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
        >
          Open {i.partnerLabel || "the partnership"}
        </InquiryLink>
      )}
      <Err>{s.error}</Err>
    </Section>
  );
}

/** Absolute link when the public site address is configured, otherwise a relative one. */
export function quoteLink(code: string): string {
  return `${SITE_URL}${quotePath(code)}`;
}

function QuoteLink({ i, ex }: { i: PartnerInquiry; ex: NonNullable<PartnerInquiry["extras"]> }) {
  const actions = useInquiryActions();
  const s = useSaver();
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState<"" | "replace" | "revoke">("");
  const code = ex.linkCode;
  const link = code ? quoteLink(code) : "";
  return (
    <Section
      id="qlink-h"
      title="Quote link for this partner"
      hint="Customers who send a quote request through this link are tagged with this partnership. The link carries only a random code, never the partner's name."
    >
      {code ? (
        <>
          <label htmlFor="qlink" className={label}>
            Quote link
          </label>
          <input
            id="qlink"
            readOnly
            value={link}
            onFocus={(e) => e.currentTarget.select()}
            className={`${field} font-mono text-sm`}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={btn({ variant: "primary", size: "sm" })}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link);
                  setCopied(true);
                } catch {
                  (document.getElementById("qlink") as HTMLInputElement | null)?.select();
                  setCopied(false);
                }
              }}
            >
              <Copy className="size-4" aria-hidden="true" /> Copy quote link
            </button>
            <button type="button" className={small} onClick={() => setConfirm("replace")}>
              Make a new link
            </button>
            <button type="button" className={small} onClick={() => setConfirm("revoke")}>
              Turn off
            </button>
          </div>
          <p role="status" aria-live="polite" className="min-h-5 text-sm text-muted-ink">
            {copied ? "Copied. Paste it into a text, email or flyer." : ""}
          </p>
          {confirm && (
            <div className="space-y-2 rounded-lg border border-input bg-white p-3">
              <p className="text-sm font-semibold text-ink">
                {confirm === "replace"
                  ? "Make a new link? The old link stops tagging customers right away."
                  : "Turn this link off? Customers who use it are no longer tagged."}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={btn({ variant: "primary", size: "sm" })}
                  onClick={async () => {
                    const action = confirm === "replace" ? "generate" : "revoke";
                    setConfirm("");
                    setCopied(false);
                    await s.run(() => actions.linkCode(i.id, action));
                  }}
                >
                  Yes
                </button>
                <button type="button" className={small} onClick={() => setConfirm("")}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <button
          type="button"
          disabled={s.busy}
          className={btn({ variant: "primary", size: "sm" })}
          onClick={() => void s.run(() => actions.linkCode(i.id, "generate"))}
        >
          Create quote link
        </button>
      )}
      {DEMO_MODE && (
        <p className="text-sm text-muted-ink">
          Demo only: this link is made up and is not connected to anything.
        </p>
      )}
      <Err>{s.error}</Err>
    </Section>
  );
}

function Activity({ i }: { i: PartnerInquiry }) {
  const a = usePartnerActivity(i.id);
  const act = a.activity;
  return (
    <Section
      id="activity-h"
      title="Customers from this partner"
      hint="Counts and money are shown separately. Revenue counts only the actual amounts you recorded on completed services. Quotes and estimates are never counted."
    >
      {a.state === "loading" && <p className="text-sm text-muted-ink">Loading…</p>}
      {a.state === "error" && <p className="text-sm text-destructive">Couldn't load this.</p>}
      {act && (
        <>
          <dl className="grid grid-cols-3 gap-2" data-testid="partner-stats">
            <div className="rounded-lg border border-line-light bg-white p-3">
              <dd className="font-display text-3xl font-bold text-ink" data-testid="stat-customers">
                {act.associatedCount}
              </dd>
              <dt className="text-xs text-slate">Customer inquiries</dt>
            </div>
            <div className="rounded-lg border border-line-light bg-white p-3">
              <dd className="font-display text-3xl font-bold text-ink" data-testid="stat-completed">
                {act.completedCount}
              </dd>
              <dt className="text-xs text-slate">Completed services</dt>
            </div>
            <div className="rounded-lg border border-line-light bg-white p-3">
              <dd className="font-display text-3xl font-bold text-ink" data-testid="stat-revenue">
                {usd(act.revenueCents)}
              </dd>
              <dt className="text-xs text-slate">Revenue recorded</dt>
            </div>
          </dl>
          {act.inquiries.length === 0 ? (
            <p className="text-sm text-muted-ink">
              No customers are linked yet. Open a customer inquiry and choose this partner under
              “Referred by partner”.
            </p>
          ) : (
            <ul className="space-y-2">
              {act.inquiries.map((c) => (
                <li key={c.id} className="rounded-lg border border-line-light bg-white p-3">
                  <InquiryLink id={c.id} className="font-semibold text-teal-deep underline">
                    {c.name || c.id}
                  </InquiryLink>
                  <p className="text-sm text-slate">
                    {c.status === "completed"
                      ? `Completed${c.amountCents !== null ? ` · ${usd(c.amountCents)} recorded` : " · no amount recorded"}`
                      : `Not completed (${c.status})`}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Section>
  );
}

/** Everything the owner tracks for one partnership. */
export function PartnerPanel({
  i,
  inWorkspace = false,
}: {
  i: PartnerInquiry;
  inWorkspace?: boolean;
}) {
  const actions = useInquiryActions();
  const s = useSaver();
  const ex = i.extras ?? { stage: null, agreed: "", log: [], serviceDays: [], linkCode: null };
  const shown = effectiveStage(ex.stage, i.status);
  const [agreed, setAgreed] = useState(ex.agreed);
  const [note, setNote] = useState("");
  const [day, setDay] = useState({ date: "", note: "" });
  useEffect(() => setAgreed(ex.agreed), [i.id, ex.agreed]);
  const update = (p: OwnerPatch) => s.run(() => actions.update(i.id, p));
  const log = [...ex.log].reverse();
  return (
    <>
      {!inWorkspace && (
        <Link
          {...partnerLink(i.id)}
          className={btn({ variant: "primary", size: "sm" })}
          data-testid="open-workspace"
        >
          Open partnership workspace
        </Link>
      )}
      <Section
        id="stage-h"
        title="Partnership stage"
        hint={
          ex.stage
            ? "Where this partnership is in your outreach."
            : "You haven't picked a stage yet, so the usual one is shown. Pick one to set it."
        }
      >
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby="stage-h">
          {PARTNER_STAGES.map((st) => {
            const on = shown === st.id;
            return (
              <label
                key={st.id}
                className={`flex min-h-12 cursor-pointer items-center justify-center rounded-md border-2 px-2 text-center text-sm font-semibold has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-teal ${on ? "border-pink-deep bg-pink-deep text-white" : "border-line-light bg-white text-ink"} ${st.id === "not_proceeding" ? "col-span-2" : ""}`}
              >
                <input
                  type="radio"
                  name="stage"
                  value={st.id}
                  checked={on}
                  onChange={() => void update({ partnerStage: st.id })}
                  className="sr-only"
                />
                {st.label}
              </label>
            );
          })}
        </div>
        <Err>{s.error}</Err>
      </Section>

      <Section
        id="arr-h"
        title="Agreed arrangements"
        hint="What you and the partner have agreed: days, place, how it works."
      >
        <label htmlFor="agreed" className="sr-only">
          Agreed arrangements
        </label>
        <textarea
          id="agreed"
          rows={3}
          maxLength={MAX_ARRANGEMENT}
          className={area}
          value={agreed}
          onChange={(e) => setAgreed(e.target.value)}
          onBlur={() => {
            if (agreed !== ex.agreed) void update({ arrangement: agreed });
          }}
        />
        <p className="text-xs text-muted-ink">Saved when you tap outside the box.</p>
      </Section>

      <Section
        id="conv-h"
        title="Conversation notes"
        hint="A dated list of what was said. Newest first."
      >
        <label htmlFor="conv-note" className={label}>
          Add a note
        </label>
        <textarea
          id="conv-note"
          rows={3}
          maxLength={MAX_LOG_TEXT}
          className={area}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <button
          type="button"
          className={btn({ variant: "primary", size: "sm" })}
          disabled={!note.trim() || ex.log.length >= MAX_LOG_ENTRIES}
          onClick={async () => {
            if (await update({ addNote: note.trim() })) setNote("");
          }}
        >
          Add note
        </button>
        {ex.log.length >= MAX_LOG_ENTRIES && (
          <p className="text-sm text-muted-ink">
            The list is full ({MAX_LOG_ENTRIES} notes). Remove an old one to add more.
          </p>
        )}
        {log.length > 0 && (
          <ul className="space-y-2" data-testid="conv-log">
            {log.map((e) => (
              <li key={e.at} className="rounded-lg border border-line-light bg-white p-3">
                <p className="text-xs text-muted-ink">{formatWhen(e.at)}</p>
                <p className="break-words whitespace-pre-wrap text-ink">{e.text}</p>
                <button
                  type="button"
                  aria-label={`Remove the note from ${formatWhen(e.at)}`}
                  className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-slate"
                  onClick={() => void update({ deleteNote: e.at })}
                >
                  <Trash2 className="size-4" aria-hidden="true" /> Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        id="days-h"
        title="Previous service days"
        hint="Days you already detailed cars at this partner's location."
      >
        {ex.serviceDays.length > 0 && (
          <ul className="space-y-2" data-testid="service-days">
            {ex.serviceDays.map((d) => (
              <li
                key={d.date}
                className="flex items-center justify-between gap-2 rounded-lg border border-line-light bg-white p-3"
              >
                <span className="min-w-0 break-words">
                  <span className="font-semibold text-ink">{formatDay(d.date)}</span>
                  {d.note && <span className="text-slate"> · {d.note}</span>}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${formatDay(d.date)}`}
                  className="inline-flex min-h-11 shrink-0 items-center px-2 text-sm font-semibold text-slate"
                  onClick={() =>
                    void update({ serviceDays: ex.serviceDays.filter((x) => x.date !== d.date) })
                  }
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {ex.serviceDays.length < MAX_SERVICE_DAYS ? (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label htmlFor="day-date" className={label}>
                  Date
                </label>
                <input
                  id="day-date"
                  type="date"
                  className={field}
                  max={todayInGeorgia()}
                  value={day.date}
                  onChange={(e) => setDay({ ...day, date: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="day-note" className={label}>
                  Note (optional)
                </label>
                <input
                  id="day-note"
                  className={field}
                  maxLength={120}
                  value={day.note}
                  onChange={(e) => setDay({ ...day, note: e.target.value })}
                />
              </div>
            </div>
            <button
              type="button"
              className={btn({ variant: "primary", size: "sm" })}
              disabled={!day.date || ex.serviceDays.some((d) => d.date === day.date)}
              onClick={async () => {
                const ok = await update({
                  serviceDays: [...ex.serviceDays, { date: day.date, note: day.note.trim() }],
                });
                if (ok) setDay({ date: "", note: "" });
              }}
            >
              Add service day
            </button>
          </div>
        ) : (
          <p className="text-sm text-muted-ink">
            The list is full ({MAX_SERVICE_DAYS} days). Remove an old one to add more.
          </p>
        )}
      </Section>

      <Activity i={i} />
      <QuoteLink i={i} ex={ex} />
    </>
  );
}

/** Shown where a link to a partnership/customer is only a "possible" match. Never merges anything. */
export const MATCH_REASON: Record<string, string> = {
  phone: "same phone number",
  email: "same email address",
  organization: "same organization name",
};

export { Link, partnerLabelOf };
