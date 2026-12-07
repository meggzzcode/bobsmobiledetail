import { Loader2 } from "lucide-react";
import { btn } from "@/components/site/btn";

const WRAP = "h-auto whitespace-normal py-2.5 text-center";

/**
 * Shown when the server says THIS submission id was already stored with different details: the customer
 * changed their answers after an uncertain result (a lost response) and sent again. Nothing is changed or
 * duplicated until they choose.
 *  - Keep the earlier request: the form sends the ORIGINAL answers again under the same id. The server answers
 *    that with the original reference (its idempotent replay), which is then acknowledged. No record is created.
 *  - Send the changes as a new request: a fresh id, so the changed answers become a deliberate, separate
 *    request that Bob sees alongside the earlier one.
 * The server never returns a reference or any detail on the conflict itself.
 */
export function EarlierRequest({
  onKeep,
  onSendNew,
  busy = false,
  waiting = false,
  tone = "light",
}: {
  onKeep: () => void;
  onSendNew: () => void;
  /** The original answers are being sent again to recover the reference. */
  busy?: boolean;
  /** The single-use spam check is not ready yet (live only). */
  waiting?: boolean;
  tone?: "light" | "dark";
}) {
  const dark = tone === "dark";
  return (
    <div
      role="alert"
      data-testid="earlier-request"
      className={
        dark
          ? "space-y-3 rounded-md border-2 border-pink bg-ink-2/40 p-4 text-white"
          : "space-y-3 rounded-md border-2 border-teal-deep bg-white p-4 text-ink"
      }
    >
      <p className="font-semibold">We already received an earlier version of this request.</p>
      <p className={dark ? "text-white" : "text-slate"}>
        Your answers are different now. Keep the earlier request, or send your changes as a new
        request. If you send a new one, Bob will see both.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={onKeep}
          disabled={busy || waiting}
          aria-busy={busy}
          data-testid="keep-earlier"
          className={btn({ variant: dark ? "outlineDark" : "primary", className: WRAP })}
        >
          {busy ? (
            <>
              <Loader2
                className="size-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              Checking…
            </>
          ) : (
            "Keep the earlier request"
          )}
        </button>
        <button
          type="button"
          onClick={onSendNew}
          disabled={busy}
          data-testid="send-as-new"
          className={btn({ variant: dark ? "outlineDark" : "outlineLight", className: WRAP })}
        >
          Send my changes as a new request
        </button>
      </div>
    </div>
  );
}
