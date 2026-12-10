/**
 * CLIENT CONTRACT used by every screen. Two implementations (built by the "client layer" agent):
 *  - demo (in-memory, fictional data, uses src/shared/scheduling.ts for the same rules as the Worker)
 *  - live (fetch to the Worker API in docs/SCHEDULING-API.md)
 * Screens call these through `getOwnerScheduling()` / `getPublicScheduling()` (src/features/scheduling/index.ts)
 * and the React Query hooks in hooks.ts. Never import demo/live directly from a screen.
 */
import type {
  Appointment,
  CommunityService,
  CommunitySettings,
  PublicCommunity,
  PublicVisit,
  ResidentRequestInput,
  ResidentRequestResult,
  ResidentStatusView,
  SchedulingErrorCode,
  Visit,
  VisitWithAppointments,
} from "@/shared/scheduling-types";

/** "about ten minutes" for the Worker's 600 s window (the default when no Retry-After was readable). */
export function waitPhrase(sec?: number): string {
  const s = sec && Number.isFinite(sec) && sec > 0 ? sec : 600;
  if (s <= 90) return "a minute";
  const m = Math.round(s / 60);
  return m === 10 ? "about ten minutes" : `about ${m} minutes`;
}

export class SchedulingApiError extends Error {
  constructor(
    public code: SchedulingErrorCode,
    message: string,
    /** Seconds from the server's Retry-After header (rate_limited only), when it sent one. */
    public retryAfterSec?: number,
  ) {
    super(message);
  }
}

export interface CustomerRef {
  /** Existing customer record; or leave undefined and pass `newCustomer`. */
  inquiryId?: string;
  newCustomer?: { name: string; phone: string; email?: string };
}

export interface PrivateAppointmentInput extends CustomerRef {
  localDate: string; // YYYY-MM-DD Georgia
  startTime: string; // HH:MM
  endTime?: string; // HH:MM, or durationMin
  durationMin?: number;
  vehicle: string;
  service: string;
  address?: string;
  priceCents?: number | null;
  notes?: string;
  idempotencyKey: string;
}
export type PrivateAppointmentPatch = Partial<
  Omit<PrivateAppointmentInput, "inquiryId" | "newCustomer" | "idempotencyKey">
>;

export interface CompleteInput {
  service?: string;
  /** undefined/null => amount stays unknown (never 0, never the listed price). */
  amountCents?: number | null;
  notes?: string;
  idempotencyKey: string;
}

export interface Schedule {
  from: string;
  to: string; // inclusive local dates
  appointments: Appointment[]; // private + block (community resident appointments are inside `visits`)
  visits: VisitWithAppointments[];
}

export interface VisitInput {
  partnerId: string;
  localDate: string;
  startTime: string;
  endTime: string;
  deadlineLocalDate: string;
  deadlineTime: string;
  service: CommunityService;
  publicArrival?: string;
  idempotencyKey: string;
}

export interface ManualReservationInput extends CustomerRef {
  slotIndex: number;
  vehicle: string;
  notes?: string;
  idempotencyKey: string;
}

export interface OwnerSchedulingClient {
  getSchedule(from: string, to: string): Promise<Schedule>;
  createPrivate(input: PrivateAppointmentInput): Promise<Appointment>;
  updateAppointment(id: string, patch: PrivateAppointmentPatch): Promise<Appointment>;
  cancelAppointment(id: string): Promise<Appointment>;
  /** Community or private. Creates/updates the customer-history completion and partnership attribution. */
  completeAppointment(id: string, input: CompleteInput): Promise<Appointment>;
  blockTime(input: {
    localDate: string;
    startTime: string;
    endTime: string;
    notes?: string;
    idempotencyKey: string;
  }): Promise<Appointment>;

  listVisits(partnerId?: string): Promise<VisitWithAppointments[]>;
  getVisit(id: string): Promise<VisitWithAppointments>;
  /** Pure preview: same slots the server will generate, plus conflicts with other work. */
  previewVisit(
    input: Omit<VisitInput, "idempotencyKey">,
  ): Promise<{ slots: Visit["slots"]; conflicts: string[] }>;
  /** Publishes as 'proposed' (never confirmed). */
  createVisit(input: VisitInput): Promise<VisitWithAppointments>;
  /** Only while no requests exist. */
  updateVisit(
    id: string,
    patch: Partial<Omit<VisitInput, "partnerId" | "idempotencyKey">>,
  ): Promise<VisitWithAppointments>;
  confirmVisit(id: string): Promise<VisitWithAppointments>;
  closeVisit(id: string): Promise<VisitWithAppointments>; // proposed -> closed (owner_closed)
  cancelVisit(id: string): Promise<VisitWithAppointments>; // confirmed -> canceled
  addManualReservation(visitId: string, input: ManualReservationInput): Promise<Appointment>;
  moveAppointment(id: string, slotIndex: number): Promise<Appointment>;

  getCommunitySettings(partnerId: string): Promise<CommunitySettings>;
  saveCommunitySettings(
    partnerId: string,
    patch: Partial<CommunitySettings>,
  ): Promise<CommunitySettings>;
  /** Generates the stable public id once; idempotent. */
  activateCommunity(partnerId: string): Promise<CommunitySettings>;
  getCommunityService(): Promise<CommunityService | null>; // saved reusable service, null = not set yet
  saveCommunityService(s: CommunityService): Promise<CommunityService>;
}

export interface PublicSchedulingClient {
  getCommunity(communityId: string): Promise<PublicCommunity>;
  getVisit(
    communityId: string,
    visitId: string,
  ): Promise<{ community: Omit<PublicCommunity, "visits">; visit: PublicVisit }>;
  requestSlot(
    communityId: string,
    visitId: string,
    input: ResidentRequestInput,
  ): Promise<ResidentRequestResult>;
  getStatus(token: string): Promise<ResidentStatusView>;
}
