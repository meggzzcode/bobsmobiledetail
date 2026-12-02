import { useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { btn } from "./btn";

/** Copies text with the Clipboard API; when unavailable, selects the text so the user can copy it. */
export function CopyButton({ text, label = "Copy quote request" }: { text: string; label?: string }) {
  const [state, setState] = useState<"idle" | "done" | "manual">("idle");
  const ref = useRef<HTMLTextAreaElement>(null);
  async function copy() {
    try {
      if (!navigator.clipboard) throw new Error("no clipboard");
      await navigator.clipboard.writeText(text);
      setState("done");
      window.setTimeout(() => setState("idle"), 2500);
    } catch {
      setState("manual");
      window.setTimeout(() => { ref.current?.focus(); ref.current?.select(); }, 0);
    }
  }
  return (
    <div className="w-full">
      <button type="button" onClick={copy} className={btn({ variant: "teal", size: "lg", className: "w-full" })}>
        {state === "done" ? <Check className="size-5" aria-hidden="true" /> : <Copy className="size-5" aria-hidden="true" />}
        {state === "done" ? "Copied" : label}
      </button>
      <p role="status" aria-live="polite" className="sr-only">{state === "done" ? "Copied to clipboard" : ""}</p>
      {state === "manual" && (
        <div className="mt-3">
          <label className="text-sm text-mist" htmlFor="copy-fallback">Copying isn't available here. The text is selected — press Ctrl+C (or long-press and Copy).</label>
          <textarea id="copy-fallback" ref={ref} readOnly value={text} rows={6} className="mt-2 w-full rounded-md border border-line-dark bg-ink p-3 text-sm text-white" />
        </div>
      )}
    </div>
  );
}
