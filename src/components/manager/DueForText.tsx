import { useEffect, useState } from "react";
import { MessageSquare } from "lucide-react";
import { DEMO_MODE } from "@/config/demo";
import { getDueForText, recordText, undoText } from "@/features/followups";
import { postRestriction } from "@/features/opportunities/client";
import type { NudgeDto } from "@/shared/followup";
import { formatLocalDateShort } from "@/features/scheduling";
import { smsHref } from "@/shared/phone";
import { ContactAction } from "@/components/site/contact";
import { btn } from "@/components/site/btn";

const quiet =
  "inline-flex min-h-11 items-center text-sm font-semibold text-slate underline underline-offset-4";

export function followUpText(name: string, origin: string) {
  const first = name.trim().split(/\s+/)[0] || "there";
  return `Hi ${first}, it's Bob. Time for another detail? Book here: ${origin}/book/ Reply STOP and I won't text again.`;
}

/**
 * Past customers with nothing booked: a text at 90 days and a last one at 180. Tapping Text opens Bob's own
 * texting app and counts it there and then, so there is nothing to tick afterwards. Nothing is sent for him.
 */
export function DueForText() {
  const [list, setList] = useState<NudgeDto[] | null>(null);
  const [stopped, setStopped] = useState<string[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    getDueForText().then(setList, () => setError("The follow-up list did not load."));
  }, []);

  const run = (work: Promise<NudgeDto[]>) => {
    setError("");
    work.then(setList, () => setError("That was not saved. Check your connection."));
  };
  const stop = async (id: string, on: boolean) => {
    setError("");
    try {
      if (!DEMO_MODE) await postRestriction({ inquiryId: id, restricted: on });
      setStopped((s) => (on ? [...s, id] : s.filter((x) => x !== id)));
    } catch {
      setError("That was not saved. Check your connection.");
    }
  };

  if (!list?.length && !error) return null;
  return (
    <section
      aria-labelledby="due-text-h"
      className="space-y-2 max-lg:order-3"
      data-testid="due-for-text"
    >
      <h2 id="due-text-h" className="font-display text-xl font-bold text-ink">
        Due for a text
      </h2>
      {error && (
        <p role="alert" className="text-sm font-semibold text-destructive">
          {error}
        </p>
      )}
      <ul className="space-y-2">
        {(list ?? []).map((n) => (
          <li key={n.inquiryId} className="rounded-md border border-line-light bg-white p-3">
            {stopped.includes(n.inquiryId) ? (
              <p className="flex flex-wrap items-center justify-between gap-x-3 text-slate">
                Won't text {n.name}.
                <button
                  type="button"
                  className={quiet}
                  onClick={() => void stop(n.inquiryId, false)}
                >
                  Undo
                </button>
              </p>
            ) : (
              <>
                <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-semibold text-ink">{n.name}</span>
                  <span className="text-sm text-slate">{n.days} days since last visit</span>
                </p>
                {n.due && smsHref(n.phone) && (
                  <div className="mt-2" onClickCapture={() => run(recordText(n.inquiryId))}>
                    <ContactAction
                      kind="text"
                      body={followUpText(
                        n.name,
                        typeof window === "undefined" ? "" : window.location.origin,
                      )}
                      target={{ name: n.name, value: n.phone }}
                      className={btn({ variant: "primary", size: "sm", className: "w-full" })}
                    >
                      <MessageSquare className="size-4" aria-hidden="true" /> Text
                    </ContactAction>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-x-3">
                  {!n.due && n.textedOn ? (
                    <p
                      role="status"
                      className="flex flex-wrap items-center gap-x-2 text-sm text-ink"
                    >
                      Texted {formatLocalDateShort(n.textedOn)} · Didn't send?
                      <button
                        type="button"
                        className={quiet}
                        onClick={() => run(undoText(n.inquiryId))}
                      >
                        Undo
                      </button>
                    </p>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    className={quiet}
                    onClick={() => void stop(n.inquiryId, true)}
                  >
                    Don't text
                  </button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
