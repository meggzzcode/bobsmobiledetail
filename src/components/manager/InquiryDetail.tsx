import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, Mail, MessageSquare, Phone, Trash2 } from "lucide-react";
import { markRead } from "@/features/manager/store";
import { useInquiry, useInquiryActions } from "@/features/manager/source";
import { DEMO_MODE } from "@/config/demo";
import {
  STATUS_LABELS,
  STATUS_ORDER,
  type Inquiry,
  type InquiryStatus,
} from "@/features/manager/types";
import { KindTag, LoadGate, StatusBadge, formatWhen, inquiryTitle } from "@/components/manager/ui";
import { ContactAction } from "@/components/site/contact";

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
          ["Recurring service interest", i.recurring ? "Yes" : "No"],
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
          ["Notes", i.notes],
        ];
  return base.filter(([, v]) => v.trim());
}

export function InquiryDetail({ id }: { id: string }) {
  const src = useInquiry(id);
  const i = src.inquiry;
  const actions = useInquiryActions();
  const [draft, setDraft] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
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
        <p className="text-slate/80">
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

  const who = i.kind === "quote" ? i.name : i.name;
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
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <KindTag kind={i.kind} />
          <StatusBadge status={i.status} />
        </div>
        <h1 className="mt-2 font-display text-[2.1rem] font-extrabold leading-none text-ink">
          {inquiryTitle(i)}
        </h1>
        <p className="mt-2 text-sm text-slate/70">
          Received {formatWhen(i.receivedAt)}
          {i.origin === "website-demo" &&
            " · sent from the website demo with fictional contact details"}
        </p>
      </div>

      <div>
        <p className="text-sm text-slate/70">
          {i.phone} · <span className="break-all">{i.email}</span>
        </p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <ContactAction kind="call" target={{ name: who, value: i.phone }} className={action}>
            <Phone className="size-5 text-teal" aria-hidden="true" />
            Call
          </ContactAction>
          <ContactAction kind="text" target={{ name: who, value: i.phone }} className={action}>
            <MessageSquare className="size-5 text-teal" aria-hidden="true" />
            Text
          </ContactAction>
          <ContactAction kind="email" target={{ name: who, value: i.email }} className={action}>
            <Mail className="size-5 text-teal" aria-hidden="true" />
            Email
          </ContactAction>
        </div>
      </div>

      {i.kind === "quote" && (i.preferredDate || i.preferredTime) && (
        <p className="rounded-md border-l-4 border-teal bg-white p-4 text-sm text-ink">
          The customer's preferred time is a request only. Nothing is booked until you and the
          customer agree.
        </p>
      )}

      <dl className="divide-y divide-line-light rounded-lg border border-line-light bg-white">
        {rows(i).map(([l, v]) => (
          <div
            key={l}
            className="grid gap-0.5 px-4 py-3 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4"
          >
            <dt className="text-sm font-medium text-slate/70">{l}</dt>
            <dd className="min-w-0 break-words text-ink">{v}</dd>
          </div>
        ))}
      </dl>

      <fieldset className="space-y-2">
        <legend className="font-display text-[1.5rem] font-bold text-ink">Status</legend>
        <div className="grid grid-cols-2 gap-2">
          {STATUS_ORDER.map((s) => (
            <label
              key={s}
              className={`flex min-h-12 cursor-pointer items-center justify-center rounded-md border-2 px-2 text-center text-sm font-semibold has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-teal ${i.status === s ? "border-ink bg-ink text-white" : "border-line-light bg-white text-ink"}`}
            >
              <input
                id={`status-${s}`}
                type="radio"
                name="status"
                value={s}
                checked={i.status === s}
                onChange={() => actions.setStatus(i.id, s as InquiryStatus)}
                className="sr-only"
              />
              {STATUS_LABELS[s]}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-2">
        <label htmlFor="note" className="font-display text-[1.5rem] font-bold text-ink">
          Private notes
        </label>
        <p id="note-hint" className="text-sm text-slate/70">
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
          className="block w-full rounded-md border-2 border-line-light bg-white p-3 text-base text-ink focus:border-ink"
        />
      </div>

      {!DEMO_MODE && (
        <div className="space-y-3 border-t border-line-light pt-6">
          <p role="status" aria-live="polite" className="min-h-5 text-sm text-slate/70">
            {actions.saving ? "Saving…" : ""}
          </p>
          {actions.failed && (
            <p role="alert" className="font-semibold text-destructive">
              That change was not saved. Check your connection and try again.
            </p>
          )}
          {confirmDelete ? (
            <div className="rounded-lg border-2 border-destructive bg-white p-4">
              <p className="font-semibold text-ink">
                Permanently delete this inquiry? This cannot be undone.
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  className="min-h-12 rounded-md bg-destructive px-5 font-semibold text-white"
                  onClick={async () => {
                    try {
                      await actions.remove(i.id);
                      window.location.assign("/manager/inquiries/");
                    } catch {
                      setConfirmDelete(false);
                    }
                  }}
                >
                  Yes, delete it
                </button>
                <button
                  type="button"
                  className="min-h-12 rounded-md border-2 border-line-light px-5 font-semibold text-ink"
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
              className="inline-flex min-h-12 items-center gap-2 rounded-md border-2 border-line-light px-4 font-semibold text-slate"
            >
              <Trash2 className="size-4" aria-hidden="true" /> Delete this inquiry
            </button>
          )}
        </div>
      )}
    </div>
  );
}
