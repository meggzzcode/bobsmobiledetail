/**
 * Toolkit pack schema. The engine and UI know only this shape; everything client-specific
 * (business facts, prospects, wording) arrives as a ToolkitPack, so a new client or industry
 * needs a new pack and no architecture change. See README.md.
 */
import { z } from "zod";

export const TEMPLATE_CATEGORIES = [
  "initial-email",
  "phone",
  "in-person",
  "follow-up",
  "customer",
] as const;
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<TemplateCategory, string> = {
  "initial-email": "First emails",
  phone: "Phone",
  "in-person": "In person",
  "follow-up": "Follow-ups",
  customer: "Customers",
};

const sourcedFact = z.object({ fact: z.string(), sourceUrl: z.string().nullable() });
export type SourcedFact = z.infer<typeof sourcedFact>;

/** A researched organization. Public fields are safe to put in a prompt; `notes`/`followUpNotes` are private. */
export const prospectSchema = z.object({
  id: z.string(),
  organization: z.string(),
  propertyType: z.string(),
  city: z.string(),
  county: z.string(),
  address: z.string().nullable().default(null),
  website: z.string().nullable(),
  /** One clean number, or null when sources conflict (never auto-filled into calls or records). */
  publicPhone: z.string().nullable(),
  /** Shown to the owner, e.g. a conflict between listings. */
  phoneNote: z.string().nullable().default(null),
  publicEmail: z.string().nullable(),
  managementCompany: z.string().nullable().default(null),
  suggestedDecisionMakerRole: z.string(),
  publicContactName: z.string().nullable(),
  verifiedFacts: z.array(sourcedFact),
  amenitiesRelevant: z.array(sourcedFact).default([]),
  assumptions: z.array(z.string()),
  whyMobileDetailingMayFit: z.string(),
  likelyConcerns: z.array(z.string()),
  /** Extra items to confirm before outreach (the UI adds generic ones). */
  detailsToVerify: z.array(z.string()).optional(),
  firstApproach: z.enum(["phone", "email", "in-person"]),
  firstApproachNote: z.string().nullable().default(null),
  checkedOn: z.string(),
  /** PRIVATE: never used by buildPrompt, fill-from-prospect or the convert seed. */
  notes: z.string().optional(),
  followUpNotes: z.string().optional(),
});
export type Prospect = z.infer<typeof prospectSchema>;

const messageTemplate = z.object({
  id: z.string(),
  category: z.enum(TEMPLATE_CATEGORIES),
  title: z.string(),
  channel: z.enum(["email", "sms", "phone", "in-person"]),
  /** Who this is for, in plain words. */
  audience: z.string(),
  whenToUse: z.string(),
  subject: z.string().optional(),
  body: z.string(),
});
export type MessageTemplate = z.infer<typeof messageTemplate>;

const objection = z.object({
  id: z.string(),
  title: z.string(),
  response: z.string(),
  confirm: z.array(z.string()),
});
export type Objection = z.infer<typeof objection>;

const titledBody = z.object({ title: z.string(), body: z.string() });
const checklistGroup = z.object({ title: z.string(), items: z.array(z.string()) });
const flyer = z.object({
  id: z.string(),
  title: z.string(),
  audience: z.string(),
  kind: z.enum(["flyer", "one-pager", "blurb", "instructions"]),
  body: z.string(),
});
export type FlyerResource = z.infer<typeof flyer>;

export const toolkitPackSchema = z.object({
  schemaVersion: z.literal(1),
  packId: z.string(),
  /** True only for the bundled fictional demo pack. */
  isSample: z.boolean(),
  label: z.string(),
  business: z.object({
    name: z.string(),
    ownerFirstName: z.string(),
    phone: z.string(),
    email: z.string(),
    instagram: z.string(),
    serviceArea: z.string(),
    /** Public link to the partnerships page; empty keeps {{partnershipsUrl}} visible to fill in. */
    partnershipsUrl: z.string(),
    /** Public review link; empty keeps {{reviewUrl}} visible. */
    reviewUrl: z.string(),
    pricesConfirmed: z.boolean(),
    services: z.array(z.object({ name: z.string(), fromPrice: z.string(), note: z.string() })),
  }),
  /** The AI assistant prompt with {{placeholders}}; see prompt.ts. */
  promptTemplate: z.string(),
  prospects: z.array(prospectSchema),
  templates: z.array(messageTemplate),
  objections: z.array(objection),
  proposal: z.array(titledBody),
  checklist: z.array(checklistGroup),
  flyers: z.array(flyer),
  /** Pipeline / cadence guidance pages. */
  guide: z.array(titledBody),
  calculatorDefaults: z.object({
    vehicles: z.number(),
    avgPrice: z.number(),
    suppliesPerVehicle: z.number(),
    travelExpense: z.number(),
    laborCost: z.number(),
    otherExpenses: z.number(),
    minutesPerVehicle: z.number(),
    setupMinutes: z.number(),
    travelAdminMinutes: z.number(),
    availableHours: z.number(),
    targetHourly: z.number(),
  }),
});
export type ToolkitPack = z.infer<typeof toolkitPackSchema>;

/** What "Create partnership record" hands to the host app. Public facts only. */
export interface PartnershipSeed {
  organization: string;
  contactPerson: string;
  phone: string;
  email: string;
  source: "Outbound research";
  notes: string;
  stage: "prospect_identified";
}
export type OnConvert = (seed: PartnershipSeed) => void;
