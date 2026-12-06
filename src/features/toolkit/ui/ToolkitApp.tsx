import { useState } from "react";
import type { OnConvert, ToolkitPack } from "../types";
import { CalculatorTab } from "./CalculatorTab";
import { GuideTab } from "./GuideTab";
import { MaterialsTab } from "./MaterialsTab";
import { MessagesTab } from "./MessagesTab";
import { ProspectsTab } from "./ProspectsTab";
import { PromptTab } from "./PromptTab";

const TABS = [
  ["prospects", "Prospects"],
  ["messages", "Messages"],
  ["prompt", "AI prompt"],
  ["materials", "Materials"],
  ["calculator", "Calculator"],
  ["guide", "Guide"],
] as const;
type Tab = (typeof TABS)[number][0];

/** Reusable toolkit shell. All content comes from `pack`; `onConvert` is injected by the host app. */
export function ToolkitApp({
  pack,
  onConvert,
}: {
  pack: ToolkitPack;
  onConvert?: OnConvert | undefined;
}) {
  const [tab, setTab] = useState<Tab>("prospects");
  const [selectedId, setSelectedId] = useState<string | null>(pack.prospects[0]?.id ?? null);
  const prospect = pack.prospects.find((p) => p.id === selectedId) ?? null;
  return (
    <div className="space-y-5">
      <p className="rounded-lg border border-line-light bg-white p-3 text-sm text-slate">
        Private to you. Nothing in this toolkit is sent automatically: you copy, review and send
        everything yourself.
        {pack.isSample && " This is a sample pack with fictional prospects."}
      </p>

      <div
        role="tablist"
        aria-label="Grow my business"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
      >
        {TABS.map(([k, l]) => (
          <button
            key={k}
            role="tab"
            id={`tk-tab-${k}`}
            aria-selected={tab === k}
            aria-controls={`tk-panel-${k}`}
            type="button"
            onClick={() => setTab(k)}
            className={`min-h-11 shrink-0 rounded-md border px-4 text-sm font-semibold ${tab === k ? "border-teal-deep bg-teal-deep text-white" : "border-ink/25 bg-white text-ink"}`}
          >
            {l}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`tk-panel-${tab}`} aria-labelledby={`tk-tab-${tab}`}>
        {tab === "prospects" && (
          <ProspectsTab
            prospects={pack.prospects}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onConvert={onConvert}
          />
        )}
        {tab === "messages" && <MessagesTab pack={pack} prospect={prospect} />}
        {tab === "prompt" && <PromptTab pack={pack} prospect={prospect} />}
        {tab === "materials" && <MaterialsTab pack={pack} prospect={prospect} />}
        {tab === "calculator" && <CalculatorTab pack={pack} />}
        {tab === "guide" && <GuideTab pack={pack} />}
      </div>
    </div>
  );
}
