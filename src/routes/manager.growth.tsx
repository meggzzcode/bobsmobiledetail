import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { managerHead } from "@/components/manager/ui";
import { DEMO_MODE } from "@/config/demo";
import { useAddRecord } from "@/features/manager/source";
import { seedToManualInput } from "@/features/manager/convert";
import type { PartnershipSeed } from "@/features/toolkit/types";
import { useToolkitPack } from "@/features/toolkit/source";
import { ToolkitApp } from "@/features/toolkit/ui/ToolkitApp";

export const Route = createFileRoute("/manager/growth")({
  head: () => managerHead("Grow my business"),
  component: GrowthPage,
});

function GrowthPage() {
  const s = useToolkitPack();
  const { add, saving } = useAddRecord();
  const navigate = useNavigate();
  const [failed, setFailed] = useState("");
  // One id per prospect: a double tap or a retry after a slow connection creates ONE record.
  const ids = useRef(new Map<string, string>());
  async function convert(seed: PartnershipSeed) {
    if (saving) return;
    setFailed("");
    const key = `${seed.organization}|${seed.contactPerson}`;
    if (!ids.current.has(key)) ids.current.set(key, crypto.randomUUID());
    const input = seedToManualInput(seed, ids.current.get(key)!);
    if (!input) {
      setFailed("That prospect doesn't have enough details to make a record.");
      return;
    }
    try {
      const rec = await add(input);
      ids.current.delete(key);
      if (DEMO_MODE) void navigate({ to: "/manager/inquiries/$id", params: { id: rec.id } });
      else void navigate({ to: "/manager/inquiry", search: { id: rec.id } });
    } catch {
      setFailed(
        "The record was not saved. Check your connection and try again; nothing was created twice.",
      );
    }
  }
  return (
    <div className="space-y-6 lg:max-w-4xl">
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
      {failed && (
        <p role="alert" className="rounded-lg border-2 border-destructive bg-white p-4 text-ink">
          {failed}
        </p>
      )}
      {s.state === "ready" && <ToolkitApp pack={s.pack} onConvert={(seed) => void convert(seed)} />}
    </div>
  );
}
