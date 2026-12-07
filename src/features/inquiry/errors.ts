import { useEffect, useState } from "react";
import { quoteContent } from "@/content";
import type { SubmitError, SubmitOutcome } from "./submit";

export type FailedOutcome = Extract<SubmitOutcome, { ok: false }>;

const WAYS_TO_REACH = "call or text Bob directly";

/**
 * Visitor-facing wording for every way a submission can fail. These explain what happened and what
 * to do next; they never reveal configuration, keys or server details.
 */
export const SUBMIT_MESSAGES: Record<Exclude<SubmitError, "rate_limited">, string> = {
  invalid_input:
    "Some details need another look. Please check the fields marked below, then send again. Nothing was sent.",
  verification_failed:
    "We couldn't verify you're not a robot. Please try again. Nothing was sent, and your details are still here.",
  submissions_disabled:
    "We're not accepting online requests right now. Please call or text instead. Nothing was sent.",
  temporarily_unavailable: `We couldn't send your request just now. Nothing was received. Please try again in a few minutes, or ${WAYS_TO_REACH}.`,
  schema_outdated: `Our request form is being updated and can't take requests for a moment. Nothing was received. Please try again shortly, or ${WAYS_TO_REACH}.`,
  conflict:
    "An earlier version of this request was already received. You can keep that one, or send your changes as a new request.",
  pricing_changed:
    "Our prices or options changed while you were filling this in. Nothing was sent. Please review the updated estimate, then send again.",
  offline:
    "You appear to be offline. Reconnect to the internet, then send again. Your details are still here, and sending again will not create a second request.",
  network:
    "We lost the connection before we heard back, so your request may already have reached Bob. Check your connection and send again: it will not be sent twice. Your details are still here.",
  rejected: quoteContent.failureMessage,
};

export function submitErrorMessage(o: FailedOutcome, secondsLeft?: number): string {
  if (o.error !== "rate_limited") return SUBMIT_MESSAGES[o.error];
  const n = secondsLeft ?? o.retryAfter ?? 30;
  return n > 0
    ? `Too many requests just now. Please wait ${n} ${n === 1 ? "second" : "seconds"} and try again. Your details are still here.`
    : "You can try again now. Your details are still here.";
}

/** Retrying cannot help while the form is closed; everything else can be retried. */
export const canRetry = (o: FailedOutcome) => o.error !== "submissions_disabled";

/** Seconds left of a rate-limit wait (0 for every other outcome). Ticks once a second. */
export function useRetryWait(o: FailedOutcome | null): number {
  const start = o?.error === "rate_limited" ? (o.retryAfter ?? 30) : 0;
  const [left, setLeft] = useState(start);
  useEffect(() => {
    setLeft(start);
    if (!start) return;
    const t = window.setInterval(() => setLeft((n) => (n > 0 ? n - 1 : 0)), 1000);
    return () => window.clearInterval(t);
  }, [o, start]);
  return left;
}

/** Applies the server's refused field names to a form's error map (generic text where unknown). */
export function fieldErrorsFrom<K extends string>(
  fields: string[] | undefined,
  known: readonly K[],
  messages: Partial<Record<K, string>> = {},
): Partial<Record<K, string>> {
  const out: Partial<Record<K, string>> = {};
  for (const f of fields ?? [])
    if ((known as readonly string[]).includes(f))
      out[f as K] = messages[f as K] ?? "Please check this answer.";
  return out;
}
