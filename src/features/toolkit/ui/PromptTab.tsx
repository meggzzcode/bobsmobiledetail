import { ExternalLink } from "lucide-react";
import { useMemo } from "react";
import { btn } from "@/components/site/btn";
import { buildPrompt } from "../prompt";
import type { Prospect, ToolkitPack } from "../types";
import { CopyButton } from "./CopyButton";

export const CHATGPT_URL = "https://chatgpt.com/";

export function PromptTab({ pack, prospect }: { pack: ToolkitPack; prospect: Prospect | null }) {
  const prompt = useMemo(() => buildPrompt(pack, prospect), [pack, prospect]);
  return (
    <div className="space-y-4">
      <p className="rounded-lg border border-line-light bg-white p-4 text-slate/90">
        This prompt turns an AI chat into a partnership assistant.{" "}
        <strong>Nothing is sent automatically.</strong> You copy the prompt, open ChatGPT yourself
        and paste it in. It contains your public business details
        {prospect ? ` and public information about ${prospect.organization}` : ""}; it never
        includes private notes or customer details.
      </p>
      <p className="text-sm text-slate/80">
        {prospect
          ? `Filled for: ${prospect.organization}. Choose another in Prospects.`
          : "No prospect selected: the prospect lines are left as {{placeholders}} for you to fill in, and the assistant will ask which organization to start with."}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton text={prompt} label="Copy prompt" />
        <a
          href={CHATGPT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={btn({ variant: "outlineLight", size: "sm" }) + " min-h-11"}
        >
          Open ChatGPT
          <ExternalLink className="size-4" aria-hidden="true" />
        </a>
      </div>
      <pre
        data-testid="prompt-text"
        className="max-h-[32rem] overflow-auto whitespace-pre-wrap rounded-lg bg-secondary p-4 font-sans text-sm leading-relaxed text-ink"
      >
        {prompt}
      </pre>
    </div>
  );
}
