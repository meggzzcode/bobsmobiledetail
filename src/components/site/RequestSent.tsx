import { useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { btn } from "@/components/site/btn";
import { ContactAction } from "@/components/site/contact";
import { pricingConfig } from "@/content";
import { formatLocalDateLong } from "@/features/scheduling";
import { formatCents, travelRuleText } from "@/shared/pricing";

export interface SentRequest {
  firstName: string;
  service: string;
  addOns: string[];
  vehicle: string;
  date: string;
  window: string;
  totalCents: number | null;
}

const STEPS = [
  ["Request sent", "Bob has it."],
  ["Bob texts you", "He locks in the day, time and price."],
  ["Your detail", "Bob comes to you."],
] as const;

/** After a returning customer sends a request: what was asked for, and that nothing is booked yet. */
export function RequestSent({ data }: { data: SentRequest }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  const rows = [
    ["Vehicle", data.vehicle],
    ["Day", data.date ? formatLocalDateLong(data.date) : "Flexible"],
    ["Time", data.window],
  ] as const;

  return (
    <div role="status" data-testid="request-sent">
      <div className="step-in overflow-hidden rounded-xl border border-line-light bg-white shadow-lift">
        <div className="bg-ink px-5 py-6 text-center text-white">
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
          <h2 ref={heading} tabIndex={-1} className="h-display mt-3 text-3xl outline-none">
            {data.firstName ? `Got it, ${data.firstName}.` : "Got it."}
          </h2>
          <p className="mt-1 text-mist">
            Booking request sent. Bob will text you to lock in your time.
          </p>
        </div>
        <div className="p-5">
          <p className="text-xl font-bold text-ink">{data.service}</p>
          {data.addOns.map((a) => (
            <p key={a} className="text-slate">
              + {a}
            </p>
          ))}
          <dl className="mt-3 space-y-1 border-t border-dashed border-input pt-3">
            {rows.map(([term, value]) => (
              <div key={term} className="flex justify-between gap-4">
                <dt className="text-muted-ink">{term}</dt>
                <dd className="text-right font-semibold text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 flex justify-between gap-4 border-t border-dashed border-input pt-3 text-lg font-bold text-ink">
            <span>Estimate{pricingConfig.sample ? " (preview price)" : ""}</span>
            <span>
              {data.totalCents === null ? "Price on request" : formatCents(data.totalCents)}
            </span>
          </p>
        </div>
      </div>

      <p className="mt-2 text-sm text-muted-ink">{travelRuleText(pricingConfig)}</p>

      <ol className="mt-6 space-y-4">
        {STEPS.map(([title, text], i) => (
          <li key={title} className="grid grid-cols-[2rem_1fr] gap-3">
            <span
              aria-hidden="true"
              className={`grid size-8 place-items-center rounded-full text-sm font-bold ${i === 0 ? "bg-teal-deep text-white" : "border-2 border-input text-muted-ink"}`}
            >
              {i === 0 ? "✓" : i + 1}
            </span>
            <span>
              <span className="block font-semibold text-ink">{title}</span>
              <span className="block text-sm text-slate">{text}</span>
            </span>
          </li>
        ))}
      </ol>

      <p className="mt-4 text-center text-ink" data-testid="follow-up">
        Not heard back within a day?{" "}
        <ContactAction
          kind="text"
          body={`Hi Bob, following up on my ${data.service} request: `}
          ariaLabel="Text Bob about your request"
          className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
        >
          Text Bob
        </ContactAction>
      </p>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <ContactAction
          kind="text"
          body={`Hi Bob, about my ${data.service} request: `}
          className={btn({ variant: "primary", size: "lg" })}
          ariaLabel="Text Bob"
        >
          Text Bob
        </ContactAction>
        <Link to="/" className={btn({ variant: "outlineLight", size: "lg" })}>
          Back to home
        </Link>
      </div>
      <p className="mt-2 text-center">
        <Link
          to="/questions/"
          className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
        >
          Common questions
        </Link>
      </p>
    </div>
  );
}
