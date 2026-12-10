import { forwardRef, useRef, useState } from "react";
import { Copy, Mail, MessageSquare, Phone, Send } from "lucide-react";
import { managerBrand } from "@/config/brand";
import { ContactAction } from "@/components/site/contact";
import { btn } from "@/components/site/btn";
import { areaField, labelCls } from "@/components/manager/schedule/Sheet";
import {
  CONTACT_LABEL,
  buildQuoteMessage,
  hasEmail,
  money,
  talkingPoints,
  travelStatusText,
} from "@/features/manager/quote-display";
import type { QuoteInquiry } from "@/features/manager/types";
import type { useOwnerQuote } from "@/features/manager/use-owner-quote";
import { QuoteApiError } from "@/features/quote/owner-quote";
import type { OwnerQuoteDto } from "@/shared/quote";

const action =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-md border-2 border-ink bg-white px-4 text-sm font-semibold text-ink hover:bg-stone";
const preferredAction =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-md border-2 border-ink bg-ink px-4 text-sm font-semibold text-white hover:bg-surface";

/**
 * Next step once a price is saved: reach the customer your way (Text / Call / Email, the preferred method
 * first), see what is worth covering, and, only after you really have told them, record it.
 * A suggested message exists but is optional and tucked away (deterministic template, no AI, never sent
 * automatically). Opening the text or email app does NOT record anything: only the separate button does
 * (POST .../quote/communicate), and its wording covers a price given by phone or in person.
 */
export const QuoteMessage = forwardRef<
  HTMLElement,
  {
    i: QuoteInquiry;
    quote: OwnerQuoteDto;
    oq: ReturnType<typeof useOwnerQuote>;
  }
