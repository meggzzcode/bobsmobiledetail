import { useEffect, useState } from "react";
import { DEMO_MODE } from "@/config/demo";
import { getMember, saveMember } from "@/features/members";
import { formatLocalDateLong } from "@/features/scheduling";
import { OFFERED_PLANS, type MemberDto } from "@/shared/plans";
import { smsHref } from "@/shared/phone";

/** The text Bob sends after confirming: time, visits left and the customer's own plan link. */
export function confirmationText(name: string, m: MemberDto, origin: string) {
  const first = name.split(" ")[0] || "there";
  const when = m.next
    ? `you're confirmed for ${formatLocalDateLong(m.next.date)} at ${m.next.time}.`
    : "here is your plan.";
  const left = m.paused
    ? ""
    : ` You have ${m.visitsLeft} of ${m.visitsPerMonth} visits left this month.`;
  return `Hi ${first}, ${when}${left} Your plan: ${origin}/my-plan/#k=${m.token}`;
}

const button =
  "inline-flex min-h-12 items-center justify-center rounded-md px-4 text-sm font-semibold";
const quiet =
  "inline-flex min-h-11 items-center text-sm font-semibold text-slate underline underline-offset-4";

export function MemberCard({
  id,
  name,
  phone,
  stamp,
}: {
  id: string;
  name: string;
  phone: string;
  /** Changes when this customer's appointments change, so the visit count and next visit are re-read. */
  stamp: string;
}) {
  const [member, setMember] = useState<MemberDto | null | undefined>(undefined);
  const [failed, setFailed] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (DEMO_MODE) return;
    getMember(id).then(setMember, (e: Error) => setFailed(e.message));
  }, [id, stamp]);
  if (DEMO_MODE) return null;
  // Plans switched off: nothing to offer. Someone already on a plan still shows, and can be ended.
  if (!OFFERED_PLANS.length && !member && !failed) return null;
  const save = (update: Parameters<typeof saveMember>[1]) => {
    setFailed("");
    saveMember(id, update).then(setMember, (e: Error) => setFailed(e.message));
  };

  const text = member ? confirmationText(name, member, window.location.origin) : "";
  const sms = smsHref(phone);

  return (
    <section
      data-testid="member-card"
      aria-label="Membership"
      className="space-y-3 rounded-lg border border-line-light bg-white p-3.5"
    >
      {failed && (
        <p role="alert" className="text-sm font-semibold text-destructive">
          {failed}
        </p>
      )}
      {member === null && OFFERED_PLANS.length > 0 && (
        <label className="block text-sm font-semibold text-ink">
          Add to a membership plan
          <select
            value=""
            onChange={(e) => e.target.value && save({ planId: e.target.value })}
            className="mt-1.5 block min-h-12 w-full rounded-md border border-input bg-white px-3 text-base font-normal"
          >
            <option value="">Choose a plan…</option>
            {OFFERED_PLANS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {member && (
        <>
          <div className="flex items-baseline justify-between gap-3">
            <p className="font-semibold text-ink">{member.plan}</p>
            <p className="shrink-0 font-bold text-ink">
              {member.paused
                ? "Paused"
                : `${member.visitsLeft} of ${member.visitsPerMonth} visits left`}
            </p>
          </div>
          <p className="text-sm text-muted-ink">
            {member.next
              ? `Next visit: ${formatLocalDateLong(member.next.date)}, ${member.next.time}`
              : "No visit scheduled. Use Arrange appointment."}
          </p>
          <p className="rounded-md bg-stone p-3 text-sm break-words text-ink">{text}</p>
          <div className="grid grid-cols-2 gap-2">
            {sms && (
              <a
                href={`${sms}?&body=${encodeURIComponent(text)}`}
                className={`${button} bg-teal-deep text-white`}
              >
                Send this text
              </a>
            )}
            <button
              type="button"
              className={`${button} border border-input text-ink`}
              onClick={() => {
                void navigator.clipboard?.writeText(text).then(() => setCopied(true));
              }}
            >
              {copied ? "Copied" : "Copy message"}
            </button>
          </div>
          <div className="flex flex-wrap gap-x-5">
            <button
              type="button"
              className={quiet}
              onClick={() => save({ paused: !member.paused })}
            >
              {member.paused ? "Restart plan" : "Pause plan"}
            </button>
            <a
              href={`/my-plan/#k=${member.token}`}
              target="_blank"
              rel="noreferrer"
              className={quiet}
            >
              See their page
            </a>
            <button type="button" className={quiet} onClick={() => save(null)}>
              End plan
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** Right after an appointment is saved: a member's confirmation text, ready to send in one tap. */
export function MemberConfirmText({
  inquiryId,
  name,
  phone,
  date,
  time,
}: {
  inquiryId: string;
  name: string;
  phone: string;
  date: string;
  time: string;
}) {
  const [member, setMember] = useState<MemberDto | null>(null);
  useEffect(() => {
    if (!DEMO_MODE) getMember(inquiryId).then(setMember, () => setMember(null));
  }, [inquiryId]);
  const sms = smsHref(phone);
  if (!member || !sms) return null;
  const text = confirmationText(name, { ...member, next: { date, time } }, window.location.origin);
  return (
    <a
      data-testid="member-confirm-text"
      href={`${sms}?&body=${encodeURIComponent(text)}`}
      className={`${button} w-full bg-teal-deep text-white`}
    >
      Send confirmation text with their plan
    </a>
  );
}
