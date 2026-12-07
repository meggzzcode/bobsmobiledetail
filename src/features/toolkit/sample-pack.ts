/**
 * Bundled DEMO pack: clearly fictional prospects only. The real pack lives in
 * clients/bobs-mobile-detail/pack.json and is never imported by the app (see README there).
 */
import { detailingContent } from "./content/mobile-detailing";
import type { ToolkitPack } from "./types";

export const SAMPLE_PACK: ToolkitPack = {
  schemaVersion: 1,
  packId: "sample",
  isSample: true,
  label: "Sample pack (fictional prospects)",
  business: {
    name: "Bob's Mobile Detail Service",
    ownerFirstName: "Bob",
    phone: "(770) 546-4494",
    email: "bobsmobiledetailservice@gmail.com",
    instagram: "@bobsmobiledetailservice",
    serviceArea: "Paulding and Cobb counties and surrounding areas in Georgia",
    partnershipsUrl: "",
    reviewUrl: "",
    pricesConfirmed: false,
    services: [
      {
        name: "Exterior Shine",
        fromPrice: "from $75 [confirm price: staging price, owner approval pending]",
        note: "",
      },
      {
        name: "Interior Refresh",
        fromPrice: "from $125 [confirm price: staging price, owner approval pending]",
        note: "",
      },
      {
        name: "Thorough Clean",
        fromPrice: "from $175 [confirm price: staging price, owner approval pending]",
        note: "",
      },
    ],
  },
  ...detailingContent,
  prospects: [
    {
      id: "example-apartments",
      organization: "Example Apartments",
      propertyType: "Apartment community (fictional example)",
      city: "Exampleville",
      county: "Sample",
      address: null,
      website: "https://example.com/example-apartments",
      publicPhone: "(555) 010-0100",
      phoneNote: null,
      publicEmail: null,
      managementCompany: "Example Management (fictional)",
      suggestedDecisionMakerRole: "Community manager",
      publicContactName: null,
      verifiedFacts: [
        {
          fact: "Fictional sample fact: the community has a resident parking lot.",
          sourceUrl: "https://example.com/example-apartments",
        },
      ],
      amenitiesRelevant: [{ fact: "Fictional sample amenity: clubhouse.", sourceUrl: null }],
      assumptions: ["ASSUMPTION (sample): vendor approval may be needed."],
      whyMobileDetailingMayFit:
        "Sample text: a community with resident parking may be open to a convenience day. Interest is unknown.",
      likelyConcerns: ["Vendor approval", "Water and runoff rules"],
      firstApproach: "phone",
      firstApproachNote: "Sample: call the leasing office first.",
      checkedOn: "2026-01-01",
      notes: "PRIVATE sample note that must never appear in a message.",
      followUpNotes: "PRIVATE sample follow-up note.",
    },
    {
      id: "sample-office-park",
      organization: "Sample Office Park",
      propertyType: "Office park (fictional example)",
      city: "Exampleville",
      county: "Sample",
      address: null,
      website: null,
      publicPhone: null,
      phoneNote: "Sample: two listings show different numbers, so none is used until confirmed.",
      publicEmail: null,
      managementCompany: null,
      suggestedDecisionMakerRole: "Property manager",
      publicContactName: null,
      verifiedFacts: [],
      amenitiesRelevant: [],
      assumptions: ["ASSUMPTION (sample): management company unknown."],
      whyMobileDetailingMayFit: "Sample text: employees who commute may value on-site car care.",
      likelyConcerns: ["Unknown decision-maker"],
      firstApproach: "in-person",
      firstApproachNote: null,
      checkedOn: "2026-01-01",
    },
  ],
};
