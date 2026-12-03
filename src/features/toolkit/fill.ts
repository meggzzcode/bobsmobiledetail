import type { PartnershipSeed, Prospect, ToolkitPack } from "./types";

export type Values = Record<string, string | null | undefined>;

const PLACEHOLDER = /\{\{\s*([A-Za-z][A-Za-z0-9_]*)\s*\}\}/g;

/** Replaces {{name}} with a value. Unknown or empty values leave the placeholder visible. */
export function fillTemplate(text: string, values: Values): string {
  return text.replace(PLACEHOLDER, (whole, key: string) => {
    const v = Object.prototype.hasOwnProperty.call(values, key) ? values[key] : undefined;
    return typeof v === "string" && v.trim() !== "" ? v : `{{${key}}}`;
  });
}

/** Distinct placeholder names still present in a text. */
export function listPlaceholders(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(PLACEHOLDER)) out.add(m[1] as string);
  return [...out];
}

export function businessValues(pack: ToolkitPack): Values {
  const b = pack.business;
  const services = b.services
    .map(
      (s) => `- ${s.name}${s.fromPrice ? ` (${s.fromPrice})` : ""}${s.note ? `: ${s.note}` : ""}`,
    )
    .join("\n");
  return {
    services,
    ownerName: b.ownerFirstName,
    businessName: b.name,
    phone: b.phone,
    email: b.email,
    instagram: b.instagram,
    serviceArea: b.serviceArea,
    partnershipsUrl: b.partnershipsUrl,
    reviewUrl: b.reviewUrl,
  };
}

/** Only PUBLIC prospect fields. Notes, follow-up notes and customer records never enter here. */
export function prospectValues(p: Prospect): Values {
  return {
    managerName: p.publicContactName,
    propertyName: p.organization,
    city: p.city,
    county: p.county,
    propertyType: p.propertyType,
  };
}

function facts(list: { fact: string; sourceUrl: string | null }[], none: string): string {
  if (!list.length) return `- ${none}`;
  return list.map((f) => `- ${f.fact}${f.sourceUrl ? ` (source: ${f.sourceUrl})` : ""}`).join("\n");
}

/** Values for the "Prospect details (public information only)" block of the AI prompt. */
export function promptProspectValues(p: Prospect): Values {
  return {
    prospectName: p.organization,
    prospectType: p.propertyType,
    prospectCity: [p.city, p.county ? `${p.county} County` : ""].filter(Boolean).join(", "),
    prospectWebsite: p.website ?? "Not found",
    prospectPhone:
      p.publicPhone ?? "No reliable public phone confirmed (sources conflict or none found)",
    prospectEmail: p.publicEmail ?? "No public email found",
    prospectContact:
      p.publicContactName ?? `Not found (likely role: ${p.suggestedDecisionMakerRole})`,
    prospectVerifiedFacts: facts(
      [...p.verifiedFacts, ...p.amenitiesRelevant],
      "None recorded; verify everything",
    ),
    prospectAssumptions: p.assumptions.length
      ? p.assumptions.map((a) => `- ${a}`).join("\n")
      : "- None recorded",
  };
}

export function fillFor(text: string, pack: ToolkitPack, prospect?: Prospect | null): string {
  return fillTemplate(text, {
    ...businessValues(pack),
    ...(prospect ? prospectValues(prospect) : {}),
  });
}

export const GENERIC_VERIFY = [
  "Who makes decisions about outside vendors (name and role)",
  "Whether outside vendors or resident-perk events are allowed, and what approval is needed",
  "What insurance paperwork they would ask for [confirm: what Bob can provide]",
  "Where water, power, parking and drainage rules allow a service day",
  "Any phone numbers or emails that conflict across sources",
];

export function detailsToVerify(p: Prospect): string[] {
  const phone = p.phoneNote && !p.publicPhone ? [`Phone: ${p.phoneNote}`] : [];
  return [
    ...phone,
    ...(p.detailsToVerify ?? []),
    ...p.likelyConcerns.map((c) => `Check: ${c}`),
    ...GENERIC_VERIFY,
  ];
}

/** Partnership-record seed from PUBLIC facts only. */
export function toPartnershipSeed(p: Prospect): PartnershipSeed {
  const lines = [
    "Potential opportunity from outbound research. Not yet contacted. Not a customer or partner.",
    `${p.propertyType} in ${p.city}${p.county ? `, ${p.county} County` : ""}.`,
    ...(p.website ? [`Website: ${p.website}`] : []),
    ...(p.verifiedFacts.length
      ? [
          "Public facts:",
          ...p.verifiedFacts.map((f) => `- ${f.fact}${f.sourceUrl ? ` (${f.sourceUrl})` : ""}`),
        ]
      : []),
    `Checked ${p.checkedOn}. Confirm details before outreach.`,
  ];
  return {
    organization: p.organization,
    contactPerson: p.publicContactName ?? "",
    phone: p.publicPhone ?? "",
    email: p.publicEmail ?? "",
    source: "Outbound research",
    notes: lines.join("\n"),
    stage: "prospect_identified",
  };
}
