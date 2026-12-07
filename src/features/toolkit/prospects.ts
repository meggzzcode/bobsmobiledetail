/**
 * What a researched prospect looks like on screen, plus the "find new partners" helpers.
 * Pure. A prospect is only a researched possibility: nothing here says anyone is interested,
 * contacted or qualified, and a disputed phone number is never chosen for the owner.
 */
import { manualSchema, type ManualInput } from "@/shared/outbound";
import { detailsToVerify, fillTemplate } from "./fill";
import { contextValues } from "./stages";
import type { Prospect, ToolkitPack } from "./types";

export interface ProspectView {
  id: string;
  name: string;
  location: string;
  category: string;
  sourceLink: string | null;
  decisionMaker: string;
  why: string;
  nextAction: string;
  message: { title: string; subject: string; body: string; channel: string } | null;
  toConfirm: string[];
  /** Phone only when sources agree; otherwise null and `phoneNote` explains. */
  phone: string | null;
  phoneNote: string | null;
  email: string | null;
  website: string | null;
  checkedOn: string;
}

const CATEGORY_RULES: [RegExp, string][] = [
  [/apartment/i, "Apartment community"],
  [/single-family|rental home|townhome|build-to-rent|townhouse/i, "Rental home community"],
  [/hoa|homeowner|neighborhood/i, "Neighborhood or HOA"],
  [/office|workplace|employer/i, "Workplace or office park"],
  [/fleet/i, "Small fleet"],
  [/auto|mechanic|repair/i, "Automotive business"],
];

export function categoryOf(propertyType: string): string {
  for (const [re, label] of CATEGORY_RULES) if (re.test(propertyType)) return label;
  return propertyType.split(" (")[0]?.trim() || "Local organization";
}

function nextActionFor(p: Prospect): string {
  const note = p.firstApproachNote ? ` ${p.firstApproachNote}` : "";
  if (p.firstApproach === "phone")
    return p.publicPhone
      ? `Call the office on ${p.publicPhone} and ask who handles resident events or outside vendors.${note}`
      : `Confirm the office phone number on their official website, then call and ask who handles resident events or outside vendors.${note}`;
  if (p.firstApproach === "email")
    return `Email the property manager. Confirm the right address first.${note}`;
  return `Visit the leasing office during office hours and ask who handles resident events or outside vendors.${note}`;
}

function templateIdFor(p: Prospect): string {
  if (p.firstApproach === "phone") return "phone-script";
  if (p.firstApproach === "in-person") return "in-person";
  return /office|workplace|employer/i.test(p.propertyType) ? "email-office" : "email-apartment";
}

export function prospectView(p: Prospect, pack: ToolkitPack): ProspectView {
  const t = pack.templates.find((x) => x.id === templateIdFor(p));
  const values = {
    ...contextValues(pack, {
      organization: p.organization,
      contactName: p.publicContactName ?? "",
      city: p.city,
    }),
    county: p.county,
    propertyType: p.propertyType,
  };
  return {
    id: p.id,
    name: p.organization,
    location: [p.city, p.county ? `${p.county} County` : ""].filter(Boolean).join(", "),
    category: categoryOf(p.propertyType),
    sourceLink: p.website ?? p.verifiedFacts.find((f) => f.sourceUrl)?.sourceUrl ?? null,
    decisionMaker: p.publicContactName ?? p.suggestedDecisionMakerRole,
    why: p.whyMobileDetailingMayFit,
    nextAction: nextActionFor(p),
    message: t
      ? {
          title: t.title,
          channel: t.channel,
          subject: t.subject ? fillTemplate(t.subject, values) : "",
          body: fillTemplate(t.body, values),
        }
      : null,
    toConfirm: detailsToVerify(p),
    phone: p.publicPhone,
    phoneNote: p.phoneNote,
    email: p.publicEmail,
    website: p.website,
    checkedOn: p.checkedOn,
  };
}

/** Same organization, ignoring case, spacing and punctuation. */
export const normalizeOrg = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

// ---- Find new partners: categories and public search links ----
export interface PartnerCategory {
  id: string;
  label: string;
  hint: string;
  query: string;
}
export const PARTNER_CATEGORIES: PartnerCategory[] = [
  {
    id: "apartments",
    label: "Apartment communities",
    hint: "Residents park on site and the office often runs resident events.",
    query: "apartment communities",
  },
  {
    id: "hoa",
    label: "HOAs and neighborhoods",
    hint: "Homeowner associations and managed neighborhoods.",
    query: "homeowners association management",
  },
  {
    id: "rentals",
    label: "Rental home communities",
    hint: "Single-family rental and townhome communities.",
    query: "single family rental community",
  },
  {
    id: "workplaces",
    label: "Workplaces and office parks",
    hint: "Employers with a car park and people who drive every day.",
    query: "office park",
  },
  {
    id: "fleets",
    label: "Small fleets",
    hint: "Contractors, delivery and service companies with a few vehicles. They usually book individually.",
    query: "plumbing HVAC landscaping company",
  },
  {
    id: "automotive",
    label: "Complementary automotive businesses",
    hint: "Mechanics, tire and body shops. They may simply share your link.",
    query: "auto repair shop",
  },
  {
    id: "local",
    label: "Local businesses",
    hint: "Salons, gyms, clinics and shops with regular customers.",
    query: "gym salon clinic",
  },
];

/** "Paulding and Cobb counties and surrounding areas in Georgia" -> a short place for searches. */
export function searchArea(serviceArea: string): string {
  return serviceArea.replace(/\s+and surrounding areas/i, "").trim() || "Georgia";
}

export interface SearchLink {
  label: string;
  href: string;
}
export function searchLinks(c: PartnerCategory, area: string): SearchLink[] {
  const q = encodeURIComponent(`${c.query} near ${area}`);
  return [
    { label: "Local map search", href: `https://www.google.com/maps/search/${q}` },
    {
      label: "Business directory",
      href: `https://www.yelp.com/search?find_desc=${encodeURIComponent(c.query)}&find_loc=${encodeURIComponent(area)}`,
    },
    {
      label: "Official websites",
      href: `https://www.google.com/search?q=${encodeURIComponent(`${c.query} ${area} official website`)}`,
    },
  ];
}
export const chamberDirectoryLink = (area: string): SearchLink => ({
  label: "Local chamber of commerce directory",
  href: `https://www.google.com/search?q=${encodeURIComponent(`${area} chamber of commerce member directory`)}`,
});

// ---- Saving to My partnerships ----
const MAX_NOTE = 1000;

/** Needs only the organization name. Everything else the owner may add later. */
export function newPartnerInput(
  organization: string,
  submissionId: string,
  note = "",
): ManualInput | null {
  const r = manualSchema.safeParse({
    kind: "partnership",
    submissionId,
    name: "",
    org: organization.trim().slice(0, 120),
    phone: "",
    email: "",
    location: "",
    leadSource: "other",
    leadSourceNote: "Added by me",
    note: note.slice(0, MAX_NOTE),
    followUpDate: "",
    stage: "prospect",
  });
  return r.success && r.data.kind === "partnership" && r.data.org ? r.data : null;
}
