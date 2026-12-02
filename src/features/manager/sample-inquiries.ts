import type { Inquiry, OwnerNotification } from "./types";

/** Fictional demonstration records only — no real people, numbers or addresses. */
export const SAMPLE_INQUIRIES: Inquiry[] = [
  {
    kind: "quote", id: "q-1042", origin: "sample", receivedAt: "2026-12-02T14:12:00-05:00", status: "new", note: "",
    name: "Jordan (sample)", phone: "(770) 555-0142", email: "jordan.sample@example.com", location: "Dallas, GA 30132",
    vehicle: "SUV / Crossover", makeModel: "Honda Pilot", concern: "Pet hair", service: "Thorough Clean", condition: "Lots of dog hair in the third row",
    preferredDate: "Saturday, December 12, 2026", preferredTime: "Morning — 8 AM to 12 PM", flexibleDates: true, recurring: false,
    notes: "Two golden retrievers ride in the back.",
  },
  {
    kind: "quote", id: "q-1041", origin: "sample", receivedAt: "2026-12-01T18:40:00-05:00", status: "new", note: "",
    name: "Taylor (sample)", phone: "(678) 555-0118", email: "taylor.sample@example.com", location: "Hiram, GA",
    vehicle: "Truck / Van", makeModel: "Ford F-150", concern: "Exterior cleaning", service: "Exterior Shine", condition: "",
    preferredDate: "", preferredTime: "Late afternoon — 4 PM to 6 PM", flexibleDates: false, recurring: true, notes: "",
  },
  {
    kind: "partnership", id: "p-207", origin: "sample", receivedAt: "2026-11-30T10:05:00-05:00", status: "contacted", note: "Left a voicemail — try again Thursday.",
    name: "Morgan (sample)", phone: "(770) 555-0177", email: "morgan.sample@example.com", location: "Powder Springs, GA",
    org: "Sample Oaks Apartments", propertyType: "Apartment community", arrangement: "One service day", timeframe: "Early spring", interest: "About 20–30 residents",
    notes: "Residents have asked about car care on site.",
  },
  {
    kind: "quote", id: "q-1039", origin: "sample", receivedAt: "2026-11-28T09:22:00-05:00", status: "quoted", note: "Sent price range by text.",
    name: "Casey (sample)", phone: "(404) 555-0109", email: "casey.sample@example.com", location: "30064",
    vehicle: "Truck / Van", makeModel: "", concern: "Stains, spills and crumbs", service: "Interior Refresh", condition: "Juice stains on second-row seats",
    preferredDate: "", preferredTime: "", flexibleDates: true, recurring: false, notes: "",
  },
  {
    kind: "quote", id: "q-1033", origin: "sample", receivedAt: "2026-11-21T16:48:00-05:00", status: "completed", note: "",
    name: "Riley (sample)", phone: "(770) 555-0163", email: "riley.sample@example.com", location: "Marietta, GA",
    vehicle: "Car / Sedan", makeModel: "Toyota Camry", concern: "Interior refresh", service: "Interior Refresh", condition: "",
    preferredDate: "", preferredTime: "", flexibleDates: false, recurring: false, notes: "",
  },
];

export const SAMPLE_NOTIFICATIONS: OwnerNotification[] = [
  { id: "n-1", inquiryId: "q-1042", title: "New detailing quote request", body: "A new customer inquiry is waiting. Tap to review the details.", at: "2026-12-02T14:12:00-05:00", read: false },
  { id: "n-2", inquiryId: "q-1041", title: "New detailing quote request", body: "A new customer inquiry is waiting. Tap to review the details.", at: "2026-12-01T18:40:00-05:00", read: true },
];
