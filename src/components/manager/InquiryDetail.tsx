import { Link, useNavigate } from "@tanstack/react-router";
import { MemberCard } from "./MemberCard";
import { SHOW_GROWTH } from "@/config/manager";
import { ReceiptActions } from "./ReceiptActions";
import { ReferralReward, useReward } from "./ReferralReward";
import { applyReward } from "@/features/followups";
import { afterReferralDiscount } from "@/shared/referral";
import { centsToDollars, dollarsToCents } from "./schedule/time";
import { RequestPhotos } from "./RequestPhotos";
import { PromotionalContactControl } from "@/components/opportunities/PromotionalContactControl";
import { useEffect, useState } from "react";
import { ArrowLeft, Mail, MessageSquare, Phone, Trash2 } from "lucide-react";
import { QuoteSections } from "@/components/manager/quote/QuoteSections";
import { PrepareQuote } from "@/components/manager/quote/PrepareQuote";
import { RecordGivenQuote } from "@/components/manager/quote/RecordGivenQuote";
import { Sheet } from "@/components/manager/schedule/Sheet";
import { useOwnerQuote } from "@/features/manager/use-owner-quote";
import { money as quoteMoney } from "@/features/manager/quote-display";
import type { OwnerQuoteDto } from "@/shared/quote";
import { markRead } from "@/features/manager/store";
import { useHistory, useInquiry, useInquiryActions } from "@/features/manager/source";
import {
  completionToForm,
  parseCompletionForm,
  type CompletionForm,
  type ParsedCompletion,
} from "@/features/manager/completion";
import type { HistoryMatch } from "@/features/manager/search";
import { DEMO_MODE } from "@/config/demo";
import { STATUS_LABELS, STATUS_ORDER, type Inquiry } from "@/features/manager/types";
import { statusRule } from "@/features/manager/status-rule";
import {
  Fold,
  InquiryLink,
  KindTag,
  LoadGate,
  OriginChip,
  StageBadge,
  StatusBadge,
  formatWhen,
  inquiryTitle,
} from "@/components/manager/ui";
import {
  FollowUpEditor,
  MATCH_REASON,
  PartnerPanel,
  ReferredBy,
} from "@/components/manager/outbound";
import { partnerLink } from "@/features/manager/links";
import { leadSourceText } from "@/shared/csv";
import { btn } from "@/components/site/btn";
import { todayInGeorgia } from "@/shared/inquiry";
import { ContactAction } from "@/components/site/contact";
import {
  CustomerAppointments,
  useCustomerSchedule,
} from "@/components/manager/schedule/CustomerAppointments";
import { prefillFromInquiry } from "@/components/manager/schedule/agenda";
import { useAppointmentFlow } from "@/components/manager/schedule/flow";
import { reminderLive, remindersPaused } from "@/shared/inquiry-filters";

function rows(i: Inquiry): [string, string][] {
  const base: [string, string][] =
    i.kind === "quote"
      ? [
          ["Vehicle type", i.vehicle],
          ["Make and model", i.makeModel],
          ["Second vehicle", i.secondVehicle ?? ""],
          ["Main concern", i.concern],
          ["Preferred service", i.service],
          ["Vehicle condition", i.condition],
          ["City or ZIP", i.location],
          ["Preferred date", i.preferredDate],
          ["Preferred time", i.preferredTime],
          ["Flexible on dates", i.flexibleDates ? "Yes" : ""],
          ...(i.addedBy === "manual"
            ? []
            : [["Recurring service interest", i.recurring ? "Yes" : "No"] as [string, string]]),
          ["Organization", i.org ?? ""],
          ["Lead source", leadSourceText(i.leadSource ?? "", i.leadSourceNote ?? "")],
          ["Additional notes", i.notes],
          ["Came from", i.cameFrom ?? ""],
        ]
      : [
          ["Community or business", i.org],
          ["Contact name", i.name],
          ["Type of property", i.propertyType],
          ["Location", i.location],
          ["Preferred arrangement", i.arrangement],
          ["Timeframe", i.timeframe],
          ["Estimated interest", i.interest],
          ["Lead source", leadSourceText(i.leadSource ?? "", i.leadSourceNote ?? "")],
          ["Notes", i.notes],
          ["Came from", i.cameFrom ?? ""],
        ];
  return base.filter(([, v]) => v.trim());
}

