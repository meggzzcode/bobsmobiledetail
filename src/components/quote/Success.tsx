import { forwardRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Camera, Check, Copy } from "lucide-react";
import { STAGING } from "@/config/demo";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { ContactAction } from "@/components/site/contact";
import { CONTACT_LABELS, photoMessage, type EstimateDisplay } from "@/features/quote/flow";
import type { ContactPreference } from "@/shared/inquiry";
import { EstimateLines, SpeakToBob } from "./Estimate";

export interface SuccessData {
  firstName: string;
  reference: string;
  /** True in the demonstration build: nothing was sent anywhere. */
  demo: boolean;
  vehicle: string;
  service: string;
  location: string;
  extras: string[];
  travelStatus: string;
  contact: ContactPreference;
  display: EstimateDisplay;
  inquiryId?: string | null;
}

const NEXT = [
  "Bob reviews your request and contacts you.",
  "You agree on the service and the final price.",
  "You arrange a convenient appointment together.",
];

export const Success = forwardRef<HTMLHeadingElement, { data: SuccessData; onNew: () => void }>(
  function Success({ data, onNew }, headingRef) {
    const [copied, setCopied] = useState<"idle" | "yes" | "no">("idle");
    const message = photoMessage(data.reference);
    async function copy() {
      try {
        await navigator.clipboard.writeText(message);
        setCopied("yes");
      } catch {
        setCopied("no");
      }
    }
    const [showMsg, setShowMsg] = useState(false);
    return (
      <div className="mx-auto max-w-2xl" data-testid="quote-success">
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid size-11 place-items-center rounded-full border-2 border-teal-deep text-teal-deep">
            <Check className="size-6" aria-hidden="true" />
          </span>
          {data.demo ? (
            <span className="rounded-full border border-dashed border-input px-3 py-1 text-sm font-semibold text-slate">
              Demonstration · nothing was sent
            </span>
          ) : STAGING ? (
            <span className="rounded-full border border-dashed border-input px-3 py-1 text-sm font-semibold text-slate">
              Staging test · use fictional details only
            </span>
          ) : null}
        </div>
        <h2 ref={headingRef} tabIndex={-1} className="h-section mt-4 text-ink outline-none">
          Thanks, {data.firstName}!
        </h2>
        <p className="mt-2 text-lg text-slate" role="status">
          {data.demo
            ? "This is a demonstration, so your request was not actually sent. On the live website, Bob will be in touch to discuss your detail."
            : "Your quote request has been received. Bob will be in touch to discuss your detail."}
        </p>

        <p
          className="mt-4 rounded-md border border-line-light bg-white px-4 py-3"
          data-testid="success-reference"
        >
          <span className="block text-sm text-muted-ink">Your reference</span>
          <span className="block font-display text-2xl font-bold tracking-wide text-ink">
            {data.reference}
          </span>
        </p>

        <section
          aria-label="Your request"
          className="mt-3 rounded-md border border-line-light bg-white p-4"
          data-testid="success-summary"
        >
          <p className="font-semibold text-ink">
            {data.service}
            <span className="font-normal text-slate"> · {data.vehicle}</span>
          </p>
          {data.extras.length > 0 && (
            <p className="text-sm text-slate">Extras: {data.extras.join(", ")}</p>
          )}
          <p className="text-sm text-slate">
            {data.location} · travel {data.travelStatus.toLowerCase()} · contact by{" "}
            {CONTACT_LABELS[data.contact].toLowerCase()}
          </p>
          <div className="mt-2 border-t border-line-light pt-2">
            <EstimateLines display={data.display} />
          </div>
        </section>

        <section aria-labelledby="next-h" className="mt-6">
          <h3 id="next-h" className="font-display text-xl font-bold text-ink">
            What happens next
          </h3>
          <ol className="mt-2 space-y-2">
            {NEXT.map((t, i) => (
              <li key={t} className="flex items-start gap-3 text-ink">
                <span
                  aria-hidden="true"
                  className="grid size-6 shrink-0 place-items-center rounded-full bg-teal-deep text-sm font-semibold text-white"
                >
                  {i + 1}
                </span>
                <span>{t}</span>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-sm text-muted-ink">
            Nothing is booked until you and Bob have agreed on a time.
          </p>
        </section>

        <section
          aria-labelledby="photos-h"
          className="mt-6 rounded-md border border-line-light bg-stone p-3.5"
        >
          <h3 id="photos-h" className="flex items-center gap-2 font-semibold text-ink">
            <Camera className="size-5 text-teal-deep" aria-hidden="true" /> Photos help (optional)
          </h3>
          <p className="mt-1 text-sm text-slate">
            Text Bob a few photos of the vehicle, with your reference in the message. Bob has not
            received any photos yet.
          </p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <ContactAction
              kind="text"
              body={message}
              className={btn({ variant: "primary" })}
              ariaLabel="Text Bob photos"
            >
              Text Bob photos
            </ContactAction>
            <button type="button" onClick={copy} className={btn({ variant: "outlineLight" })}>
              <Copy className="size-4" aria-hidden="true" /> Copy message
            </button>
          </div>
          <button
            type="button"
            aria-expanded={showMsg}
            aria-controls="photo-msg"
            onClick={() => setShowMsg((v) => !v)}
            className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-teal-deep underline underline-offset-4"
          >
            {showMsg ? "Hide message" : "Show message"}
          </button>
          {showMsg && (
            <p
              id="photo-msg"
              className="rounded border border-line-light bg-white p-3 text-sm text-ink"
              data-testid="photo-message"
            >
              {message}
            </p>
          )}
          <p className="min-h-5 text-sm text-slate" role="status">
            {copied === "yes"
              ? "Message copied."
              : copied === "no"
                ? "Copying isn't available here. Show the message, select it and copy it."
                : ""}
          </p>
        </section>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Link to="/" className={btn({ variant: "primary", size: "lg" })}>
            Return home <Arrow />
          </Link>
          <button
            type="button"
            onClick={onNew}
            className={btn({ variant: "outlineLight", size: "lg" })}
          >
            Start a new request
          </button>
        </div>
        {data.demo && data.inquiryId && (
          <p className="mt-6 rounded-md border border-dashed border-input p-4 text-sm text-slate">
            Demonstration:{" "}
            <Link
              to="/manager/inquiries/$id"
              params={{ id: data.inquiryId }}
              className="font-semibold text-teal-deep underline underline-offset-4"
            >
              see how Bob receives this request
            </Link>{" "}
            in his Business Manager (shown with fictional contact details).
          </p>
        )}
        <SpeakToBob className="mt-6" />
      </div>
    );
  },
);
