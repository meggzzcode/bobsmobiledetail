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
    const rows: [string, string][] = [
      ["Reference", data.reference],
      ["Vehicle", data.vehicle],
      ["Service", data.service],
      ["Location", data.location],
      ...(data.extras.length ? ([["Extras", data.extras.join(", ")]] as [string, string][]) : []),
      ["Travel", data.travelStatus],
      ["Contact by", CONTACT_LABELS[data.contact]],
    ];
    return (
      <div className="mx-auto max-w-2xl" data-testid="quote-success">
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid size-12 place-items-center rounded-full border-2 border-teal-deep text-teal-deep">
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
        <h2 ref={headingRef} tabIndex={-1} className="h-section mt-5 text-ink outline-none">
          Thanks, {data.firstName}!
        </h2>
        <p className="mt-3 text-lg text-slate" role="status">
          {data.demo
            ? "This is a demonstration, so your request was not actually sent. On the live website, Bob will be in touch to discuss your detail."
            : "Your quote request has been received. Bob will be in touch to discuss your detail."}
        </p>

        <dl className="mt-6 divide-y divide-line-light rounded-md border border-line-light bg-white px-4 text-[0.95rem]">
          {rows.map(([l, v]) => (
            <div key={l} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 py-2.5">
              <dt className="text-muted-ink">{l}</dt>
              <dd className="min-w-0 break-words font-semibold text-ink">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 rounded-md border border-line-light bg-white p-4">
          <p className="font-semibold text-ink">Estimate</p>
          <EstimateLines display={data.display} />
        </div>

        <section aria-labelledby="next-h" className="mt-8">
          <h3 id="next-h" className="font-display text-2xl font-bold text-ink">
            What happens next
          </h3>
          <ol className="mt-3 space-y-3">
            {NEXT.map((t, i) => (
              <li key={t} className="flex items-start gap-3 text-ink">
                <span
                  aria-hidden="true"
                  className="grid size-7 shrink-0 place-items-center rounded-full bg-teal-deep text-sm font-semibold text-white"
                >
                  {i + 1}
                </span>
                <span className="pt-0.5">{t}</span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-sm text-muted-ink">
            Nothing is booked until you and Bob have agreed on a time.
          </p>
        </section>

        <section
          aria-labelledby="photos-h"
          className="mt-8 rounded-md border border-line-light bg-stone p-4"
        >
          <h3
            id="photos-h"
            className="flex items-center gap-2 font-display text-xl font-bold text-ink"
          >
            <Camera className="size-5 text-teal-deep" aria-hidden="true" /> Photos help (optional)
          </h3>
          <p className="mt-1 text-slate">
            If you'd like, text Bob a few photos of the vehicle. The message below is ready to send.
          </p>
          <p
            className="mt-2 rounded border border-line-light bg-white p-3 text-sm text-ink"
            data-testid="photo-message"
          >
            {message}
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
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
          <p className="mt-2 min-h-5 text-sm text-slate" role="status">
            {copied === "yes"
              ? "Message copied."
              : copied === "no"
                ? "Copying isn't available here. Select the message above and copy it."
                : ""}
          </p>
        </section>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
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