const money = (cents: number | null | undefined) =>
  cents === null || cents === undefined
    ? ""
    : (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

function prettyDate(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  return Number.isNaN(d.getTime())
    ? ymd
    : d.toLocaleDateString("en-US", {
        timeZone: "UTC",
        month: "short",
        day: "numeric",
        year: "numeric",
      });
}

/** The price of a job being marked complete that was never scheduled. */
function PriceStep({
  expected,
  onSave,
  jobRef,
}: {
  expected: number | null;
  onSave: (dollars: number, friendId: string | null) => Promise<void>;
  jobRef: string;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const reward = useReward(jobRef);
  const [discount, setDiscount] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const full = typed ?? centsToDollars(expected);
  const fullCents = dollarsToCents(full);
  const value =
    discount && typeof fullCents === "number"
      ? centsToDollars(afterReferralDiscount(fullCents))
      : full;
  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const cents = dollarsToCents(value);
        if (cents === null || cents === "bad")
          return setError("Enter the price as dollars, like 125 or 125.50.");
        setError("");
        setBusy(true);
        try {
          await onSave(cents / 100, discount && reward ? reward.friendId : null);
        } catch {
          setBusy(false);
          setError("That was not saved. Check your connection and try again.");
        }
      }}
    >
      <ReferralReward reward={reward} applied={discount} onToggle={() => setDiscount((v) => !v)} />
      <label className="block text-sm font-semibold text-ink">
        Price, in dollars
        <input
          inputMode="decimal"
          autoComplete="off"
          maxLength={10}
          value={value}
          onChange={(e) => {
            setTyped(e.target.value);
            setDiscount(false);
          }}
          className="mt-1.5 block min-h-12 w-full rounded-md border border-input bg-white px-3 text-base font-normal"
        />
      </label>
      {error && (
        <p role="alert" className="font-semibold text-destructive">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className={btn({ variant: "primary", size: "lg", className: "w-full" })}
      >
        Mark complete
      </button>
    </form>
  );
}

function RewardNote({ jobRef }: { jobRef: string }) {
  return <ReferralReward reward={useReward(jobRef)} />;
}

/** "What was actually done" record, shown only once an inquiry is Completed. */
function CompletionSection({
  i,
  open,
  setOpen,
  save,
}: {
  i: Inquiry;
  open: boolean;
  setOpen: (v: boolean) => void;
  save: (v: Extract<ParsedCompletion, { ok: true }>) => Promise<void>;
}) {
  const [form, setForm] = useState<CompletionForm>(() => completionToForm(i.completion));
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    setForm(completionToForm(i.completion));
    setSaved(false);
    setError("");
  }, [i.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const field =
    "block min-h-12 w-full rounded-md border border-input bg-white px-3 text-base text-ink focus:border-teal-deep";
  const set = (k: keyof CompletionForm) => (v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setSaved(false);
  };
  const summary = i.completion
    ? [
        i.completion.service,
        money(i.completion.amountCents),
        i.completion.completedOn && prettyDate(i.completion.completedOn),
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  return (
    <details
      open={open}
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
      className="rounded-lg border border-line-light bg-white"
    >
      <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 px-4 py-2 font-semibold text-ink">
        <span>Completed service</span>
        <span className="min-w-0 break-words text-right text-sm font-normal text-muted-ink">
          {summary || "No details yet. Add"}
        </span>
      </summary>
      <form
        className="space-y-4 border-t border-line-light p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = parseCompletionForm(form);
          if (!r.ok) return setError(r.error);
          if (i.kind === "quote" && r.value?.amount == null)
            return setError("Enter the price for this job.");
          setError("");
          try {
            await save(r);
            setSaved(true);
          } catch {
            setError("That was not saved. Check your connection and try again.");
          }
        }}
      >
        <div className="space-y-1">
          <label htmlFor="c-service" className="text-sm font-medium text-slate">
            Service actually performed
          </label>
          <input
            id="c-service"
            className={field}
            maxLength={120}
            value={form.service}
            onChange={(e) => set("service")(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="c-amount" className="text-sm font-medium text-slate">
              Price ($)
            </label>
            <input
              id="c-amount"
              className={field}
              inputMode="decimal"
              maxLength={10}
              value={form.amount}
              onChange={(e) => set("amount")(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="c-date" className="text-sm font-medium text-slate">
              Completed on
            </label>
            <input
              id="c-date"
              type="date"
              className={field}
              max={todayInGeorgia()}
              value={form.completedOn}
              onChange={(e) => set("completedOn")(e.target.value)}
            />
          </div>
        </div>
        <div className="space-y-1">
          <label htmlFor="c-notes" className="text-sm font-medium text-slate">
            Notes about the job
          </label>
          <textarea
            id="c-notes"
            rows={3}
            maxLength={1000}
            className="block w-full rounded-md border border-input bg-white p-3 text-base text-ink focus:border-teal-deep"
            value={form.notes}
            onChange={(e) => set("notes")(e.target.value)}
          />
        </div>
        {error && (
          <p role="alert" className="font-semibold text-destructive">
            {error}
          </p>
        )}
        <div className="flex items-center gap-3">
          <button type="submit" className={btn({ variant: "primary", size: "sm" })}>
            Save details
          </button>
          <span role="status" aria-live="polite" className="text-sm text-muted-ink">
            {saved ? "Saved." : ""}
          </span>
        </div>
      </form>
    </details>
  );
}

function HistoryItem({ m }: { m: HistoryMatch }) {
  const o = m.inquiry;
  const what =
    o.kind === "quote"
      ? [o.makeModel || o.vehicle, o.service || o.concern].filter(Boolean)
      : [o.org, o.arrangement].filter(Boolean);
  return (
    <li className="space-y-1.5 rounded-lg border border-line-light bg-white p-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <KindTag kind={o.kind} />
        <OriginChip i={o} />
        <span className="text-xs text-muted-ink">{formatWhen(o.receivedAt)}</span>
        <StatusBadge status={o.status} />
      </div>
      {what.length > 0 && <p className="text-ink">{what.join(" · ")}</p>}
      {o.completion && (o.completion.service || o.completion.amountCents !== null) && (
        <p className="text-sm text-ink">
          Done:{" "}
          {[o.completion.service, money(o.completion.amountCents)].filter(Boolean).join(" · ")}
        </p>
      )}
      {o.note.trim() && (
        <p className="break-words text-sm text-slate">
          <span className="font-medium">Your private note:</span> {o.note}
        </p>
      )}
      <p className="text-xs text-muted-ink">
        Possible match: {m.matchedBy.map((r) => MATCH_REASON[r]).join(", ")}
      </p>
      <InquiryLink
        id={o.id}
        className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
      >
        Open this inquiry
      </InquiryLink>
    </li>
  );
}

/** "Possible returning customer": earlier inquiries with the same phone/email (never name alone). */
function History({ i, all }: { i: Inquiry; all: Inquiry[] }) {
  const h = useHistory(i, all);
  if (h.state !== "ready" || h.matches.length === 0) return null;
  return (
    <Fold
      title={i.kind === "partnership" ? "Possible matches" : "Possible returning customer"}
      count={h.matches.length}
    >
      <p className="text-sm text-muted-ink">
        {i.kind === "partnership" ? "Nothing is merged." : "Check it is the same person."}
      </p>
      <ul className="space-y-2">
        {h.matches.map((m) => (
          <HistoryItem key={m.inquiry.id} m={m} />
        ))}
      </ul>
    </Fold>
  );
}

export function InquiryDetail({ id }: { id: string }) {
  const src = useInquiry(id);
  const i = src.inquiry;
  const actions = useInquiryActions();
  const [draft, setDraft] = useState<string | null>(null);
  // The typed note stays on screen until the saved copy matches it, so a failed save never swaps it for old text.
  useEffect(() => {
    if (draft !== null && draft === i?.note) setDraft(null);
  }, [draft, i?.note]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [completionOpen, setCompletionOpen] = useState(false);
  const navigate = useNavigate();
  const flow = useAppointmentFlow();
  const [preparing, setPreparing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [pricing, setPricing] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState<boolean | null>(null);
  const sched = useCustomerSchedule(i?.kind === "quote" ? id : undefined);
  const upcoming = sched.upcoming;
  const isQuote = i?.kind === "quote";
  // The saved quote (if any) feeds the "Arrange appointment" prefill; it is owner-only and in memory only.
  const oq = useOwnerQuote(id, isQuote);
  useEffect(() => {
    if (i && DEMO_MODE) markRead(i.id);
  }, [i?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (src.state !== "ready") {
    return (
      <LoadGate list={src}>
        <></>
      </LoadGate>
    );
  }
  if (!i) {
    return (
      <div className="space-y-4 rounded-lg border border-dashed border-line-light bg-white p-8 text-center">
        <p className="font-display text-3xl font-bold text-ink">This inquiry isn't available.</p>
        <p className="text-slate">
          {DEMO_MODE
            ? "Demo inquiries from the website last only until the page is reloaded."
            : "It may have been deleted, or the link is not valid."}
        </p>
        <Link
          to="/manager/inquiries"
          className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
        >
          Back to inquiries
        </Link>
      </div>
    );
  }

  const who = i.name || inquiryTitle(i);
  /**
   * Arrange appointment from the inquiry: prefill customer, phone, vehicle, service, notes, location and the
   * AGREED amount from the owner's communicated quote (a draft quote is only offered as a one-tap choice).
   * Which fields are prefilled never changes the website estimate or counts anything as revenue.
   */
  function arrange(q: OwnerQuoteDto | null) {
    if (i?.kind !== "quote") return;
    const base = prefillFromInquiry(i, todayInGeorgia());
    const told = q?.status === "communicated" ? q.finalCents : null;
    flow.openAdd({
      ...base,
      ...(told !== null
        ? {
            agreedCents: told,
            agreedNote: `From the price you gave the customer (${quoteMoney(told)}).`,
          }
        : q && q.finalCents !== null
          ? { draftQuoteCents: q.finalCents }
          : {}),
    });
  }
  const hasNote = !!i.note.trim() || noteOpen || draft !== null;
  const followUpOverdue =
    reminderLive(i.status, i.followUpDate, i.completion?.completedOn) &&
    i.followUpDate! <= todayInGeorgia() &&
    !remindersPaused(i);
  // Follow-up, referral and private notes are one quiet disclosure (open when there is something in it).
  const adminHint = [
    i.followUpDate ? `Follow-up ${prettyDate(i.followUpDate)}` : "",
    i.kind === "quote" && i.partnerId ? "Referred by a partner" : "",
    i.note.trim() ? "Private note" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const adminDefault = !!i.note.trim() || followUpOverdue || (i.kind === "quote" && !!i.partnerId);
  const notesBlock = (
    <section aria-labelledby="note-h" className="space-y-1">
      <h2 id="note-h" className="font-display text-[1.25rem] font-bold text-ink">
        Private notes
      </h2>
      {hasNote ? (
        <>
          <label htmlFor="note" className="sr-only">
            Private notes
          </label>
          <p id="note-hint" className="text-sm text-muted-ink">
            {DEMO_MODE ? "Only you see these." : "Only you see these. Saves by itself."}
          </p>
          <textarea
            id="note"
            aria-describedby="note-hint"
            value={draft ?? i.note}
            onChange={(e) => {
              setDraft(e.target.value);
              if (DEMO_MODE) actions.setNote(i.id, e.target.value);
            }}
            onBlur={() => {
              if (DEMO_MODE) setDraft(null);
              else if (draft !== null && draft !== i.note) actions.setNote(i.id, draft);
              else setDraft(null);
            }}
            rows={4}
            maxLength={1000}
            className="block w-full rounded-md border border-input bg-white p-3 text-base text-ink focus:border-teal-deep"
          />
        </>
      ) : (
        <button
          type="button"
          onClick={() => setNoteOpen(true)}
          className="inline-flex min-h-11 items-center rounded-md border border-input px-3 text-sm font-semibold text-ink"
        >
          Add private note
        </button>
      )}
    </section>
  );
  const lower = (
    <div className="space-y-5">
      {i.kind === "quote" && <RewardNote key={`reward-${i.id}`} jobRef={i.id} />}
      {i.status === "completed" && i.kind === "quote" && (
        <ReceiptActions
          key={`receipt-${i.id}-${i.completion?.amountCents ?? ""}`}
          jobRef={i.id}
          name={i.name}
          phone={i.phone}
        />
      )}
      {i.status === "completed" && (
        <CompletionSection
          key={i.id}
          i={i}
          open={completionOpen}
          setOpen={setCompletionOpen}
          save={async (r) => actions.setCompletion(i.id, r.value)}
        />
      )}
      {i.kind !== "quote" && (
        <>
          <Fold title="Follow-up and notes" open={followUpOverdue}>
            <FollowUpEditor i={i} compact />
            {notesBlock}
          </Fold>
          {SHOW_GROWTH && (
            <Fold title="Partnership tracking">
              <PartnerPanel i={i} inWorkspace />
            </Fold>
          )}
        </>
      )}
      {i.kind === "quote" && <RequestPhotos inquiryId={i.id} />}
      {i.kind === "quote" && (
        <MemberCard
          id={i.id}
          name={i.name}
          phone={i.phone}
          stamp={[...sched.upcoming, ...sched.finished]
            .map((a) => a.id + a.status + a.startAt)
            .join()}
        />
      )}
      {i.kind === "quote" && <History i={i} all={src.all} />}
      {i.kind === "quote" && (
        <CustomerAppointments
          inquiryId={i.id}
          onView={flow.openView}
          onComplete={flow.openComplete}
        />
      )}
      <div className="space-y-2" role="status" aria-live="polite">
        {!DEMO_MODE && (
          <>
            <p className="min-h-5 text-sm text-muted-ink">{actions.saving ? "Saving…" : ""}</p>
            {actions.failed && (
              <p role="alert" className="font-semibold text-destructive">
                That change was not saved.{" "}
                {actions.failedReason ||
                  "If the customer has an appointment, finish or cancel it first. If there is none, arrange one before choosing Appointment agreed. Otherwise check your connection and try again."}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
  const more = {
    open: adminOpen ?? adminDefault,
    onToggle: setAdminOpen,
    hint: adminHint,
    content: (
      <>
        <FollowUpEditor i={i} compact />
        {i.kind === "quote" && <ReferredBy i={i} compact />}
        {notesBlock}
        <PromotionalContactControl inquiryId={i.id} />
      </>
    ),
  };
  const manage = (
    <div className="space-y-5">
      <div data-testid="manage-record">
        {confirmDelete ? (
          <div className="rounded-lg border-2 border-destructive bg-white p-4">
            <p className="font-semibold text-ink">Permanently delete this inquiry?</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate">
              {i.kind === "quote" ? (
                <>
                  <li>
                    Deleted with it: {who}'s details, notes, price and every appointment on this
                    record, including finished jobs in the customer's history.
                  </li>
                  <li>Kept: any partner that referred them, and other customers.</li>
                </>
              ) : (
                <>
                  <li>Deleted with it: this partnership's details, notes, link and visits.</li>
                  <li>Kept: customers it referred (only their referral link is removed).</li>
                </>
              )}
              <li>
                {DEMO_MODE
                  ? "In this demo it comes back when the page is reloaded."
                  : "This cannot be undone."}
              </li>
            </ul>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                className="min-h-12 rounded-md bg-destructive px-5 font-semibold text-white"
                onClick={async () => {
                  try {
                    await actions.remove(i.id);
                    if (DEMO_MODE) void navigate({ to: "/manager/inquiries" });
                    else window.location.assign("/manager/inquiries/");
                  } catch {
                    setConfirmDelete(false);
                  }
                }}
              >
                Yes, delete it
              </button>
              <button
                type="button"
                className="min-h-12 rounded-md border border-input px-5 font-semibold text-ink"
                onClick={() => setConfirmDelete(false)}
              >
                Keep it
              </button>
            </div>
          </div>
        ) : upcoming.length > 0 ? (
          <p className="text-sm text-slate" data-testid="delete-blocked">
            Complete or cancel the appointment before deleting.
          </p>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate underline underline-offset-4"
          >
            <Trash2 className="size-4" aria-hidden="true" /> Delete this inquiry
          </button>
        )}
      </div>
    </div>
  );
  const backLink = (
    <Link
      to="/manager/inquiries"
      className="inline-flex min-h-11 items-center gap-2 font-semibold text-ink"
    >
      <ArrowLeft className="size-4" aria-hidden="true" /> All inquiries
    </Link>
  );
  const action =
    "flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg bg-ink text-sm font-semibold text-white hover:bg-surface";
  return (
    <div className="space-y-6">
      {followUpOverdue && (
        <section
          aria-label="Follow-up due"
          data-testid="followup-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line-light border-l-4 border-l-teal-deep bg-white p-3"
        >
          <p className="font-semibold text-ink">
            Follow-up was due {prettyDate(i.followUpDate ?? "")}.
            <span className="sr-only"> Nothing is sent to {i.name || "the customer"}.</span>
          </p>
          <button
            type="button"
            onClick={() => void actions.update(i.id, { followUpDate: "" }).catch(() => undefined)}
            className="inline-flex min-h-11 items-center rounded-md border border-input px-3 text-sm font-semibold text-ink"
          >
            I followed up
          </button>
        </section>
      )}
      {i.kind !== "quote" && backLink}
      {i.kind === "quote" ? (
        <QuoteSections
          i={i}
          quote={oq.view?.quote}
          upcoming={upcoming}
          back={backLink}
          onPrepare={() => setPreparing(true)}
          onRecordGiven={() => setRecording(true)}
          onArrange={() => arrange(oq.view?.quote ?? null)}
          onViewAppointment={flow.openView}
          onChangeStatus={() => setStatusOpen(true)}
          onReopen={() => actions.setStatus(i.id, "contacted")}
          hasSchedule={sched.any}
          more={more}
          footer={manage}
        >
          {lower}
        </QuoteSections>
      ) : (
        <>
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <KindTag kind={i.kind} />
              {i.addedBy === "manual" && <OriginChip i={i} />}
              <StatusBadge status={i.status} />
              {SHOW_GROWTH && <StageBadge i={i} />}
              <button
                type="button"
                data-testid="change-status"
                onClick={() => setStatusOpen(true)}
                className="inline-flex min-h-11 items-center rounded-md border border-input bg-white px-3 text-sm font-semibold text-ink"
              >
                Change status
              </button>
            </div>
            <h1 className="mt-2 font-display text-[2.1rem] font-bold leading-none text-ink">
              {inquiryTitle(i)}
            </h1>
            <p className="mt-2 text-sm text-muted-ink">
              {i.addedBy === "manual" ? "Added by you" : "Received"} {formatWhen(i.receivedAt)}
              {i.origin === "website-demo" && " · demo details"}
            </p>
          </div>

          {(i.phone || i.email) && (
            <div>
              <div
                className={`mt-2 grid gap-2 ${i.phone && i.email ? "grid-cols-3" : "grid-cols-2"}`}
              >
                {i.phone && (
                  <>
                    <ContactAction
                      kind="call"
                      target={{ name: who, value: i.phone }}
                      className={action}
                    >
                      <Phone className="size-5 text-teal" aria-hidden="true" />
                      Call
                    </ContactAction>
                    <ContactAction
                      kind="text"
                      target={{ name: who, value: i.phone }}
                      className={action}
                    >
                      <MessageSquare className="size-5 text-teal" aria-hidden="true" />
                      Text
                    </ContactAction>
                  </>
                )}
                {i.email && (
                  <ContactAction
                    kind="email"
                    target={{ name: who, value: i.email }}
                    className={action}
                  >
                    <Mail className="size-5 text-teal" aria-hidden="true" />
                    Email
                  </ContactAction>
                )}
              </div>
            </div>
          )}
          {SHOW_GROWTH && (
            <Link
              {...partnerLink(i.id)}
              className={btn({ variant: "primary", size: "md", className: "w-full" })}
              data-testid="open-workspace"
            >
              Open partnership workspace
            </Link>
          )}
        </>
      )}

      {i.kind === "partnership" && (
        <div className="grid gap-6 lg:grid-cols-2 lg:items-start lg:gap-8">
          <div className="min-w-0 space-y-3">
            <Fold title="Details" count={rows(i).length}>
              <dl className="divide-y divide-line-light">
                {rows(i).map(([l, v]) => (
                  <div
                    key={l}
                    className="grid gap-0.5 px-4 py-3 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4"
                  >
                    <dt className="text-sm font-medium text-muted-ink">{l}</dt>
                    <dd className="min-w-0 break-words text-ink">{v}</dd>
                  </div>
                ))}
              </dl>
            </Fold>
            <History i={i} all={src.all} />
          </div>
          <div className="min-w-0 space-y-3">
            {lower}
            {manage}
          </div>
        </div>
      )}
      <Sheet
        open={pricing}
        onClose={() => setPricing(false)}
        title="Mark complete"
        description="Nothing is sent to the customer."
      >
        {pricing && i.kind === "quote" && (
          <PriceStep
            jobRef={i.id}
            expected={oq.view?.quote?.finalCents ?? oq.view?.website?.totalCents ?? null}
            onSave={async (amount, friendId) => {
              const completion = {
                service: i.completion?.service || i.service || "",
                amount,
                completedOn: i.completion?.completedOn || todayInGeorgia(),
                notes: i.completion?.notes ?? "",
              };
              // The demonstration keeps completion details separately from the status. They are saved first, so
              // the "Completed service" section opens already filled in.
              if (DEMO_MODE) await actions.setCompletion(i.id, completion);
              await actions.update(i.id, { status: "completed", completion });
              if (friendId) await applyReward(i.id, friendId);
              setCompletionOpen(true);
              setPricing(false);
            }}
          />
        )}
      </Sheet>
      <Sheet
        open={statusOpen}
        onClose={() => setStatusOpen(false)}
        title="Change status"
        description="Nothing is sent to the customer."
      >
        <div className="space-y-2" role="group" aria-label="Status">
          {STATUS_ORDER.map((st) => {
            const current = i.status === st;
            const rule = isQuote
              ? statusRule(st, i.status, sched, oq.view?.quote?.status === "communicated")
              : { kind: "plain" as const };
            const blocked = rule.kind === "blocked";
            return (
              <div key={st}>
                <button
                  type="button"
                  id={`status-${st}`}
                  aria-pressed={current}
                  disabled={blocked}
                  onClick={() => {
                    setStatusOpen(false);
                    if (current) return;
                    // Choosing a status that means "there is an appointment" or "the job is done" opens the
                    // workflow that makes it true, instead of only changing a label.
                    if (rule.kind === "arrange") return arrange(oq.view?.quote ?? null);
                    // Quote provided needs the price that was given (also covers a quote given by phone).
                    if (rule.kind === "record-quote") return setRecording(true);
                    if (rule.kind === "complete" && upcoming[0])
                      return flow.openComplete(upcoming[0]);
                    // A completed customer job needs its price first.
                    if (st === "completed" && isQuote && i.completion?.amountCents == null)
                      return setPricing(true);
                    actions.setStatus(i.id, st);
                    if (st === "completed") setCompletionOpen(true);
                  }}
                  className={`flex min-h-12 w-full items-center justify-between rounded-md border-2 px-3 text-left font-semibold disabled:opacity-60 ${current ? "border-teal-deep bg-teal-deep text-white" : "border-line-light bg-white text-ink"}`}
                >
                  {STATUS_LABELS[st]}
                  {current && <span className="text-xs font-medium">Current</span>}
                </button>
                {!current && rule.hint && (
                  <p
                    className="mt-1 text-sm text-slate"
                    data-testid={`status-hint-${st}`}
                    {...(blocked ? { "data-blocked": "true" } : {})}
                  >
                    {rule.hint}
                  </p>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-sm text-muted-ink" data-testid="status-help">
          Completed: the service was done. Closed: ended without a completed service (declined, no
          reply).
        </p>
      </Sheet>
      {i.kind === "quote" && (
        <Sheet
          open={recording}
          onClose={() => setRecording(false)}
          title="Record the price you gave"
          description="Marks this customer Price given. Nothing is sent."
        >
          <RecordGivenQuote i={i} onDone={() => setRecording(false)} />
        </Sheet>
      )}
      {i.kind === "quote" && (
        <Sheet
          open={preparing}
          onClose={() => setPreparing(false)}
          title="Your price for this customer"
          description="Nothing is sent from here. You send the message yourself."
        >
          <PrepareQuote
            i={i}
            onArrange={(q) => {
              setPreparing(false);
              arrange(q);
            }}
          />
        </Sheet>
      )}
      {flow.node}
    </div>
  );
}
