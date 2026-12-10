import { useState } from "react";
import { Send } from "lucide-react";
import { pricingConfig } from "@/content";
import { btn } from "@/components/site/btn";
import { field, labelCls } from "@/components/manager/schedule/Sheet";
import { centsToDollars, dollarsToCents } from "@/components/manager/schedule/time";
import { useOwnerQuote } from "@/features/manager/use-owner-quote";
import { money } from "@/features/manager/quote-display";
import type { QuoteInquiry } from "@/features/manager/types";
import { QuoteApiError } from "@/features/quote/owner-quote";
import { initialForm, toDraft } from "./PrepareQuote";

/**
 * "Quote provided" for a customer you already gave a price to (by phone, in person, or in a message you wrote
 * yourself). The owner types the price they actually gave; nothing is guessed, filled in from the website
 * estimate, or sent. It is saved and recorded as provided in one step, through the same two server calls as
 * "I gave the customer this price" (save, then communicate), so the status change is the Worker's own.
 */
export function RecordGivenQuote({ i, onDone }: { i: QuoteInquiry; onDone: () => void }) {
  const oq = useOwnerQuote(i.id);
  const view = oq.view;
  const saved = view?.quote ?? null;
  // Only a price the owner already saved is offered back; the website estimate is never used here.
  const [text, setText] = useState("");
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (oq.state === "loading")
    return (
      <p role="status" className="text-slate">
        Loading…
      </p>
    );
  if (!view)
    return (
      <div role="alert" className="space-y-3">
        <p className="font-semibold text-destructive">We couldn't open the quote.</p>
        <button
          type="button"
          onClick={oq.reload}
          className={btn({ variant: "primary", size: "sm" })}
        >
          Try again
        </button>
      </div>
    );
  const amount = !touched && saved?.finalCents != null ? centsToDollars(saved.finalCents) : text;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const cents = dollarsToCents(amount);
    if (cents === "bad" || cents === null || cents <= 0)
      return setError("Enter the price you gave the customer, like 125 or 125.50.");
    const form = { ...initialForm(view), finalText: amount, finalTouched: true };
    const built = toDraft(form, saved?.revision ?? 0, pricingConfig.travel.kind === "mileage");
    if (!built.ok) return setError(built.error);
    setBusy(true);
    try {
      await oq.save(built.draft);
      await oq.communicate();
      onDone();
    } catch (err) {
      setError(
        err instanceof QuoteApiError && err.code === "conflict"
          ? "This quote was changed somewhere else. Close this and open it again."
          : "That was not recorded. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4" data-testid="record-given-quote">
      <p className="text-sm text-slate">
        For a price you already told {i.name || "the customer"}: by phone, in person or in your own
        message. Nothing is sent.
      </p>
      <div className="space-y-1">
        <label htmlFor="rg-price" className={labelCls}>
          Price you gave the customer, in dollars
        </label>
        <input
          id="rg-price"
          className={field}
          inputMode="decimal"
          autoComplete="off"
          maxLength={10}
          value={amount}
          onChange={(e) => {
            setText(e.target.value);
            setTouched(true);
          }}
        />
        <p className="text-xs text-muted-ink">
          {saved?.finalCents != null
            ? `Your saved price is ${money(saved.finalCents)}. Change it if you told them something else.`
            : "Type the amount you told them. It is not taken from the website estimate."}
        </p>
      </div>
      {error && (
        <p role="alert" className="font-semibold text-destructive">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        data-testid="record-given-submit"
        className={btn({ variant: "primary", size: "lg", className: "w-full" })}
      >
        <Send className="size-5" aria-hidden="true" />
        {busy ? "Recording…" : "Record price as given"}
      </button>
    </form>
  );
}
