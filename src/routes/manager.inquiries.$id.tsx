import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { ArrowLeft, Mail, MessageSquare, Phone } from "lucide-react";
import { markRead, setNote, setStatus, useManager } from "@/features/manager/store";
import {
  STATUS_LABELS,
  STATUS_ORDER,
  type Inquiry,
  type InquiryStatus,
} from "@/features/manager/types";
import {
  KindTag,
  StatusBadge,
  formatWhen,
  inquiryTitle,
  managerHead,
} from "@/components/manager/ui";
import { ContactAction } from "@/components/site/contact";

export const Route = createFileRoute("/manager/inquiries/$id")({
  head: () => managerHead("Inquiry details"),
  component: InquiryDetail,
});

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

function InquiryDetail() {
  const { id } = Route.useParams();
  const i = useManager((s) => s.inquiries.find((x) => x.id === id));
  useEffect(() => {
    if (i) markRead(i.id);
  }, [i?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!i) {
    return (
      <div className="space-y-4 rounded-lg border border-dashed border-line-light bg-white p-8 text-center">
        <p className="font-display text-3xl font-bold text-ink">This inquiry isn't available.</p>
        <p className="text-slate/80">
          Demo inquiries from the website last only until the page is reloaded.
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
    <div className="space-y-7">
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
        <h1 className="mt-2 font-display text-[2.4rem] font-extrabold leading-none text-ink">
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

      <div className="space-y-2">
        <label htmlFor="status" className="font-display text-[1.5rem] font-bold text-ink">
          Status
        </label>
        <select
          id="status"
          value={i.status}
          onChange={(e) => setStatus(i.id, e.target.value as InquiryStatus)}
          className="block min-h-12 w-full rounded-md border-2 border-line-light bg-white px-3 text-base text-ink focus:border-ink"
        >
          {STATUS_ORDER.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-2">
        <label htmlFor="note" className="font-display text-[1.5rem] font-bold text-ink">
          Private notes
        </label>
        <p id="note-hint" className="text-sm text-slate/70">
          Only you see these. In this demo they last until the page is reloaded.
        </p>
        <textarea
          id="note"
          aria-describedby="note-hint"
          value={i.note}
          onChange={(e) => setNote(i.id, e.target.value)}
          rows={4}
          maxLength={1000}
          className="block w-full rounded-md border-2 border-line-light bg-white p-3 text-base text-ink focus:border-ink"
        />
      </div>
    </div>
  );
}
