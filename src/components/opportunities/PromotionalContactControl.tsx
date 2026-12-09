import { useState } from "react";
import { btn } from "@/components/site/btn";
import { useOpportunityActions, useRestriction } from "@/features/opportunities/hooks";

/**
 * The deliberate place to turn "Do not suggest promotional contact" on or off for ONE customer record
 * (meant for the customer record page). It only affects Customer opportunities.
 */
export function PromotionalContactControl({ inquiryId }: { inquiryId: string }) {
  const r = useRestriction(inquiryId);
  const actions = useOpportunityActions();
  const [err, setErr] = useState(false);
  if (r.state !== "ready") return null;
  const change = async (restricted: boolean) => {
    setErr(false);
    try {
      await actions.setRestricted(inquiryId, restricted);
    } catch {
      setErr(true);
    }
  };
  return (
    <section aria-labelledby="promo-contact-h" className="space-y-2" data-testid="promo-contact">
      <h2 id="promo-contact-h" className="font-display text-[1.25rem] font-bold text-ink">
        Promotional contact
      </h2>
      <p className="text-sm text-slate">
        {r.restricted
          ? "This customer is not suggested in Customer opportunities. Their record, schedule and history are unchanged."
          : "This customer can appear in Customer opportunities."}
      </p>
      <button
        type="button"
        disabled={actions.saving}
        onClick={() => void change(!r.restricted)}
        className={btn({ variant: "outlineLight", size: "sm" })}
      >
        {r.restricted ? "Allow suggestions again" : "Do not suggest promotional contact"}
      </button>
      {err && (
        <p role="alert" className="text-sm font-semibold text-destructive">
          That did not save. Please try again.
        </p>
      )}
    </section>
  );
}
