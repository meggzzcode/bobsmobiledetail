import { useEffect, useState } from "react";
import { CalendarPlus, Check, Copy, Download } from "lucide-react";
import { btn } from "@/components/site/btn";
import {
  calendarIcs,
  formatLocalDateLong,
  formatTimeRange,
  useResidentStatus,
} from "@/features/scheduling";
import type { ResidentStatusView } from "@/shared/scheduling-types";
import {
  STATUS_TOKEN_RE,
  isNotFound,
  takeFragmentToken,
  readStoredStatusToken,
  storeStatusToken,
  clearStoredStatusToken,
  appointmentText,
  communityHref,
  deadlineShort,
  formatDuration,
  formatMoney,
} from "./lib";
import { Body, CallBob, Facts, Hero, LoadingPanel, NextSteps, Note, Unavailable } from "./parts";

const GENERIC_UNAVAILABLE = "We couldn't find that appointment.";

export default function StatusPage() {
  // undefined = not read yet, null = no (usable) token. The effect keeps a token it already read
  // (React StrictMode runs effects twice in development; the second read finds no fragment left).
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const read = () => {
      const t = takeFragmentToken();
      if (t) {
        const valid = STATUS_TOKEN_RE.test(t);
        // A new link replaces whatever this tab held, at once: until the server has accepted the new token a refresh
        // must never fall back to ANOTHER reservation's token.
        clearStoredStatusToken();
        setToken(valid ? t : null);
      } else setToken((prev) => prev ?? readStoredStatusToken()); // a refresh: the fragment is gone
    };
    read();
    // Pasting another private link into the same tab only changes the fragment.
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const q = useResidentStatus(token ?? undefined);
  useEffect(() => {
    if (token && q.isSuccess) storeStatusToken(token);
    else if (token && q.isError && isNotFound(q.error)) clearStoredStatusToken();
  }, [token, q.isSuccess, q.isError, q.error]);

  if (token === undefined || (token && q.isPending))
    return <LoadingPanel label="Checking your appointment" />;
  if (!token || q.isError || !q.data) {
    return (
      <Unavailable title={GENERIC_UNAVAILABLE} eyebrow="Your appointment">
        <p>
          This link may be incomplete, or it may no longer be available. Please use the full link
          you saved when you made your request.
        </p>
        <p>If you need help, call Bob and he will be glad to sort it out.</p>
        {q.isError && !isNotFound(q.error) && (
          <p>
            <button
              type="button"
              className={btn({ variant: "primary" })}
              onClick={() => q.refetch()}
            >
              Try again
            </button>
          </p>
        )}
      </Unavailable>
    );
  }
  return <StatusView s={q.data} />;
}

