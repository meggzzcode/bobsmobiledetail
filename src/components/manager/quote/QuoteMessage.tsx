import { useRef, useState } from "react";
import { Copy, Mail, MessageSquare, Send } from "lucide-react";
import { managerBrand } from "@/config/brand";
import { ContactAction } from "@/components/site/contact";
import { btn } from "@/components/site/btn";
import { areaField, labelCls } from "@/components/manager/schedule/Sheet";
import { buildQuoteMessage, hasEmail, money } from "@/features/manager/quote-display";
import type { QuoteInquiry } from "@/features/manager/types";
import type { useOwnerQuote } from "@/features/manager/use-owner-quote";
import { QuoteApiError } from "@/features/quote/owner-quote";
import type { OwnerQuoteDto } from "@/shared/quote";

const action =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-md border-2 border-ink bg-white px-4 text-sm font-semibold text-ink hover:bg-stone";

/**
 * The customer message for a SAVED quote. Deterministic template (no AI), editable, never sent
 * automatically. Opening the text or email app does NOT record anything: only the separate
 * "I sent this quote" button does (POST .../quote/communicate).
 */
export function QuoteMessage({
  i,
  quote,
  oq,
}: {
  i: QuoteInquiry;
  quote: OwnerQuoteDto;
  oq: ReturnType<typeof useOwnerQuote>;
}) {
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
          ? "This quote still has an unknown amount. Fill it in or type one all-inclusive amount first."
          : "That was not recorded. Check your connection and try again.",
      );
    }
  };

  return (
    <section aria-labelledby="qm-h" className="space-y-3" data-testid="quote-message">
      <h3 id="qm-h" className="font-display text-[1.35rem] font-bold text-ink">
        Message to the customer
      </h3>
      <div className="space-y-1">
        <label htmlFor="qm-text" className={labelCls}>
          Edit the message if you like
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
            target={{ name: i.name || "customer", value: i.phone }}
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
            target={{ name: i.name || "customer", value: i.email }}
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

      <div className="space-y-2 rounded-lg border border-line-light bg-white p-3.5">
        <p className="text-sm text-slate">
          Opening your messages or email does not record anything. After you have really sent it,
          tell the app:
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
            {oq.communicating ? "Recording…" : "I sent this quote"}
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
}
