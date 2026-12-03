import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { btn } from "@/components/site/btn";
import { copyText } from "./clipboard";

/** Copy-to-clipboard button with "Copied" feedback announced through an aria-live region. */
export function CopyButton({
  text,
  label = "Copy",
  variant = "ink",
}: {
  text: string | (() => string);
  label?: string;
  variant?: "ink" | "outlineLight";
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function go() {
    const ok = await copyText(typeof text === "function" ? text() : text);
    setState(ok ? "copied" : "failed");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2500);
  }
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={go} className={btn({ variant, size: "sm" }) + " min-h-11"}>
        {state === "copied" ? (
          <Check className="size-4" aria-hidden="true" />
        ) : (
          <Copy className="size-4" aria-hidden="true" />
        )}
        {state === "copied" ? "Copied" : label}
      </button>
      <span role="status" aria-live="polite" className="text-sm text-slate/80">
        {state === "copied" ? "Copied to clipboard" : ""}
        {state === "failed" ? "Couldn't copy. Select the text and copy it by hand." : ""}
      </span>
    </span>
  );
}