export function StatusView({ s }: { s: ResidentStatusView }) {
  const home = communityHref(s.communityId);
  const [copied, setCopied] = useState(false);
  const notGoing =
    s.status === "not_proceeding" ||
    s.visitStatus === "closed" ||
    s.visitStatus === "expired" ||
    (s.visitStatus === "canceled" && s.status !== "completed");
  const confirmed = s.status === "confirmed" && !notGoing;
  const text = appointmentText({
    ref: s.ref,
    communityName: s.communityName,
    dateLong: formatLocalDateLong(s.localDate),
    timeRange: formatTimeRange(s.startAt, s.endAt),
    durationMin: s.durationMin,
    serviceName: s.serviceName,
    priceCents: s.priceCents,
    arrival: s.arrival,
    contactPhone: s.contactPhone,
    status: "Your appointment is confirmed.",
  });

  function download(name: string, type: string, body: string) {
    const url = URL.createObjectURL(new Blob([body], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (notGoing) {
    return (
      <>
        <Hero eyebrow="Your appointment" title="This visit is not going ahead.">
          <p className="text-lead text-slate">Reference {s.ref}</p>
        </Hero>
        <Body>
          <div data-testid="status-closed" className="space-y-4">
            <Note role="status">
              <p className="text-lg font-semibold">
                {s.visitStatus === "canceled"
                  ? "This community visit has been canceled."
                  : "This proposed community visit will not be going ahead."}
              </p>
              <p className="mt-2 text-slate">
                We're sorry for the change. You're welcome to request an individual detailing
                appointment or check the community page for future dates. Nothing has been moved to
                another date for you.
              </p>
            </Note>
            <NextSteps communityHref={home} attribution={s.quoteRef ?? undefined} />
            <p className="text-slate">
              Questions?{" "}
              <CallBob
                phone={s.contactPhone}
                className="font-semibold text-teal-deep underline underline-offset-4"
                label={s.contactPhone}
              />
            </p>
          </div>
        </Body>
      </>
    );
  }

  if (s.status === "canceled" || s.status === "completed") {
    return (
      <>
        <Hero
          eyebrow="Your appointment"
          title={
            s.status === "completed"
              ? "This appointment has been completed."
              : "This appointment was canceled."
          }
        >
          <p className="text-lead text-slate">Reference {s.ref}</p>
        </Hero>
        <Body>
          <div data-testid="status-ended" className="space-y-4">
            <NextSteps communityHref={home} attribution={s.quoteRef ?? undefined} />
            <p className="text-slate">
              Questions?{" "}
              <CallBob
                phone={s.contactPhone}
                className="font-semibold text-teal-deep underline underline-offset-4"
                label={s.contactPhone}
              />
            </p>
          </div>
        </Body>
      </>
    );
  }

  return (
    <>
      <Hero
        eyebrow="Your appointment"
        title={confirmed ? "Your appointment is confirmed." : "Your request is received."}
      >
        <p className="text-lead text-slate">
          {confirmed
            ? "We're looking forward to seeing you."
            : `Your time is held provisionally. It is not a confirmed appointment yet. Decision by ${deadlineShort(s.deadlineAt)}.`}
        </p>
      </Hero>
      <Body>
        <div
          data-testid={confirmed ? "status-confirmed" : "status-requested"}
          className="space-y-6"
        >
          <div className="rounded-md border border-line-light bg-white p-5 sm:p-6">
            <Facts
              items={[
                ["Status", confirmed ? "Confirmed" : "Provisional"],
                ["Reference", s.ref],
                ["Community", s.communityName],
                ["Date", formatLocalDateLong(s.localDate)],
                [
                  confirmed ? "Start time" : "Requested time",
                  confirmed
                    ? formatTimeRange(s.startAt, s.endAt).split(" – ")[0]!
                    : formatTimeRange(s.startAt, s.endAt),
                ],
                ["Estimated duration", `About ${formatDuration(s.durationMin)}`],
                ["Service", s.serviceName],
                [confirmed ? "Agreed price" : "Published price", formatMoney(s.priceCents)],
                ...(confirmed
                  ? []
                  : ([["Decision by", deadlineShort(s.deadlineAt)]] as [string, string][])),
              ]}
            />
            {confirmed && s.arrival && (
              <p className="mt-5 text-slate">
                <span className="font-semibold text-ink">Where to park: </span>
                {s.arrival}
              </p>
            )}
          </div>

          {confirmed ? (
            <div className="rounded-md border border-line-light bg-stone p-5 sm:p-6">
              <h2 className="font-display text-[1.65rem] leading-none font-bold text-ink">
                Keep your details
              </h2>
              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <button
                  type="button"
                  className={btn({ variant: "primary" })}
                  onClick={() => download(`appointment-${s.ref}.txt`, "text/plain", text)}
                >
                  <Download className="size-4" aria-hidden="true" />
                  Save appointment details
                </button>
                <button
                  type="button"
                  className={btn({ variant: "outlineLight" })}
                  onClick={() =>
                    void navigator.clipboard.writeText(text).then(
                      () => setCopied(true),
                      () => setCopied(false),
                    )
                  }
                >
                  {copied ? (
                    <Check className="size-4" aria-hidden="true" />
                  ) : (
                    <Copy className="size-4" aria-hidden="true" />
                  )}
                  {copied ? "Details copied" : "Copy details"}
                </button>
                <button
                  type="button"
                  className={btn({ variant: "outlineLight" })}
                  onClick={() =>
                    download(
                      `appointment-${s.ref}.ics`,
                      "text/calendar",
                      calendarIcs({ kind: "resident", status: s }),
                    )
                  }
                >
                  <CalendarPlus className="size-4" aria-hidden="true" />
                  Add to my calendar
                </button>
              </div>
              <p className="mt-3 text-sm text-muted-ink">
                A calendar entry is a one-time copy of these details. It won't update if anything
                changes, so check this page for the latest.
              </p>
            </div>
          ) : (
            <Note>
              <p>
                Save this link to check whether your appointment is confirmed. Keep it private—it
                gives access to your appointment details.
              </p>
            </Note>
          )}

          <p className="text-slate">
            {confirmed ? "Need to make a change? " : "Questions? "}
            <CallBob
              phone={s.contactPhone}
              className="font-semibold text-teal-deep underline underline-offset-4"
              label={confirmed ? `Contact Bob to make changes: ${s.contactPhone}` : s.contactPhone}
            />
          </p>
        </div>
      </Body>
    </>
  );
}
