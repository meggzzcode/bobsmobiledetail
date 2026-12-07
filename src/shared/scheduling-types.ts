/**
 * CONTRACT for appointments, community visits and resident requests. The Worker (D1), the demo store and the
 * UI all use these shapes. Instants are UTC ISO (see scheduling.ts); "local*" fields are Georgia wall clock.
 * Owner-facing labels live in the UI; these are internal ids.
 */
import type { SlotConfig } from "./scheduling";

export type AppointmentKind = "private" | "community" | "block";
export type AppointmentStatus =
  "requested" | "confirmed" | "completed" | "canceled" | "not_proceeding";
export type VisitStatus = "draft" | "proposed" | "confirmed" | "completed" | "closed" | "canceled";
/** Why a visit ended without happening. 'deadline' = decision deadline passed unconfirmed. */
export type VisitCloseReason = "owner_closed" | "deadline" | "owner_canceled";

/** Owner's reusable community service (saved once, prefilled for every new visit). */
export interface CommunityService extends SlotConfig {
  name: string; // <= 80
  description: string; // <= 400, what is included
  suitability: string; // <= 300, vehicle suitability/limitations; '' = none
  priceCents: number; // published per-vehicle price
}

export interface Appointment {
  id: string;
  kind: AppointmentKind;
  status: AppointmentStatus;
  /** Customer record (inquiries.id). Null only for 'block'. */
  inquiryId: string | null;
  visitId: string | null; // community appointments only
  slotIndex: number | null; // community appointments only
  startAt: string;
  endAt: string;
  localDate: string; // YYYY-MM-DD (Georgia)
  customerName: string;
  phone: string; // as stored (owner views only)
  vehicle: string;
  vehicleColor: string;
  service: string; // snapshot at booking time
  priceCents: number | null; // agreed/published price snapshot; NOT revenue
  address: string; // private appointments; '' for community (property address lives on the visit)
  notes: string; // owner/customer notes, <= 500
  /** Actual amount charged: null = unknown (never defaulted to price or 0). */
  amountCents: number | null;
  completedAt: string | null;
  publicRef: string; // e.g. "BMD-7K3Q9", shown to residents, NOT authorizing
  createdAt: string;
  updatedAt: string;
}

export interface Visit {
  id: string;
  partnerId: string; // the partnership record (inquiries.id)
  publicId: string; // stable random id in /community/{communityId}/visit/{publicId}
  status: VisitStatus;
  closeReason: VisitCloseReason | null;
  localDate: string;
  startAt: string;
  endAt: string;
  deadlineAt: string;
  service: CommunityService; // snapshot
  publicArrival: string; // <= 300, public arrival/parking text for this visit
  slots: { index: number; startAt: string; endAt: string }[]; // snapshot generated at publish
  createdAt: string;
  confirmedAt: string | null;
  closedAt: string | null;
}

export interface VisitWithAppointments extends Visit {
  appointments: Appointment[]; // active + history for this visit
  reserved: number; // active (requested+confirmed+completed)
  available: number; // slots.length - reserved
}

/** Per-partnership community settings (owner). Public parts are what residents may see. */
export interface CommunitySettings {
  enabled: boolean;
  communityId: string; // stable public id, never derived from the name; '' until activated
  publicName: string; // name shown on public pages (<= 80); defaults to organization name
  publicWorkArea: string; // <= 300 designated detailing area, public
  publicArrival: string; // <= 300 default arrival/parking text, public
  privateAccess: string; // <= 500 gate codes etc. OWNER ONLY
  permissionNotes: string; // <= 500 property permission/arrangements, OWNER ONLY
  utilities: string; // <= 300 water/electricity arrangements, OWNER ONLY
  address: string; // property address, used for directions (owner)
}

// ---- Public (anonymous) API payloads: NEVER contain resident names/contacts or private notes ----
export interface PublicSlot {
  index: number;
  startAt: string;
  endAt: string;
  available: boolean;
}
export type PublicVisitStatus =
  "proposed" | "confirmed" | "closed" | "canceled" | "completed" | "expired";
export interface PublicVisit {
  visitId: string; // = Visit.publicId
  status: PublicVisitStatus;
  localDate: string;
  startAt: string;
  endAt: string;
  deadlineAt: string;
  serviceName: string;
  serviceDescription: string;
  suitability: string;
  priceCents: number;
  durationMin: number;
  slots: PublicSlot[];
  arrival: string; // public arrival text
  bookingOpen: boolean; // proposed/confirmed, before deadline, SUBMISSIONS_ENABLED, free slot exists
}
export interface PublicCommunity {
  communityId: string;
  name: string;
  workArea: string;
  /** The partnership's public quote-link code (`/request-quote/?ref=`), when it has one. Public by design. */
  quoteRef?: string | null;
  visits: PublicVisit[]; // proposed/confirmed upcoming, chronological; empty => inactive state
  contactPhone: string; // Bob's public phone (business.json)
}
export interface ResidentRequestInput {
  slotIndex: number;
  name: string; // <= 80
  phone: string; // US mobile, normalized server-side
  vehicle: string; // <= 80 make and model
  vehicleColor?: string;
  email?: string;
  notes?: string; // <= 200
  suitableConfirmed?: boolean;
  requestId: string; // client UUID for idempotent retry
  turnstileToken?: string;
}
export interface ResidentRequestResult {
  ref: string;
  statusToken: string; // shown once, used only in the private status link fragment
  status: AppointmentStatus; // requested | confirmed (confirmed if visit already confirmed)
}
export interface ResidentStatusView {
  ref: string;
  status: AppointmentStatus;
  visitStatus: PublicVisitStatus;
  communityName: string;
  localDate: string;
  startAt: string;
  endAt: string;
  durationMin: number;
  serviceName: string;
  priceCents: number;
  deadlineAt: string;
  arrival: string; // public arrival text (shown mainly once confirmed)
  contactPhone: string;
  communityId: string;
  /** The partnership's public quote-link code, so the private-quote alternative keeps attribution. */
  quoteRef?: string | null;
  visitId: string;
}

export type SchedulingErrorCode =
  | "disabled" // submissions closed
  | "slot_taken"
  | "visit_closed"
  | "deadline_passed"
  | "conflict" // overlaps other active work (owner)
  | "invalid"
  | "not_found"
  | "bad_state"
  | "rate_limited"
  | "schema_outdated";