>(function QuoteMessage({ i, quote, oq }, sectionRef) {
  const template = buildQuoteMessage({
    customerName: i.name,
    vehicle: i.makeModel || i.vehicle,
    quote,
    ownerName: managerBrand.ownerName,
  });
  // A new saved revision (or amount) rebuilds the template; edits in between are the owner's.
  const [seen, setSeen] = useState(`${quote.revision}:${quote.updatedAt}`);
  const [text, setText] = useState(template);
  if (seen !== `${quote.revision}:${quote.updatedAt}`) {
    setSeen(`${quote.revision}:${quote.updatedAt}`);
    setText(template);
  }
  const ref = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState<"" | "done" | "manual">("");
  const [error, setError] = useState("");
  const told = quote.status === "communicated";
  const pref = i.contactPreference;
  const who = i.name || "customer";
  const points = talkingPoints(i, quote);
  const travelNote = travelStatusText(i.pricing);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("done");
    } catch {
      // No clipboard permission (or an insecure page): select the text so the owner can copy by hand.
      ref.current?.focus();
      ref.current?.select();
      setCopied("manual");
    }
  };
  const record = async () => {
    setError("");
    try {
      await oq.communicate();
    } catch (e) {
      setError(
        e instanceof QuoteApiError && e.code === "incomplete_quote"
          ? "Enter your total price, including any travel or additional work, and save it first."
          : "That was not recorded. Check your connection and try again.",
      );
    }
  };

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-labelledby="qm-h"
      className="space-y-3 outline-none"
      data-testid="quote-message"
    >
      <h3 id="qm-h" className="font-display text-[1.35rem] font-bold text-ink">
        Next: tell {i.name ? i.name.split(/\s+/)[0] : "the customer"}
      </h3>
      <p className="-mt-1.5 text-sm text-slate" data-testid="qm-saved-price">
        Saved price: <strong className="text-ink">{money(quote.finalCents)}</strong>. Nothing has
        been sent.
        {pref && ` They prefer ${CONTACT_LABEL[pref].toLowerCase()}.`}
      </p>

      <div
        data-testid="qm-contact"
        className={`grid gap-2 ${i.phone && hasEmail(i) ? "grid-cols-3" : "grid-cols-2"}`}
      >
        {i.phone && (
          <ContactAction
            kind="text"
            target={{ name: who, value: i.phone }}
            className={pref === "text" ? preferredAction : action}
          >
            <MessageSquare className="size-4" aria-hidden="true" /> Text
          </ContactAction>
        )}
        {i.phone && (
          <ContactAction
            kind="call"
            target={{ name: who, value: i.phone }}
            className={pref === "call" ? preferredAction : action}
          >
            <Phone className="size-4" aria-hidden="true" /> Call
          </ContactAction>
        )}
        {hasEmail(i) && (
          <ContactAction
            kind="email"
            subject="Your detailing quote"
            target={{ name: who, value: i.email }}
            className={pref === "email" ? preferredAction : action}
          >
            <Mail className="size-4" aria-hidden="true" /> Email
          </ContactAction>
        )}
      </div>

      {points.length > 0 && (
        <div data-testid="qm-topics" className="rounded-md border border-line-light bg-white p-3">
          <h4 className="text-sm font-semibold text-ink">Worth covering</h4>
          <dl className="mt-1 divide-y divide-line-light text-sm">
            {points.map(([l, v]) => (
              <div key={l} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 py-1">
                <dt className="text-muted-ink">{l}</dt>
                <dd className="min-w-0 break-words text-ink">{v}</dd>
              </div>
            ))}
          </dl>
          {travelNote && quote.travel.cents === null && (
            <p className="mt-1 text-xs text-muted-ink">The website said: {travelNote}.</p>
          )}
        </div>
      )}

      <details className="rounded-lg border border-line-light bg-white" data-testid="qm-suggested">
        <summary className="flex min-h-12 cursor-pointer items-center px-3.5 py-2 text-sm font-semibold text-ink">
          Use a suggested message (optional)
        </summary>
        <div className="space-y-3 border-t border-line-light p-3.5">
          <div className="space-y-1">
            <label htmlFor="qm-text" className={labelCls}>
              Message (edit it if you like)
            </label>
            <textarea
              id="qm-text"
              ref={ref}
              rows={7}
              maxLength={1500}
              className={areaField}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setCopied("");
              }}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={copy} data-testid="copy-message" className={action}>
              <Copy className="size-4" aria-hidden="true" /> Copy message
            </button>
            {i.phone ? (
              <ContactAction
                kind="text"
                body={text}
                target={{ name: who, value: i.phone }}
                className={action}
              >
                <MessageSquare className="size-4" aria-hidden="true" /> Open text message
              </ContactAction>
            ) : null}
            {hasEmail(i) && (
              <ContactAction
                kind="email"
                body={text}
                subject="Your detailing quote"
                target={{ name: who, value: i.email }}
                className={action}
              >
                <Mail className="size-4" aria-hidden="true" /> Open email
              </ContactAction>
            )}
          </div>
          <p role="status" aria-live="polite" className="min-h-5 text-sm text-slate">
            {copied === "done"
              ? "Copied. Paste it into your messages."
              : copied === "manual"
                ? "Copying did not work on this device. The message is selected: press and hold it, then choose Copy."
                : ""}
          </p>
        </div>
      </details>

      <div className="space-y-2 rounded-lg border border-line-light bg-white p-3.5">
        <p className="text-sm text-slate">
          Opening your messages, email or phone does not record anything. Once you have told them
          the price (text, email, phone or in person), tap:
        </p>
        {told ? (
          <p className="font-semibold text-ink" data-testid="quote-recorded" role="status">
            Recorded: you told the customer {money(quote.finalCents)}.
          </p>
        ) : (
          <button
            type="button"
            onClick={record}
            disabled={oq.communicating}
            data-testid="record-communicated"
            className={btn({ variant: "primary", size: "lg", className: "w-full" })}
          >
            <Send className="size-5" aria-hidden="true" />
            {oq.communicating ? "Recording…" : "I gave the customer this price"}
          </button>
        )}
        {error && (
          <p role="alert" className="font-semibold text-destructive">
            {error}
          </p>
        )}
      </div>
    </section>
  );
});
