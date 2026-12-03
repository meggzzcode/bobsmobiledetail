import type { ToolkitPack } from "../types";
import { CopyButton } from "./CopyButton";

export function GuideTab({ pack }: { pack: ToolkitPack }) {
  return (
    <div className="space-y-6">
      <ul className="space-y-3">
        {pack.guide.map((g) => (
          <li key={g.title} className="rounded-lg border border-line-light bg-white p-4">
            <h3 className="font-display text-[1.3rem] font-bold text-ink">{g.title}</h3>
            <p className="mt-1 whitespace-pre-wrap text-[0.95rem] text-slate/90">{g.body}</p>
          </li>
        ))}
      </ul>

      <section className="space-y-3">
        <h2 className="font-display text-[1.7rem] font-bold text-ink">Handling objections</h2>
        <p className="text-sm text-slate/80">
          Calm, honest answers. Never claim insurance, licences, guarantees or capabilities you
          haven’t confirmed. The “Confirm” list is what to verify first.
        </p>
        <ul className="space-y-2">
          {pack.objections.map((o) => (
            <li key={o.id} className="rounded-lg border border-line-light bg-white">
              <details>
                <summary className="min-h-12 cursor-pointer px-4 py-3 font-semibold text-ink">
                  {o.title}
                </summary>
                <div className="space-y-3 px-4 pb-4">
                  <p className="text-[0.95rem] text-slate/90">{o.response}</p>
                  <div>
                    <h4 className="font-semibold text-ink">Confirm</h4>
                    <ul className="list-disc space-y-1 pl-5 text-sm text-slate/90">
                      {o.confirm.map((c) => (
                        <li key={c}>[confirm: {c}]</li>
                      ))}
                    </ul>
                  </div>
                  <CopyButton text={o.response} label="Copy answer" variant="outlineLight" />
                </div>
              </details>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
