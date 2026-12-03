import { createFileRoute, Link } from "@tanstack/react-router";
import { managerHead } from "@/components/manager/ui";
import { useToolkitPack } from "@/features/toolkit/source";
import { ToolkitApp } from "@/features/toolkit/ui/ToolkitApp";

export const Route = createFileRoute("/manager/growth")({
  head: () => managerHead("Grow my business"),
  component: GrowthPage,
});

function GrowthPage() {
  const s = useToolkitPack();
  return (
    <div className="space-y-6">
      <Link
        to="/manager/more"
        className="inline-flex min-h-11 items-center text-sm font-semibold text-ink underline underline-offset-4"
      >
        ← More
      </Link>
      <h1 className="font-display text-[2.4rem] font-extrabold leading-none text-ink">
        Grow my business
      </h1>
      {s.state === "loading" && (
        <div
          role="status"
          aria-live="polite"
          className="h-40 animate-pulse rounded-lg bg-line-light/60"
        >
          <span className="sr-only">Loading your toolkit…</span>
        </div>
      )}
      {s.state === "error" && (
        <div
          role="alert"
          className="space-y-3 rounded-lg border-2 border-destructive bg-white p-6 text-center"
        >
          <p className="font-display text-2xl font-bold text-ink">
            {s.kind === "auth" ? "Your sign-in has ended." : "We couldn't load your toolkit."}
          </p>
          <button
            type="button"
            onClick={() => (s.kind === "auth" ? window.location.reload() : s.retry())}
            className="inline-flex min-h-12 items-center rounded-md bg-ink px-5 font-semibold text-white"
          >
            {s.kind === "auth" ? "Sign in again" : "Try again"}
          </button>
        </div>
      )}
      {/* The lead wires onConvert to manual partnership creation. */}
      {s.state === "ready" && <ToolkitApp pack={s.pack} />}
    </div>
  );
}
