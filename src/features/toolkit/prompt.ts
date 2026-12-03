import { businessValues, fillTemplate, promptProspectValues } from "./fill";
import type { Prospect, ToolkitPack } from "./types";

/**
 * Pure. Builds the AI assistant prompt from the pack's template, the business facts and (optionally)
 * a prospect's PUBLIC fields. Private fields (notes, follow-up notes, customer records, credentials)
 * are never read. With no prospect, the prospect placeholders stay visible for the owner to fill in.
 */
export function buildPrompt(pack: ToolkitPack, prospect?: Prospect | null): string {
  return fillTemplate(pack.promptTemplate, {
    ...businessValues(pack),
    ...(prospect ? promptProspectValues(prospect) : {}),
  });
}
