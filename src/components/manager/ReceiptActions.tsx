import { useEffect, useState } from "react";
import { MessageSquare } from "lucide-react";
import { DEMO_MODE } from "@/config/demo";
import { getReceipt, saveReceiptLink, switchOffReceipt } from "@/features/members";
import type { ReceiptStatusDto } from "@/shared/receipt";
import { smsHref } from "@/shared/phone";
import { ContactAction } from "@/components/site/contact";
import { btn } from "@/components/site/btn";

const quiet =
  "inline-flex min-h-11 items-center text-sm font-semibold text-slate underline underline-offset-4";

/** 18 random bytes as 24 URL-safe characters: the key in a receipt link. */
const newKey = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

export function receiptText(name: string, url: string) {
  const first = name.trim().split(/\s+/)[0] || "there";
  return `Hi ${first}, thank you! Here is your visit and price: ${url}`;
}

/**
 * "Text receipt" for a finished job: opens Bob's own texting app with the customer's private link. Nothing is
 * sent for him. The key is made here so the app opens on the first tap; the Worker keeps only its hash.
 */
export function ReceiptActions({
  jobRef,
  name,
  phone,
}: {
  /** The completed record, or the appointment just completed. */
  jobRef: string;
  name: string;
  phone: string;
}) {
  const [state, setState] = useState<ReceiptStatusDto | null>(
    DEMO_MODE ? { ready: true, links: 0 } : null,
  );
  const [keys, setKeys] = useState(() => [newKey(), newKey()] as const);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!DEMO_MODE) getReceipt(jobRef).then(setState, (e: Error) => setError(e.message));
  }, [jobRef]);

  if (!state)
    return error ? (
      <p role="alert" className="text-sm font-semibold text-destructive">
        {error}
      </p>
    ) : null;
  if (!state.ready)
    return <p className="text-sm text-muted-ink">Add the price to this job to text a receipt.</p>;

  const link = (key: string) =>
    `${typeof window === "undefined" ? "" : window.location.origin}/my-visit/#k=${DEMO_MODE ? "sample" : key}`;
  const save = (key: string, replace = false) => {
    setError("");
    setNote("");
    if (DEMO_MODE) return;
    saveReceiptLink(jobRef, key, replace).then(setState, () =>
      setError("The link did not save, so it will not open. Text it again."),
    );
  };
  const target = { name, value: phone };

  return (
    <div className="space-y-1" data-testid="receipt-actions">
      {smsHref(phone) && (
        <div onClickCapture={() => save(keys[0])}>
          <ContactAction
            kind="text"
            body={receiptText(name, link(keys[0]))}
            target={target}
            className={btn({ variant: "primary", size: "lg", className: "w-full" })}
          >
            <MessageSquare className="size-5" aria-hidden="true" /> Text receipt
          </ContactAction>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-center gap-x-5">
        <button
          type="button"
          className={quiet}
          onClick={() => {
            save(keys[0]);
            void navigator.clipboard
              ?.writeText(receiptText(name, link(keys[0])))
              .then(() => setNote("Copied."));
          }}
        >
          Copy message
        </button>
        {state.links > 0 && smsHref(phone) && (
          <div onClickCapture={() => save(keys[1], true)}>
            <ContactAction
              kind="text"
              body={receiptText(name, link(keys[1]))}
              target={target}
              className={quiet}
            >
              Replace link
            </ContactAction>
          </div>
        )}
        {state.links > 0 && (
          <button
            type="button"
            className={quiet}
            onClick={() => {
              setError("");
              switchOffReceipt(jobRef).then(
                (s) => {
                  setState(s);
                  setKeys([newKey(), newKey()]);
                  setNote("Link switched off.");
                },
                (e: Error) => setError(e.message),
              );
            }}
          >
            Switch off link
          </button>
        )}
      </div>
      <p role="status" className="text-center text-sm text-muted-ink">
        {note}
      </p>
    </div>
  );
}
