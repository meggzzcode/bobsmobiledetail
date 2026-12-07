import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, CalendarPlus, Mail, MessageSquare, Phone, Trash2 } from "lucide-react";
import { QuoteSections } from "@/components/manager/quote/QuoteSections";
import { PrepareQuote } from "@/components/manager/quote/PrepareQuote";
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
import {
  STATUS_LABELS,
  STATUS_ORDER,
  type Inquiry,
  type InquiryStatus,
} from "@/features/manager/types";
import {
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
import { leadSourceText } from "@/shared/csv";
import { btn } from "@/components/site/btn";
import { todayInGeorgia } from "@/shared/inquiry";
import { ContactAction } from "@/components/site/contact";
import { CustomerAppointments } from "@/components/manager/schedule/CustomerAppointments";
import { prefillFromInquiry } from "@/components/manager/schedule/agenda";
import { useAppointmentFlow } from "@/components/manager/schedule/flow";

function rows(i: Inquiry): [string, string][] {
  const base: [string, string][] =
    i.kind === "quote"
      ? [
          ["Vehicle type", i.vehicle],
          ["Make and model", i.makeModel],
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

/** Optional "what was actually done" record, shown only once an inquiry is Completed. */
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
        <span>Service details (optional)</span>
        <span className="text-sm font-normal text-muted-ink">{summary || "Not recorded"}</span>
      </summary>
      <form
        className="space-y-4 border-t border-line-light p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = parseCompletionForm(form);
          if (!r.ok) return setError(r.error);
          setError("");
          try {
            await save(r);
            setSaved(true);
          } catch {
            setError("That was not saved. Check your connection and try again.");
          }
        }}
      >
        <p className="text-sm text-muted-ink">
          Only you see this. It doesn't change the customer's original request.
        </p>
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
              Amount charged ($)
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
    <section aria-labelledby="history-h" className="space-y-3">
      <h2 id="history-h" className="font-display text-[1.5rem] font-bold text-ink">
        {i.kind === "partnership" ? "Possible matches" : "Possible returning customer"}
      </h2>
      <p className="text-sm text-muted-ink">
        {i.kind === "partnership"
          ? "Same phone, email or exact organization name. It could be the same group, or a different one with the same name. This is a guess, not proof, and nothing is merged."
          : "Same phone or email — may be the same customer. This is a guess, not proof."}
      </p>
      <ul className="space-y-2">
        {h.matches.map((m) => (
          <HistoryItem key={m.inquiry.id} m={m} />
        ))}
      </ul>
    </section>
  );
}

