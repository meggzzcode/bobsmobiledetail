import { useState } from "react";
import { fillFor } from "../fill";
import type { Prospect, ToolkitPack } from "../types";
import { CopyButton } from "./CopyButton";

function Block({ title, sub, text }: { title: string; sub?: string; text: string }) {
  return (
    <li className="space-y-2 rounded-lg border border-line-light bg-white p-4">
      <h3 className="font-display text-[1.3rem] font-bold leading-tight text-ink">{title}</h3>
      {sub && <p className="text-sm text-slate/80">{sub}</p>}
      <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-secondary p-3 font-sans text-[0.95rem] leading-relaxed text-ink">
        {text}
      </pre>
      <CopyButton text={text} />
    </li>
  );
}

type Section = "proposal" | "checklist" | "flyers";

export function MaterialsTab({ pack, prospect }: { pack: ToolkitPack; prospect: Prospect | null }) {
  const [sec, setSec] = useState<Section>("proposal");
  const fill = (s: string) => fillFor(s, pack, prospect);
  const proposalText = pack.proposal.map((s) => `${fill(s.title)}\n${fill(s.body)}`).join("\n\n");
  const checklistText = pack.checklist
    .map((g) => `${g.title}\n${g.items.map((i) => `[ ] ${i}`).join("\n")}`)
    .join("\n\n");
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Materials" className="flex flex-wrap gap-2">
        {(
          [
            ["proposal", "Proposal"],
            ["checklist", "Service-day checklist"],
            ["flyers", "Flyers and posts"],
          ] as [Section, string][]
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            aria-pressed={sec === k}
            onClick={() => setSec(k)}
            className={`min-h-11 rounded-md border px-4 text-sm font-semibold ${sec === k ? "border-ink bg-ink text-white" : "border-ink/25 text-ink"}`}
          >
            {l}
          </button>
        ))}
      </div>
      <p className="text-sm text-slate/80">
        Text only. Anything marked [confirm: …] or “subject to agreement” still needs your decision.
        Nothing is sent or posted from here.
      </p>

      {sec === "proposal" && (
        <div className="space-y-3">
          <ol className="space-y-3">
            {pack.proposal.map((s, i) => (
              <li key={s.title} className="rounded-lg border border-line-light bg-white p-4">
                <h3 className="font-display text-[1.25rem] font-bold text-ink">
                  {i + 1}. {fill(s.title)}
                </h3>
                <p className="mt-1 whitespace-pre-wrap text-[0.95rem] text-slate/90">
                  {fill(s.body)}
                </p>
              </li>
            ))}
          </ol>
          <CopyButton text={proposalText} label="Copy whole proposal" />
        </div>
      )}

      {sec === "checklist" && (
        <div className="space-y-3">
          {pack.checklist.map((g) => (
            <fieldset key={g.title} className="rounded-lg border border-line-light bg-white p-4">
              <legend className="px-1 font-display text-xl font-bold text-ink">{g.title}</legend>
              <ul>
                {g.items.map((it) => (
                  <li key={it}>
                    <label className="flex min-h-11 items-start gap-3 py-2">
                      <input
                        type="checkbox"
                        className="mt-0.5 size-6 shrink-0 accent-[var(--teal-deep)]"
                      />
                      <span className="text-ink">{it}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          ))}
          <p className="text-xs text-slate/70">
            Tick marks are for this visit only and are not saved.
          </p>
          <CopyButton text={checklistText} label="Copy checklist" />
        </div>
      )}

      {sec === "flyers" && (
        <ul className="space-y-3">
          {pack.flyers.map((f) => (
            <Block key={f.id} title={f.title} sub={`For: ${f.audience}`} text={fill(f.body)} />
          ))}
        </ul>
      )}
    </div>
  );
}
