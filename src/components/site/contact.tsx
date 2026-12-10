import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DEMO_MODE } from "@/config/demo";
import { business } from "@/content";
import { toE164 } from "@/lib/phone";

/** Only plain addresses/numbers become links; anything else gets no href (never builds mailto/tel from raw text). */
export function safeMailto(v: string): string | null {
  return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(v)
    ? `mailto:${v}`
    : null;
}
/** tel:/sms: link in international (E.164) form, or null when the number cannot be dialled. */
export function safePhoneHref(scheme: "tel" | "sms", v: string): string | null {
  const e164 = /^[\d\s().+-]+$/.test(v) ? toE164(v) : null; // any letter or symbol: no link
  return e164 ? `${scheme}:${e164}` : null;
}

/** Appends encoded query parameters to a mailto: link (null stays null; empty values are skipped). */
function withParams(
  href: string | null,
  params: [string, string | undefined][],
  lead = "?",
): string | null {
  if (!href) return null;
  const q = params.filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v as string)}`);
  return q.length ? `${href}${lead}${q.join("&")}` : href;
}

export type ContactKind = "call" | "text" | "email";

interface Preview {
  kind: ContactKind;
  body?: string;
  /** Someone other than Bob (e.g. a customer in the Business Manager). */
  target?: { name: string; value: string };
}

const Ctx = createContext<(p: Preview) => void>(() => {});

export function hrefFor(kind: ContactKind, body?: string) {
  const num = toE164(business.phoneE164) ?? business.phoneE164;
  if (kind === "call") return `tel:${num}`;
  if (kind === "text") return `sms:${num}${body ? `?&body=${encodeURIComponent(body)}` : ""}`;
  return `mailto:${business.email}`;
}

const TITLES: Record<ContactKind, string> = {
  call: "Call Bob",
  text: "Text Bob",
  email: "Email Bob",
};

export function ContactProvider({ children }: { children: ReactNode }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  // The element that opened the dialog gets focus back on close (N-03), even when the dialog was
  // opened programmatically and Radix has no <DialogTrigger> to return to.
  const trigger = useRef<HTMLElement | null>(null);
  const open = useCallback((p: Preview) => {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setPreview(p);
  }, []);
  return (
    <Ctx.Provider value={open}>
      {children}
      <Dialog open={preview !== null} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent
          className="max-w-md border-line-light bg-white"
          onCloseAutoFocus={(e) => {
            const el = trigger.current;
            trigger.current = null;
            if (el?.isConnected) {
              e.preventDefault();
              el.focus();
            }
          }}
        >
          {preview && (
            <>
              <p className="eyebrow text-teal-deep">Demonstration preview</p>
              <DialogTitle className="font-display text-3xl font-bold text-ink">
                {preview.target
                  ? `${TITLES[preview.kind].split(" ")[0]} ${preview.target.name}`
                  : TITLES[preview.kind]}
              </DialogTitle>
              <DialogDescription className="text-slate/80">
                On the live website, this button would open your phone's{" "}
                {preview.kind === "call"
                  ? "dialer"
                  : preview.kind === "text"
                    ? "messages app"
                    : "email app"}
                . In this private demonstration nothing is opened or sent.
              </DialogDescription>
              <div className="rounded-md border border-line-light bg-paper p-4">
                <p className="text-sm text-slate/70">
                  {preview.kind === "email"
                    ? "Email"
                    : preview.kind === "call"
                      ? "Phone"
                      : "Text to"}
                </p>
                <p className="font-display text-2xl font-bold text-ink">
                  {preview.target
                    ? preview.target.value
                    : preview.kind === "email"
                      ? business.email
                      : business.phoneDisplay}
                </p>
                {preview.body && (
                  <pre className="mt-3 max-h-48 overflow-auto whitespace-pre-wrap rounded border border-line-light bg-white p-3 font-sans text-sm text-slate">
                    {preview.body}
                  </pre>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Ctx.Provider>
  );
}

/** A contact action that respects demonstration mode everywhere it is used. */
export function ContactAction({
  kind,
  body,
  className,
  children,
  ariaLabel,
  target,
  subject,
}: {
  kind: ContactKind;
  body?: string;
  className?: string;
  children: ReactNode;
  ariaLabel?: string;
  target?: { name: string; value: string };
  /** Email subject (only with `target`, e.g. an owner message to a customer). */
  subject?: string;
}) {
  const open = useContext(Ctx);
  if (!DEMO_MODE) {
    const href = target
      ? kind === "email"
        ? withParams(safeMailto(target.value), [
            ["subject", subject],
            ["body", body],
          ])
        : kind === "text"
          ? withParams(safePhoneHref("sms", target.value), [["&body", body]], "?")
          : safePhoneHref(kind === "call" ? "tel" : "sms", target.value)
      : hrefFor(kind, body);
    if (!href) {
      // Unsafe or malformed destination: show it as inert text rather than opening anything.
      return (
        <span className={className} aria-disabled="true">
          {children}
        </span>
      );
    }
    return (
      <a href={href} className={className} aria-label={ariaLabel}>
        {children}
      </a>
    );
  }
  return (
    <button
      type="button"
      className={className}
      aria-label={ariaLabel}
      aria-haspopup="dialog"
      onClick={() => open({ kind, ...(body ? { body } : {}), ...(target ? { target } : {}) })}
    >
      {children}
    </button>
  );
}
