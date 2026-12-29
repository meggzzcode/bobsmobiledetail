import { forwardRef } from "react";
import { Link } from "@tanstack/react-router";
import { PRIVATE_PREVIEW, STAGING } from "@/config/demo";
import { quoteContent } from "@/content";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { ContactAction } from "@/components/site/contact";
import { CONTACT_LABELS, type EstimateDisplay } from "@/features/quote/flow";
import type { ContactPreference } from "@/shared/inquiry";
import { EstimateLines } from "./Estimate";

export interface SuccessData {
  firstName: string;
  reference: string;
  /** True in the demonstration build: nothing was sent anywhere. */
  demo: boolean;
  vehicle: string;
  /** "" when there is no second vehicle. */
  vehicle2?: string;
  service: string;
  location: string;
  extras: string[];
  travelStatus: string;
  contact: ContactPreference;
  display: EstimateDisplay;
  inquiryId?: string | null;
  /** Photos sent with the request. */
  photos?: number;
}

/** How Bob gets in touch, matching the contact choice the customer made. */
const NOT_BOOKED: Record<ContactPreference, string> = {
  text: "texts",
  call: "calls",
  email: "emails",
};

export const Success = forwardRef<HTMLHeadingElement, { data: SuccessData; onNew: () => void }>(
  function Success({ data, onNew }, headingRef) {
    const heading = quoteContent.successHeading.replace("{firstName}", data.firstName.trim());
    // Bob's own words once supplied; a plain sample line in a private preview only, until then.
    const bobLine =
      quoteContent.bobNote.trim() ||
      (PRIVATE_PREVIEW
        ? "Thanks for trusting me with your vehicle. I will be in touch to go over the details."
        : "");
    const notBooked = `Not booked until Bob ${NOT_BOOKED[data.contact]} you to lock in your time.`;
    return (
      <div className="mx-auto max-w-2xl" data-testid="quote-success">
        {/* The ticket: what was sent, and that nothing is booked yet. */}
        <div className="step-in overflow-hidden rounded-xl border border-line-light bg-white shadow-lg">
          <div className="on-dark bg-ink px-5 py-6 text-center text-white">
            <span className="pop-in mx-auto grid size-16 place-items-center rounded-full bg-teal text-ink">
              <svg
                viewBox="0 0 24 24"
                className="draw-check size-9"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            </span>
            {(data.demo || STAGING) && (
              <p className="mt-3">
                <span className="inline-block rounded-full border border-dashed border-white/50 px-3 py-1 text-sm font-semibold text-mist">
                  {data.demo
                    ? "Demonstration · nothing was sent"
                    : "Staging test · use fictional details only"}
                </span>
              </p>
            )}
            <h2 ref={headingRef} tabIndex={-1} className="h-display mt-3 text-3xl outline-none">
              {heading}
            </h2>
            <p className="mt-3 text-xl font-bold text-teal">{notBooked}</p>
          </div>

          <div className="p-5">
            <p className="text-ink">
              {data.demo
                ? "Bob will contact you using the information provided."
                : quoteContent.successBody}
            </p>
            <p
              className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4 border-y border-dashed border-input py-3"
              data-testid="success-reference"
            >
              <span className="text-sm text-muted-ink">Your reference</span>
              <span className="font-display text-2xl font-bold tracking-wide text-ink">
                {data.reference}
              </span>
            </p>

            <section aria-label="Your request" className="mt-4" data-testid="success-summary">
              <p className="text-xl font-bold text-ink">{data.service}</p>
              <p className="text-slate">{data.vehicle}</p>
              {data.vehicle2 && (
                <p className="text-sm text-slate">
                  Second vehicle: {data.vehicle2} (not in this estimate)
                </p>
              )}
              {data.extras.length > 0 && (
                <p className="text-sm text-slate">Extras: {data.extras.join(", ")}</p>
              )}
              <p className="text-sm text-slate">
                {data.location} · travel {data.travelStatus.toLowerCase()} · contact by{" "}
                {CONTACT_LABELS[data.contact].toLowerCase()}
              </p>
              <div className="mt-3 border-t border-dashed border-input pt-2">
                <EstimateLines display={data.display} />
              </div>
              {!!data.photos && (
                <p className="mt-2 text-sm text-slate" data-testid="success-photos">
                  {data.photos} {data.photos === 1 ? "photo" : "photos"} sent with your request.
                </p>
              )}
            </section>
          </div>
        </div>

        <p className="mt-4 text-center text-ink" data-testid="follow-up">
          Not heard back within a day?{" "}
          <ContactAction
            kind="text"
            body={`Hi Bob, about my booking request ${data.reference}: `}
            ariaLabel="Text Bob about your request"
            className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
          >
            Text Bob
          </ContactAction>
        </p>

        <section aria-labelledby="next-h" className="mt-8">
          <h3 id="next-h" className="font-display text-xl font-bold text-ink">
            What happens next
          </h3>
          <ol className="mt-3 space-y-3">
            {quoteContent.nextSteps
              .filter((n) => n.text.trim())
              .map((n, i) => (
                <li key={n.text} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 text-ink">
                  <span
                    aria-hidden="true"
                    className={`grid size-8 place-items-center rounded-full text-sm font-bold ${i === 0 ? "bg-teal-deep text-white" : "border-2 border-input text-muted-ink"}`}
                  >
                    {i + 1}
                  </span>
                  <span className="pt-1">{n.text}</span>
                </li>
              ))}
          </ol>
          <p className="mt-3 text-sm font-semibold text-ink">
            This is a booking request. It is not booked until Bob gives you the time.
          </p>
          <Link
            to="/questions/"
            className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-deep underline underline-offset-4"
          >
            Common questions
          </Link>
        </section>

        {bobLine && (
          <figure className="mt-6 border-l-4 border-teal-deep pl-4">
            <blockquote className="font-display text-xl font-bold text-ink">“{bobLine}”</blockquote>
            <figcaption className="mt-1 text-sm text-muted-ink">
              Bob
              {!quoteContent.bobNote.trim() && " (sample line: draft wording for Bob to rewrite)"}
            </figcaption>
          </figure>
        )}

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <Link to="/" className={btn({ variant: "outlineLight", size: "lg" })}>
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
          <p className="mt-6 rounded-2xl border border-dashed border-input p-4 text-sm text-slate">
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
      </div>
    );
  },
);
