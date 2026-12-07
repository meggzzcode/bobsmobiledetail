import { useEffect, useRef, useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import { btn } from "@/components/site/btn";
import { formatLocalDateLong, formatTimeRange } from "@/features/scheduling";
import type { AppointmentStatus } from "@/shared/scheduling-types";
import { CallBob, Facts } from "./parts";
import { deadlineShort, formatDuration, formatMoney, statusHref } from "./lib";

export interface ResultView {
  ref: string;
  status: AppointmentStatus;
  token: string;
  communityName: string;
  communityHref: string;
  localDate: string;
  startAt: string;
  endAt: string;
  serviceName: string;
  priceCents: number;
  durationMin: number;
  deadlineAt: string;
  contactPhone: string;
}

/** Copy to clipboard; falls back to selecting the visible field so people can copy by hand. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Shown only after the request is durably stored. Says "received" for a request and "confirmed" only when
 * the returned status is confirmed. The private status link is the only way to see the outcome; the
 * reference alone grants no access.
 */
export default function ResultPanel({ r }: { r: ResultView }) {
  const head = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState<"" | "copied" | "manual">("");
  const confirmed = r.status === "confirmed";
  const link = statusHref(r.token, typeof window === "undefined" ? "" : window.location.origin);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  useEffect(() => {
    head.current?.scrollIntoView?.({ block: "start" });
    head.current?.focus({ preventScroll: true });
  }, []);

  async function copy() {
    if (await copyText(link)) setCopied("copied");
    else {
      field.current?.select();
      setCopied("manual");
    }
  }

  return (
    <div data-testid="request-result" className="space-y-6">
      <div className="on-dark rounded-md bg-ink p-6 text-white sm:p-8">
        <p className="eyebrow text-teal">{confirmed ? "Confirmed" : "Provisional request"}</p>
        <h2
          ref={head}
          tabIndex={-1}
          className="h-section mt-3 text-white outline-none"
          data-testid="result-heading"
        >
          {confirmed ? "Your appointment is confirmed." : "Your request is received."}
        </h2>
        <p className="mt-3 text-lg text-mist">
          {confirmed
            ? "This visit is going ahead, and your time is reserved."
            : `Your time is held provisionally. It is not a confirmed appointment yet. Decision by ${deadlineShort(r.deadlineAt)}.`}
        </p>
        <p className="mt-4 text-sm text-mist">
          Reference{" "}
          <span className="font-display text-2xl font-bold text-white" data-testid="result-ref">
            {r.ref}
          </span>
        </p>
      </div>

      <div className="rounded-md border border-line-light bg-white p-5 sm:p-6">
        <Facts
          items={[
            ["Community", r.communityName],
            ["Date", formatLocalDateLong(r.localDate)],
            ["Requested time", formatTimeRange(r.startAt, r.endAt)],
            ["Service", `${r.serviceName} · about ${formatDuration(r.durationMin)}`],
            ["Price", formatMoney(r.priceCents)],
            ["Status", confirmed ? "Confirmed" : "Provisional"],
            ...(confirmed
              ? []
              : ([["Decision by", deadlineShort(r.deadlineAt)]] as [string, string][])),
          ]}
        />
      </div>

      <div className="rounded-md border border-line-light bg-stone p-5 sm:p-6">
        <h3 className="font-display text-[1.65rem] leading-none font-bold text-ink">
          Your private status link
        </h3>
        <p className="mt-3 text-slate" data-testid="status-link-guidance">
          {confirmed
            ? "Save this link to check your appointment any time."
            : "Save this link to check whether your appointment is confirmed."}{" "}
          Keep it private—it gives access to your appointment details.
        </p>
        <label htmlFor="status-link" className="mt-4 block text-sm text-muted-ink">
          Private status link
        </label>
        <input
          id="status-link"
          ref={field}
          readOnly
          value={link}
          onFocus={(e) => e.currentTarget.select()}
          className="mt-1 block min-h-12 w-full rounded-md border border-input bg-white px-3 text-base text-ink"
        />
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <button type="button" onClick={copy} className={btn({ variant: "primary" })}>
            {copied === "copied" ? (
              <Check className="size-4" aria-hidden="true" />
            ) : (
              <Copy className="size-4" aria-hidden="true" />
            )}
            {copied === "copied" ? "Link copied" : "Copy link"}
          </button>
          {canShare && (
            <button
              type="button"
              className={btn({ variant: "outlineLight" })}
              onClick={() =>
                void navigator
                  .share({ title: "My appointment status", url: link })
                  .catch(() => undefined)
              }
            >
              <Share2 className="size-4" aria-hidden="true" />
              Share link
            </button>
          )}
          <a href={link} className={btn({ variant: "outlineLight" })}>
            Open status page
          </a>
        </div>
        <p role="status" className="mt-2 min-h-6 text-sm text-slate">
          {copied === "copied"
            ? "Link copied."
            : copied === "manual"
              ? "Copying isn't available here. The link is selected so you can copy it yourself."
              : ""}
        </p>
      </div>

      <p className="text-slate">
        Questions or changes?{" "}
        <CallBob
          phone={r.contactPhone}
          className="font-semibold text-teal-deep underline underline-offset-4"
          label={r.contactPhone}
        />
        {" · "}
        <a
          href={r.communityHref}
          className="font-semibold text-teal-deep underline underline-offset-4"
        >
          Back to the community page
        </a>
      </p>
    </div>
  );
}
