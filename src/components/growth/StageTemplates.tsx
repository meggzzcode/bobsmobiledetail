import { MessageSquare } from "lucide-react";
import { btn } from "@/components/site/btn";
import { smsUrl } from "@/features/scheduling";
import {
  STAGE_GROUP_LABEL,
  groupForStage,
  resourcesForStage,
  type PartnerContext,
  type Resource,
} from "@/features/toolkit/stages";
import type { ToolkitPack } from "@/features/toolkit/types";
import type { PartnerStageId } from "@/shared/outbound";
import { ActionRow } from "./kit";

export function ResourceCard({
  r,
  phone,
  email,
}: {
  r: Resource;
  phone?: string | undefined;
  email?: string | undefined;
}) {
  const sms = r.channel === "sms" && phone;
  return (
    <li className="rounded-lg border border-line-light bg-white" data-testid="resource">
      <details>
        <summary className="min-h-12 cursor-pointer px-4 py-3 font-semibold text-ink">
          {r.title}
        </summary>
        <div className="space-y-3 px-4 pb-4">
          {r.hint && <p className="text-sm text-slate">{r.hint}</p>}
          {r.subject && (
            <p className="text-sm">
              <span className="font-semibold text-ink">Subject: </span>
              {r.subject}
            </p>
          )}
          <pre
            tabIndex={0}
            className="max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-secondary p-3 font-sans text-[0.95rem] leading-relaxed text-ink"
          >
            {r.body}
          </pre>
          {r.missing.length > 0 && (
            <p className="text-sm text-slate">
              Fill in before you send:{" "}
              {r.missing.map((k) => (
                <code key={k} className="mr-1 rounded bg-secondary px-1">{`{{${k}}}`}</code>
              ))}
            </p>
          )}
          <ActionRow
            text={r.body}
            subject={r.channel === "email" ? r.subject : ""}
            phone={r.channel === "phone" || r.channel === "in-person" ? (phone ?? "") : ""}
            email={r.channel === "email" ? (email ?? "") : null}
            title={r.title}
          />
          {sms && (
            <a href={smsUrl(phone)} className={btn({ variant: "outlineLight", size: "sm" })}>
              <MessageSquare className="size-4" aria-hidden="true" />
              Text
            </a>
          )}
        </div>
      </details>
    </li>
  );
}

/** Only the messages that fit where this partnership is now. Nothing is ever sent from here. */
export function StageTemplates({
  pack,
  stage,
  ctx,
  phone,
  email,
}: {
  pack: ToolkitPack;
  stage: PartnerStageId;
  ctx: PartnerContext;
  phone?: string | undefined;
  email?: string | undefined;
}) {
  const list = resourcesForStage(pack, stage, ctx);
  if (!list.length) return null;
  return (
    <div className="space-y-2" data-testid="stage-templates">
      <h3 className="font-semibold text-ink">{STAGE_GROUP_LABEL[groupForStage(stage)]}</h3>
      <p className="text-sm text-slate">
        Edit anything before you use it. Copy and Share only put the text on your phone; Call and
        Email open your own apps. Nothing is sent for you.
      </p>
      <ul className="space-y-2">
        {list.map((r) => (
          <ResourceCard key={r.id} r={r} phone={phone} email={email} />
        ))}
      </ul>
    </div>
  );
}
