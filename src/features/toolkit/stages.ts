/**
 * Stage-aware wording. Instead of one long script library, each partnership shows only the messages
 * that fit where it is right now. Pure; nothing here sends anything.
 */
import type { PartnerStageId } from "@/shared/outbound";
import { businessValues, fillTemplate, listPlaceholders, type Values } from "./fill";
import type { MessageTemplate, ToolkitPack } from "./types";

export type StageGroup = "first-contact" | "follow-up" | "conversation" | "active" | "reconnect";

export const STAGE_GROUP_LABEL: Record<StageGroup, string> = {
  "first-contact": "Reach out for the first time",
  "follow-up": "Follow up",
  conversation: "Keep the conversation going",
  active: "Working together",
  reconnect: "Reconnect later",
};

export function groupForStage(stage: PartnerStageId): StageGroup {
  switch (stage) {
    case "prospect":
      return "first-contact";
    case "outreach_sent":
      return "follow-up";
    case "in_conversation":
    case "interested":
      return "conversation";
    case "service_day_agreed":
    case "active":
      return "active";
    case "not_proceeding":
      return "reconnect";
  }
}

const FOLLOW_UP_IDS = ["fu-no-response", "fu-second"];
const CONVERSATION_IDS = ["fu-interest", "fu-info-request", "fu-thank-you"];
const ACTIVE_IDS = ["fu-after-first-day", "fu-thank-you"];
const RECONNECT_IDS = ["fu-reconnect"];

function messageGroup(t: MessageTemplate): StageGroup | null {
  if (t.category === "initial-email" || t.category === "phone" || t.category === "in-person")
    return "first-contact";
  if (FOLLOW_UP_IDS.includes(t.id)) return "follow-up";
  if (CONVERSATION_IDS.includes(t.id)) return "conversation";
  if (ACTIVE_IDS.includes(t.id)) return "active";
  if (RECONNECT_IDS.includes(t.id)) return "reconnect";
  return null; // customer templates live under "Promote your business"
}

export type ResourceKind = "message" | "proposal" | "faq" | "checklist" | "announcement";
export interface Resource {
  id: string;
  kind: ResourceKind;
  title: string;
  hint: string;
  channel: "email" | "sms" | "phone" | "in-person" | "text";
  subject: string;
  body: string;
  /** Placeholders still left for the owner to fill in. */
  missing: string[];
}

export interface PartnerContext {
  organization: string;
  contactName: string;
  city: string;
}

export function contextValues(pack: ToolkitPack, ctx: PartnerContext): Values {
  return {
    ...businessValues(pack),
    propertyName: ctx.organization,
    managerName: ctx.contactName.trim().split(/\s+/)[0] ?? "",
    city: ctx.city,
  };
}

function make(
  r: Omit<Resource, "missing" | "subject"> & { subject?: string },
  values: Values,
): Resource {
  const subject = r.subject ? fillTemplate(r.subject, values) : "";
  const body = fillTemplate(r.body, values);
  return {
    ...r,
    subject,
    body,
    missing: listPlaceholders(`${subject}\n${body}`),
  };
}

/** Everything useful right now for a partnership at `stage`. */
export function resourcesForStage(
  pack: ToolkitPack,
  stage: PartnerStageId,
  ctx: PartnerContext,
): Resource[] {
  const group = groupForStage(stage);
  const values = contextValues(pack, ctx);
  const out: Resource[] = pack.templates
    .filter((t) => messageGroup(t) === group)
    .map((t) =>
      make(
        {
          id: t.id,
          kind: "message",
          title: t.title,
          hint: t.whenToUse,
          channel: t.channel,
          ...(t.subject ? { subject: t.subject } : {}),
          body: t.body,
        },
        values,
      ),
    );
  if (group === "conversation") {
    const text = pack.proposal.map((s) => `${s.title}\n${s.body}`).join("\n\n");
    out.push(
      make(
        {
          id: "proposal",
          kind: "proposal",
          title: "Short proposal",
          hint: "Send when they ask for details in writing. Anything not yet agreed is marked.",
          channel: "text",
          body: text,
        },
        values,
      ),
    );
    for (const o of pack.objections)
      out.push(
        make(
          {
            id: `faq-${o.id}`,
            kind: "faq",
            title: o.title,
            hint: `Check first: ${o.confirm.join("; ")}`,
            channel: "text",
            body: o.response,
          },
          values,
        ),
      );
  }
  if (group === "active") {
    out.push(
      make(
        {
          id: "checklist",
          kind: "checklist",
          title: "Visit-day checklist",
          hint: "Before, during and after a visit.",
          channel: "text",
          body: pack.checklist
            .map((g) => `${g.title}\n${g.items.map((i) => `- ${i}`).join("\n")}`)
            .join("\n\n"),
        },
        values,
      ),
    );
    for (const f of pack.flyers.filter((x) => x.kind === "blurb"))
      out.push(
        make(
          {
            id: f.id,
            kind: "announcement",
            title: f.title,
            hint: `For: ${f.audience}`,
            channel: "text",
            body: f.body,
          },
          values,
        ),
      );
  }
  return out;
}

/** Review and referral requests for customers (shown under "Promote your business"). */
export function customerResources(pack: ToolkitPack): Resource[] {
  const values = businessValues(pack);
  return pack.templates
    .filter((t) => t.category === "customer")
    .map((t) =>
      make(
        {
          id: t.id,
          kind: "message",
          title: t.title,
          hint: t.whenToUse,
          channel: t.channel,
          ...(t.subject ? { subject: t.subject } : {}),
          body: t.body,
        },
        values,
      ),
    );
}

/** Property-manager one-pager and similar handouts. */
export function handouts(pack: ToolkitPack, ctx: PartnerContext): Resource[] {
  const values = contextValues(pack, ctx);
  return pack.flyers
    .filter((f) => f.kind === "one-pager")
    .map((f) =>
      make(
        {
          id: f.id,
          kind: "announcement",
          title: f.title,
          hint: `For: ${f.audience}`,
          channel: "text",
          body: f.body,
        },
        values,
      ),
    );
}
