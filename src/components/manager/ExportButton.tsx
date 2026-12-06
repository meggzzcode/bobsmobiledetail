import { useState } from "react";
import { Download } from "lucide-react";
import { DEMO_MODE } from "@/config/demo";
import { downloadExport, AuthError } from "@/features/manager/source";
import { useManager } from "@/features/manager/store";
import { btn } from "@/components/site/btn";

/** Owner-only CSV download of inquiries + service history (demo: fictional sample records only). */
export function ExportButton({ label = "Download all records (CSV)" }: { label?: string }) {
  const demo = useManager((s) => s.inquiries);
  const [state, setState] = useState<"idle" | "busy" | "done" | "error" | "auth">("idle");
  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={state === "busy"}
        onClick={async () => {
          setState("busy");
          try {
            await downloadExport(demo);
            setState("done");
          } catch (e) {
            setState(e instanceof AuthError ? "auth" : "error");
          }
        }}
        className={`${btn({ variant: "outlineLight", size: "sm" })} inline-flex items-center gap-2`}
      >
        <Download className="size-4" aria-hidden="true" />
        {state === "busy" ? "Preparing…" : label}
      </button>
      <p role="status" aria-live="polite" className="text-sm text-muted-ink">
        {state === "done" &&
          (DEMO_MODE
            ? "Downloaded (demo: made-up records only)."
            : "Downloaded. The file holds customer details; keep it private and delete it when you're done.")}
        {state === "error" && "We couldn't prepare the file. Check your connection and try again."}
        {state === "auth" && "Your sign-in has ended. Reload the page to sign in again."}
      </p>
    </div>
  );
}