export function InquiryDetail({ id }: { id: string }) {
  const src = useInquiry(id);
  const i = src.inquiry;
  const actions = useInquiryActions();
  const [draft, setDraft] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [completionOpen, setCompletionOpen] = useState(false);
  const navigate = useNavigate();
  const flow = useAppointmentFlow();
  const [preparing, setPreparing] = useState(false);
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
            agreedNote: `From the quote you gave the customer (${quoteMoney(told)}).`,
          }
        : q && q.finalCents !== null
          ? { draftQuoteCents: q.finalCents }
          : {}),
    });
  }
  const action =
    "flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg bg-ink text-sm font-semibold text-white hover:bg-surface";
  return (
    <div className="space-y-6">
      <Link
        to="/manager/inquiries"
        className="inline-flex min-h-11 items-center gap-2 font-semibold text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> All inquiries
      </Link>
      {i.kind === "quote" ? (
        <QuoteSections
          i={i}
          quote={oq.view?.quote}
          onPrepare={() => setPreparing(true)}
          onArrange={() => arrange(oq.view?.quote ?? null)}
        >
          <CustomerAppointments
            inquiryId={i.id}
            onView={flow.openView}
            onComplete={flow.openComplete}
          />
        </QuoteSections>
      ) : (
        <>
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <KindTag kind={i.kind} />
              <OriginChip i={i} />
              <StatusBadge status={i.status} />
              <StageBadge i={i} />
            </div>
            <h1 className="mt-2 font-display text-[2.1rem] font-bold leading-none text-ink">
              {inquiryTitle(i)}
            </h1>
            <p className="mt-2 text-sm text-muted-ink">
              {i.addedBy === "manual" ? "Added by you" : "Received"} {formatWhen(i.receivedAt)}
              {i.origin === "website-demo" &&
                " · sent from the website demo with fictional contact details"}
            </p>
          </div>

          {(i.phone || i.email) && (
            <div>
              <p className="text-sm text-muted-ink">
                {[i.phone, i.email].filter(Boolean).map((v, n) => (
                  <span key={v} className="break-all">
                    {n > 0 && " · "}
                    {v}
                  </span>
                ))}
              </p>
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
        </>
      )}

      {/* Desktop: details and status on the left, follow-up / partnership / notes on the right.
          On phones the two stacks simply follow each other in the same order as before. */}
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start lg:gap-8">
        <div className="min-w-0 space-y-6">
          <dl
            className={`divide-y divide-line-light rounded-lg border border-line-light bg-white ${i.kind === "quote" ? "hidden" : ""}`}
          >
            {(i.kind === "quote" ? [] : rows(i)).map(([l, v]) => (
              <div
                key={l}
                className="grid gap-0.5 px-4 py-3 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4"
              >
                <dt className="text-sm font-medium text-muted-ink">{l}</dt>
                <dd className="min-w-0 break-words text-ink">{v}</dd>
              </div>
            ))}
          </dl>

          <History i={i} all={src.all} />

          <fieldset className="space-y-2">
            <legend className="font-display text-[1.5rem] font-bold text-ink">Status</legend>
            <div className="grid grid-cols-2 gap-2">
              {STATUS_ORDER.map((s) => (
                <label
                  key={s}
                  className={`flex min-h-12 cursor-pointer items-center justify-center rounded-md border-2 px-2 text-center text-sm font-semibold has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-teal ${i.status === s ? "border-teal-deep bg-teal-deep text-white" : "border-line-light bg-white text-ink"}`}
                >
                  <input
                    id={`status-${s}`}
                    type="radio"
                    name="status"
                    value={s}
                    checked={i.status === s}
                    onChange={() => {
                      actions.setStatus(i.id, s as InquiryStatus);
                      if (s === "completed") setCompletionOpen(true);
                    }}
                    className="sr-only"
                  />
                  {STATUS_LABELS[s]}
                </label>
              ))}
            </div>
            <p className="text-sm text-muted-ink" data-testid="status-help">
              {i.status === "completed"
                ? "Completed: the service was done. Add the service details below if you like."
                : i.status === "closed"
                  ? "Closed: ended without a completed service (for example declined or no reply)."
                  : "Choose Completed once the service is done, or Closed if it ended without one."}
            </p>
            {i.status === "completed" && (
              <CompletionSection
                key={i.id}
                i={i}
                open={completionOpen}
                setOpen={setCompletionOpen}
                save={async (r) => actions.setCompletion(i.id, r.value)}
              />
            )}
          </fieldset>
        </div>
        <div className="min-w-0 space-y-6">
          <FollowUpEditor i={i} />
          {i.kind === "partnership" ? <PartnerPanel i={i} /> : <ReferredBy i={i} />}

          <div className="space-y-2">
            <label htmlFor="note" className="font-display text-[1.5rem] font-bold text-ink">
              Private notes
            </label>
            <p id="note-hint" className="text-sm text-muted-ink">
              {DEMO_MODE
                ? "Only you see these. In this demo they last until the page is reloaded."
                : "Only you see these. Saved when you tap outside the box."}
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
                if (!DEMO_MODE && draft !== null && draft !== i.note) actions.setNote(i.id, draft);
                setDraft(null);
              }}
              rows={4}
              maxLength={1000}
              className="block w-full rounded-md border border-input bg-white p-3 text-base text-ink focus:border-teal-deep"
            />
          </div>
        </div>
      </div>

      <div className="space-y-3 border-t border-line-light pt-6">
        {!DEMO_MODE && (
          <>
            <p role="status" aria-live="polite" className="min-h-5 text-sm text-muted-ink">
              {actions.saving ? "Saving…" : ""}
            </p>
            {actions.failed && (
              <p role="alert" className="font-semibold text-destructive">
                That change was not saved. Check your connection and try again.
              </p>
            )}
          </>
        )}
        {confirmDelete ? (
          <div className="rounded-lg border-2 border-destructive bg-white p-4">
            <p className="font-semibold text-ink">
              Permanently delete this inquiry?{" "}
              {DEMO_MODE
                ? "In this demo it comes back when the page is reloaded."
                : "This cannot be undone."}
            </p>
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
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="inline-flex min-h-12 items-center gap-2 rounded-md border border-input px-4 font-semibold text-slate"
          >
            <Trash2 className="size-4" aria-hidden="true" /> Delete this inquiry
          </button>
        )}
      </div>
      {i.kind === "quote" && (
        <Sheet
          open={preparing}
          onClose={() => setPreparing(false)}
          title="Prepare quote"
          description="Your own quote for this customer. Nothing is sent from here."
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
