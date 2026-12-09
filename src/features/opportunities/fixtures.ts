/**
 * Demonstration-only sample customers for Customer Opportunities. Everything is fictional and built
 * from today's Georgia date, so the demo always shows the same relative situations. They live only in
 * this module's memory; the demo never reads or writes live data.
 */
import { addDaysLocal } from "@/features/scheduling";
import type { EngineRecord, EngineState } from "@/shared/opportunities";

export interface DemoContact {
  phone: string;
  email: string;
  /** The owner's existing private note for that record (shown read-only, never duplicated). */
  note: string;
}

export interface DemoFixtures {
  records: EngineRecord[];
  state: EngineState;
  contacts: Record<string, DemoContact>;
}

type Base = Pick<EngineRecord, "id" | "name" | "vehicle"> & Partial<EngineRecord>;

function rec(b: Base): EngineRecord {
  return {
    kind: "quote",
    status: "completed",
    phoneNorm: "",
    emailNorm: "",
    hasPhone: true,
    hasEmail: false,
    hasUpcomingAppointment: false,
    hasUpcomingMaintenanceAppointment: false,
    restricted: false,
    ...b,
  };
}

export function buildDemoFixtures(today: string): DemoFixtures {
  const ago = (n: number) => addDaysLocal(today, -n);
  const ahead = (n: number) => addDaysLocal(today, n);

  const records: EngineRecord[] = [
    // Completed job long ago: returning customer.
    rec({
      id: "opp-demo-1",
      name: "Riley Sample",
      vehicle: "Sample SUV",
      phoneNorm: "+15550100001",
      contactPreference: "text",
      completedOn: ago(94),
      completedService: "Full detail",
      completedAmountCents: 18000,
    }),
    // Said they want regular maintenance; last job a month ago.
    rec({
      id: "opp-demo-2",
      name: "Morgan Example",
      vehicle: "Sample sedan",
      phoneNorm: "+15550100002",
      hasEmail: true,
      emailNorm: "morgan.example@example.invalid",
      contactPreference: "call",
      completedOn: ago(33),
      completedService: "Interior and exterior detail",
      completedAmountCents: 15000,
      recurringInterest: true,
    }),
    // A quote the owner gave, with no appointment yet.
    rec({
      id: "opp-demo-3",
      name: "Casey Demoson",
      vehicle: "Sample truck",
      status: "quoted",
      hasPhone: false,
      hasEmail: true,
      emailNorm: "casey.demoson@example.invalid",
      contactPreference: "email",
      quoteCommunicatedOn: ago(9),
      quoteAmountCents: 22500,
    }),
    // Asked about a second vehicle.
    rec({
      id: "opp-demo-4",
      name: "Taylor Placeholder",
      vehicle: "Sample coupe",
      phoneNorm: "+15550100004",
      contactPreference: "text",
      completedOn: ago(21),
      completedService: "Exterior wash and wax",
      completedAmountCents: 9000,
      additionalVehicleInterest: true,
    }),
    // A community partner whose last visit was a while ago. Uses the sample partnership p-207 so the
    // "My partnerships" link and the partnership page both exist in the demo.
    rec({
      id: "p-207",
      name: "Sample Oaks Apartments",
      vehicle: "",
      kind: "partnership",
      status: "agreed",
      phoneNorm: "+15550100005",
      contactPreference: "call",
      lastCompletedVisitOn: ago(75),
      hasUpcomingVisit: false,
      partnershipEnded: false,
    }),
    // Job finished two days ago: a good moment to ask for a review.
    rec({
      id: "opp-demo-6",
      name: "Avery Testwell",
      vehicle: "Sample hatchback",
      phoneNorm: "+15550100006",
      contactPreference: "text",
      completedOn: ago(2),
      completedService: "Interior detail",
      completedAmountCents: 12000,
    }),
    // More than one reason: long since the last job AND wants maintenance.
    rec({
      id: "opp-demo-7",
      name: "Drew Samplewood",
      vehicle: "Sample minivan",
      phoneNorm: "+15550100007",
      hasEmail: true,
      emailNorm: "drew.samplewood@example.invalid",
      contactPreference: "text",
      completedOn: ago(102),
      completedService: "Full detail",
      completedAmountCents: 20000,
      recurringInterest: true,
    }),
    // The owner already dismissed this one.
    rec({
      id: "opp-demo-8",
      name: "Quinn Exampleton",
      vehicle: "Sample wagon",
      phoneNorm: "+15550100008",
      completedOn: ago(130),
      completedService: "Exterior detail",
      completedAmountCents: 11000,
    }),
    // A quote that was put off for a few days.
    rec({
      id: "opp-demo-9",
      name: "Sky Fakename",
      vehicle: "Sample convertible",
      status: "quoted",
      phoneNorm: "+15550100009",
      contactPreference: "text",
      quoteCommunicatedOn: ago(12),
      quoteAmountCents: 30000,
    }),
    // Asked not to be suggested for promotional contact: never listed.
    rec({
      id: "opp-demo-10",
      name: "Reese Nevermind",
      vehicle: "Sample van",
      phoneNorm: "+15550100010",
      completedOn: ago(110),
      completedService: "Full detail",
      completedAmountCents: 17000,
      restricted: true,
    }),
  ];

  return {
    records,
    state: {
      byKey: {
        [`returning:opp-demo-8:${ago(130)}`]: { state: "dismissed" },
        [`quote:opp-demo-9:${ago(12)}`]: { state: "snoozed", untilDate: ahead(5) },
      },
    },
    contacts: {
      "opp-demo-1": {
        phone: "(555) 010-0001",
        email: "",
        note: "Sample note: prefers weekday mornings.",
      },
      "opp-demo-2": { phone: "(555) 010-0002", email: "morgan.example@example.invalid", note: "" },
      "opp-demo-3": {
        phone: "",
        email: "casey.demoson@example.invalid",
        note: "Sample note: asked about ceramic coating.",
      },
      "opp-demo-4": { phone: "(555) 010-0004", email: "", note: "" },
      "p-207": { phone: "(555) 010-0005", email: "", note: "" },
      "opp-demo-6": { phone: "(555) 010-0006", email: "", note: "" },
      "opp-demo-7": { phone: "(555) 010-0007", email: "drew.samplewood@example.invalid", note: "" },
      "opp-demo-8": { phone: "(555) 010-0008", email: "", note: "" },
      "opp-demo-9": { phone: "(555) 010-0009", email: "", note: "" },
      "opp-demo-10": { phone: "(555) 010-0010", email: "", note: "" },
    },
  };
}
