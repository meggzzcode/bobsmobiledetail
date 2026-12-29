/**
 * Demo scheduling: in-memory twin of the Worker scheduling API. Fictional data only; nothing is written
 * to browser storage and a reload resets it. Enforces the same rules as the Worker through
 * src/shared/scheduling.ts. Customers live in the manager demo store so Schedule, Inquiries and
 * history stay one source of truth.
 *
 * PRIVACY: the demo site is unprotected, so a resident's typed name/phone/vehicle/notes are validated
 * but NEVER stored (same rule as src/features/manager/from-website.ts); a fictional placeholder
 * customer is created instead.
 */
import { resetCanceledNotes } from "./canceled-notes";
import { business } from "@/content";
import { todayInGeorgia } from "@/shared/inquiry";
import { normalizePhone } from "@/shared/normalize";
import { randomCode } from "@/shared/outbound";
import {
  LIMITS,
  SchedulingError,
  addMinutes,
  generateSlots,
  intervalsOverlap,
  localToUtc,
  minutesBetween,
  validDeadline,
} from "@/shared/scheduling";
import type {
  Appointment,
  AppointmentStatus,
  CommunityService,
  CommunitySettings,
  PublicCommunity,
  PublicSlot,
  PublicVisit,
  PublicVisitStatus,
  ResidentRequestInput,
  ResidentRequestResult,
  ResidentStatusView,
  Visit,
  VisitWithAppointments,
} from "@/shared/scheduling-types";
import {
  findOrCreateCustomerLocal,
  inquirySource,
  setCompletion,
  setCustomerPartnerLocal,
  setStatus,
} from "../manager/store";
import { demoOwnerQuotes } from "../quote/owner-quote";
import type { Inquiry } from "../manager/types";
import { addDaysLocal, formatLocalDateLong, formatTimeRange } from "./format";
import {
  SchedulingApiError,
  type CompleteInput,
  type CustomerRef,
  type ManualReservationInput,
  type OwnerSchedulingClient,
  type PrivateAppointmentInput,
  type PrivateAppointmentPatch,
  type PublicSchedulingClient,
  type Schedule,
  type VisitInput,
} from "./types";

export const DEMO_FIXTURE_NOTE =
  "Sample scheduling data for demonstration only. All names, phone numbers, addresses and times are fictional.";
/** Resident status tokens seeded by the fixtures (for demos and tests). */
export const DEMO_FIXTURE_TOKENS = {
  requested: "fixture-status-requested",
  confirmed: "fixture-status-confirmed",
} as const;
export const DEMO_FIXTURE_COMMUNITY_ID = "fixture-oak-ridge";
export const DEMO_FIXTURE_PUBLIC_VISITS = {
  proposed: "fixture-visit-proposed",
  confirmed: "fixture-visit-confirmed",
  closed: "fixture-visit-closed",
} as const;

// ---- clock ----
let clock: () => Date = () => new Date();
/** Inject a clock (tests, demos). Pass null to restore the real clock. */
export function setDemoClock(fn: (() => Date) | null): void {
  clock = fn ?? (() => new Date());
}
const nowIso = () => clock().toISOString();

// ---- state ----
interface State {
  appts: Appointment[];
  visits: Visit[];
  communities: Record<string, CommunitySettings>;
  service: CommunityService | null;
  tokens: Map<string, string>; // status token -> appointment id
  idem: Map<string, string>; // idempotency/request key -> entity id
  results: Map<string, ResidentRequestResult>;
  seq: number;
}
let S: State | null = null;

/** Throw away demo scheduling state (and reseed on next use). Tests call this after resetManager(). */
export function resetDemoScheduling(): void {
  S = null;
  resetCanceledNotes();
}
function st(): State {
  if (!S) {
    S = {
      appts: [],
      visits: [],
      communities: {},
      service: null,
      tokens: new Map(),
      idem: new Map(),
      results: new Map(),
      seq: 0,
    };
    seed(S);
  }
  return S;
}

const clone = <T>(v: T): T => structuredClone(v);
const fail = (code: SchedulingApiError["code"], message: string): never => {
  throw new SchedulingApiError(code, message);
};
function guard<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof SchedulingError) throw new SchedulingApiError("invalid", e.message);
    throw e;
  }
}

const OCCUPYING: AppointmentStatus[] = ["requested", "confirmed", "completed"];
const isOccupying = (a: Appointment) => OCCUPYING.includes(a.status);
const VISIT_ACTIVE = ["proposed", "confirmed", "completed"] as const;
const visitActive = (v: Visit) => (VISIT_ACTIVE as readonly string[]).includes(v.status);

// ---- lazy deadline expiry ----
function sweep(s: State): void {
  const now = nowIso();
  for (const v of s.visits) {
    if (v.status === "proposed" && v.deadlineAt <= now) {
      v.status = "closed";
      v.closeReason = "deadline";
      v.closedAt = v.deadlineAt;
      for (const a of s.appts)
        if (a.visitId === v.id && a.status === "requested") touch(a, "not_proceeding");
    }
  }
}
function touch(a: Appointment, status: AppointmentStatus): void {
  a.status = status;
  a.updatedAt = nowIso();
}

// ---- views ----
function visitView(s: State, v: Visit): VisitWithAppointments {
  const appointments = s.appts
    .filter((a) => a.visitId === v.id)
    .sort(
      (a, b) => (a.slotIndex ?? 0) - (b.slotIndex ?? 0) || (a.createdAt < b.createdAt ? -1 : 1),
    );
  const reserved = appointments.filter(isOccupying).length;
  return clone({ ...v, appointments, reserved, available: v.slots.length - reserved });
}
function findVisit(s: State, id: string): Visit {
  return s.visits.find((v) => v.id === id) ?? fail("not_found", "That visit could not be found.");
}
function findAppt(s: State, id: string): Appointment {
  return (
    s.appts.find((a) => a.id === id) ?? fail("not_found", "That appointment could not be found.")
  );
}
const newId = (s: State, prefix: string) => `${prefix}-demo-${++s.seq}`;

// ---- validation helpers ----
const text = (v: string | undefined, max: number, field: string): string => {
  const t = (v ?? "").trim();
  if (t.length > max) return fail("invalid", `${field} is too long (${max} characters at most).`);
  return t;
};
function utc(date: string, time: string): string {
  return guard(() => localToUtc(date, time));
}
function rangeFromInput(
  localDate: string,
  startTime: string,
  endTime: string | undefined,
  durationMin: number | undefined,
): { startAt: string; endAt: string } {
  const startAt = utc(localDate, startTime);
  let endAt: string;
  if (endTime) endAt = utc(localDate, endTime);
  else if (durationMin !== undefined && Number.isInteger(durationMin) && durationMin >= 5)
    endAt = addMinutes(startAt, durationMin);
  else return fail("invalid", "Enter an end time or a length.");
  if (!(endAt > startAt)) return fail("invalid", "The end time must be after the start time.");
  if (minutesBetween(startAt, endAt) > LIMITS.maxWindowMin)
    return fail("invalid", "An appointment can last at most 12 hours.");
  return { startAt, endAt };
}

/** Plain-English descriptions of everything active that overlaps [startAt,endAt). */
function conflictsFor(
  s: State,
  startAt: string,
  endAt: string,
  ignore: { apptId?: string; visitId?: string } = {},
): string[] {
  const out: string[] = [];
  for (const a of s.appts) {
    if (a.kind === "community" || !isOccupying(a) || a.id === ignore.apptId) continue;
    if (intervalsOverlap(startAt, endAt, a.startAt, a.endAt))
      out.push(
        `${a.kind === "block" ? "Blocked time" : "Another appointment"} on ${formatLocalDateLong(a.localDate)}, ${formatTimeRange(a.startAt, a.endAt)}`,
      );
  }
  for (const v of s.visits) {
    if (!visitActive(v) || v.id === ignore.visitId) continue;
    if (intervalsOverlap(startAt, endAt, v.startAt, v.endAt))
      out.push(
        `A community visit on ${formatLocalDateLong(v.localDate)}, ${formatTimeRange(v.startAt, v.endAt)}`,
      );
  }
  return out;
}
function assertFree(
  s: State,
  startAt: string,
  endAt: string,
  ignore?: { apptId?: string; visitId?: string },
) {
  const c = conflictsFor(s, startAt, endAt, ignore);
  if (c.length) fail("conflict", `That time overlaps other work: ${c[0]}.`);
}

function resolveCustomer(c: CustomerRef): Inquiry {
  if (c.inquiryId) {
    return inquirySource.get(c.inquiryId) ?? fail("not_found", "That customer could not be found.");
  }
  const n = c.newCustomer;
  if (!n || !n.name.trim()) return fail("invalid", "Enter the customer's name.");
  if (normalizePhone(n.phone).length !== 10)
    return fail("invalid", "Enter a 10-digit US phone number.");
  return findOrCreateCustomerLocal(
    { name: text(n.name, 80, "Name"), phone: n.phone.trim(), email: n.email?.trim() ?? "" },
    clock(),
  );
}

function baseAppt(
  s: State,
  p: Pick<Appointment, "kind" | "status" | "startAt" | "endAt" | "localDate"> &
    Partial<Appointment>,
): Appointment {
  const now = nowIso();
  return {
    id: newId(s, "a"),
    inquiryId: null,
    visitId: null,
    slotIndex: null,
    customerName: "",
    phone: "",
    vehicle: "",
    vehicleColor: "",
    service: "",
    priceCents: null,
    address: "",
    notes: "",
    amountCents: null,
    completedAt: null,
    publicRef: `BMD-${randomCode(5)}`,
    createdAt: now,
    updatedAt: now,
    ...p,
  };
}

function checkAmount(v: number | null | undefined): number | null {
  if (v === undefined || v === null) return null;
  if (!Number.isInteger(v) || v < 0 || v > 10_000_000)
    return fail("invalid", "The amount must be between $0 and $100,000.");
  return v;
}

function checkService(sv: CommunityService): CommunityService {
  const name = text(sv.name, 80, "Service name");
  if (!name) fail("invalid", "Enter a service name.");
  if (!Number.isInteger(sv.priceCents) || sv.priceCents < 0 || sv.priceCents > 10_000_000)
    fail("invalid", "Enter a valid price.");
  const out: CommunityService = {
    name,
    description: text(sv.description, 400, "Description"),
    suitability: text(sv.suitability, 300, "Vehicle suitability"),
    priceCents: sv.priceCents,
    durationMin: sv.durationMin,
    bufferMin: sv.bufferMin,
    setupMin: sv.setupMin,
    packMin: sv.packMin,
  };
  return out;
}

// ---- seed ----
function seed(s: State): void {
  const now = clock();
  const today = todayInGeorgia(now);
  const day = (n: number) => addDaysLocal(today, n);
  const at = (n: number, t: string) => localToUtc(day(n), t);
  const cust = (name: string, phone: string, vehicle: string) =>
    findOrCreateCustomerLocal({ name, phone, vehicle }, now, true);

  s.service = {
    name: "Express Interior Refresh (sample)",
    description: "Vacuum, interior wipe-down and inside windows. About 45 minutes per vehicle.",
    suitability: "Cars, SUVs and small trucks. Not suited to heavily soiled interiors.",
    priceCents: 6500,
    durationMin: 45,
    bufferMin: 15,
    setupMin: 15,
    packMin: 0,
  };

  const privates: [number, string, string, string, string, string, string][] = [
    [0, "09:00", "11:00", "Jamie Sample", "(770) 555-0131", "2021 Honda Accord", "Exterior Shine"],
    [0, "13:30", "15:30", "Taylor Sample", "(770) 555-0132", "2019 Ford F-150", "Interior Refresh"],
    [1, "10:00", "12:00", "Sam Sample", "(770) 555-0133", "2022 Toyota Camry", "Full Detail"],
    [
      2,
      "14:00",
      "16:00",
      "Drew Sample",
      "(770) 555-0134",
      "2018 Jeep Cherokee",
      "Interior Refresh",
    ],
    [5, "09:00", "11:30", "Avery Sample", "(770) 555-0135", "2020 Subaru Outback", "Full Detail"],
  ];
  for (const [d, a, b, name, phone, vehicle, service] of privates) {
    const c = cust(name, phone, vehicle);
    s.appts.push(
      baseAppt(s, {
        kind: "private",
        status: "confirmed",
        startAt: at(d, a),
        endAt: at(d, b),
        localDate: day(d),
        inquiryId: c.id,
        customerName: name,
        phone,
        vehicle,
        service,
        address: "12 Sample Lane, Dallas, GA 30132",
      }),
    );
  }
  s.appts.push(
    baseAppt(s, {
      kind: "block",
      status: "confirmed",
      startAt: at(1, "12:30"),
      endAt: at(1, "13:30"),
      localDate: day(1),
      service: "Blocked time",
      notes: "Supplies run (sample)",
    }),
  );

  const partner = "p-207"; // existing demo partnership record "Sample Oaks Apartments"
  s.communities[partner] = {
    enabled: true,
    communityId: DEMO_FIXTURE_COMMUNITY_ID,
    publicName: "Oak Ridge Commons (sample)",
    publicWorkArea: "Rear of the clubhouse parking lot (sample).",
    publicArrival: "Park in the marked spaces behind the clubhouse. Bob will text when he arrives.",
    privateAccess: "Gate code 0000 (fictional).",
    permissionNotes: "Property manager approved monthly visits (fictional).",
    utilities: "Hose bib on the clubhouse east wall (fictional).",
    address: "100 Sample Way, Dallas, GA 30132",
  };
  // p-188 deliberately stays un-activated.

  const mkVisit = (
    key: keyof typeof DEMO_FIXTURE_PUBLIC_VISITS,
    n: number,
    start: string,
    end: string,
    deadlineDay: number,
    status: Visit["status"],
  ): Visit => {
    const startAt = at(n, start);
    const endAt = at(n, end);
    const v: Visit = {
      id: `visit-fixture-${key}`,
      partnerId: partner,
      publicId: DEMO_FIXTURE_PUBLIC_VISITS[key],
      status,
      closeReason: status === "closed" ? "owner_closed" : null,
      localDate: day(n),
      startAt,
      endAt,
      deadlineAt: at(deadlineDay, "12:00"),
      service: clone(s.service!),
      publicArrival: s.communities[partner]!.publicArrival,
      slots: generateSlots(startAt, endAt, s.service!),
      createdAt: now.toISOString(),
      confirmedAt: status === "confirmed" ? now.toISOString() : null,
      closedAt: status === "closed" ? at(n - 1, "09:00") : null,
    };
    s.visits.push(v);
    return v;
  };
  const resident = (
    v: Visit,
    slotIndex: number,
    name: string,
    phone: string,
    vehicle: string,
    status: AppointmentStatus,
    token?: string,
  ) => {
    const c = cust(name, phone, vehicle);
    const slot = v.slots[slotIndex]!;
    const a = baseAppt(s, {
      kind: "community",
      status,
      startAt: slot.startAt,
      endAt: slot.endAt,
      localDate: v.localDate,
      inquiryId: c.id,
      visitId: v.id,
      slotIndex,
      customerName: name,
      phone,
      vehicle,
      service: v.service.name,
      priceCents: v.service.priceCents,
    });
    s.appts.push(a);
    if (token) s.tokens.set(token, a.id);
  };
  const proposed = mkVisit("proposed", 4, "12:00", "16:00", 2, "proposed");
  resident(
    proposed,
    0,
    "Riley Sample",
    "(770) 555-0141",
    "Honda Civic",
    "requested",
    DEMO_FIXTURE_TOKENS.requested,
  );
  resident(proposed, 1, "Casey Sample", "(770) 555-0142", "Toyota RAV4", "requested");
  const confirmed = mkVisit("confirmed", 6, "10:00", "14:00", 3, "confirmed");
  resident(
    confirmed,
    1,
    "Jordan Sample",
    "(770) 555-0143",
    "Kia Sorento",
    "confirmed",
    DEMO_FIXTURE_TOKENS.confirmed,
  );
  const closed = mkVisit("closed", -6, "12:00", "16:00", -8, "closed");
  resident(closed, 0, "Morgan Sample", "(770) 555-0144", "Nissan Altima", "not_proceeding");
}

// ---- customer-history side effects ----
function recordCompletion(a: Appointment, v: Visit | null, notes: string): void {
  if (!a.inquiryId) return;
  setCompletion(a.inquiryId, {
    service: a.service,
    amountCents: a.amountCents,
    completedOn: a.localDate,
    notes,
  });
  setStatus(a.inquiryId, "completed");
  if (v) setCustomerPartnerLocal(a.inquiryId, v.partnerId);
}

function communityFor(s: State, partnerId: string): CommunitySettings {
  const p = inquirySource.get(partnerId);
  if (p?.kind !== "partnership") return fail("not_found", "That partnership could not be found.");
  return (s.communities[partnerId] ??= {
    enabled: false,
    communityId: "",
    publicName: p.org,
    publicWorkArea: "",
    publicArrival: "",
    privateAccess: "",
    permissionNotes: "",
    utilities: "",
    address: "",
  });
}

function buildVisit(
  s: State,
  input: Omit<VisitInput, "idempotencyKey">,
  ignoreVisitId?: string,
): { startAt: string; endAt: string; deadlineAt: string; slots: Visit["slots"] } {
  const startAt = utc(input.localDate, input.startTime);
  const endAt = utc(input.localDate, input.endTime);
  const sv = checkService(input.service);
  const slots = guard(() => generateSlots(startAt, endAt, sv));
  const deadlineAt = utc(input.deadlineLocalDate, input.deadlineTime);
  if (!validDeadline(deadlineAt, startAt, nowIso()))
    fail("invalid", "The decision deadline must be in the future and before the visit starts.");
  void s;
  void ignoreVisitId;
  return { startAt, endAt, deadlineAt, slots };
}

function reserve(
  s: State,
  v: Visit,
  slotIndex: number,
  cust: { inquiryId: string; name: string; phone: string; vehicle: string; notes: string },
  vehicleColor = "",
): Appointment {
  const slot = v.slots[slotIndex];
  if (!slot) return fail("invalid", "Choose one of the listed appointment times.");
  if (s.appts.some((a) => a.visitId === v.id && a.slotIndex === slotIndex && isOccupying(a)))
    return fail(
      "slot_taken",
      "That time has just been taken. Please choose another available appointment.",
    );
  const a = baseAppt(s, {
    kind: "community",
    status: v.status === "confirmed" ? "confirmed" : "requested",
    startAt: slot.startAt,
    endAt: slot.endAt,
    localDate: v.localDate,
    inquiryId: cust.inquiryId,
    visitId: v.id,
    slotIndex,
    customerName: cust.name,
    phone: cust.phone,
    vehicle: cust.vehicle,
    vehicleColor,
    service: v.service.name,
    priceCents: v.service.priceCents,
    notes: cust.notes,
  });
  s.appts.push(a);
  return a;
}

// ---- owner client ----
/**
 * The customer's LAST confirmed appointment going away takes "agreed" back to a status that is true (Quote given when a
 * quote was communicated, otherwise Contacted). A provisional resident request is not an agreement.
 */
async function releaseAgreed(s: State, inquiryId: string | null | undefined): Promise<void> {
  if (!inquiryId || inquirySource.get(inquiryId)?.status !== "agreed") return;
  const stillBooked = s.appts.some(
    (x) => x.inquiryId === inquiryId && x.kind !== "block" && x.status === "confirmed",
  );
  if (stillBooked) return;
  const q = (await demoOwnerQuotes.get(inquiryId).catch(() => null))?.quote;
  setStatus(inquiryId, q?.status === "communicated" ? "quoted" : "contacted");
}

export const demoOwnerScheduling: OwnerSchedulingClient = {
  async getSchedule(from, to): Promise<Schedule> {
    const s = st();
    sweep(s);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from)
      fail("invalid", "Choose a valid date range.");
    const appointments = s.appts
      .filter(
        (a) =>
          a.kind !== "community" &&
          a.status !== "canceled" &&
          a.localDate >= from &&
          a.localDate <= to,
      )
      .sort((a, b) => (a.startAt < b.startAt ? -1 : 1));
    const visits = s.visits
      .filter((v) => v.status !== "draft" && v.localDate >= from && v.localDate <= to)
      .sort((a, b) => (a.startAt < b.startAt ? -1 : 1))
      .map((v) => visitView(s, v));
    return clone({ from, to, appointments, visits });
  },

  async createPrivate(input: PrivateAppointmentInput) {
    const s = st();
    sweep(s);
    const prior = s.idem.get(`appt:${input.idempotencyKey}`);
    if (prior) return clone(findAppt(s, prior));
    const { startAt, endAt } = rangeFromInput(
      input.localDate,
      input.startTime,
      input.endTime,
      input.durationMin,
    );
    const notes = text(input.notes, 500, "Notes");
    const service = text(input.service, 120, "Service");
    if (!service) fail("invalid", "Enter the service.");
    const c = resolveCustomer(input);
    assertFree(s, startAt, endAt);
    const a = baseAppt(s, {
      kind: "private",
      status: "confirmed",
      startAt,
      endAt,
      localDate: input.localDate,
      inquiryId: c.id,
      customerName: c.name,
      phone: c.phone,
      vehicle: text(input.vehicle, 80, "Vehicle"),
      service,
      priceCents: input.priceCents ?? null,
      address: text(input.address, 300, "Address"),
      notes,
    });
    s.appts.push(a);
    s.idem.set(`appt:${input.idempotencyKey}`, a.id);
    // Same as the Worker: arranging an appointment moves an open customer record to "agreed".
    if (c.status === "new" || c.status === "contacted" || c.status === "quoted")
      setStatus(c.id, "agreed");
    return clone(a);
  },

  async updateAppointment(id: string, patch: PrivateAppointmentPatch) {
    const s = st();
    sweep(s);
    const a = findAppt(s, id);
    if (a.kind === "community") return fail("bad_state", "Move community appointments instead.");
    if (a.status === "canceled" || a.status === "completed")
      return fail("bad_state", "This appointment can no longer be changed.");
    const localDate = patch.localDate ?? a.localDate;
    const startTime = patch.startTime ?? clockTime(a.startAt);
    const timeChanged =
      patch.localDate !== undefined ||
      patch.startTime !== undefined ||
      patch.endTime !== undefined ||
      patch.durationMin !== undefined;
    let startAt = a.startAt;
    let endAt = a.endAt;
    if (timeChanged) {
      const dur =
        patch.durationMin ?? (patch.endTime ? undefined : minutesBetween(a.startAt, a.endAt));
      ({ startAt, endAt } = rangeFromInput(localDate, startTime, patch.endTime, dur));
      assertFree(s, startAt, endAt, { apptId: a.id });
    }
    const next = {
      ...a,
      startAt,
      endAt,
      localDate,
      vehicle: patch.vehicle !== undefined ? text(patch.vehicle, 80, "Vehicle") : a.vehicle,
      service: patch.service !== undefined ? text(patch.service, 120, "Service") : a.service,
      address: patch.address !== undefined ? text(patch.address, 300, "Address") : a.address,
      notes: patch.notes !== undefined ? text(patch.notes, 500, "Notes") : a.notes,
      priceCents: patch.priceCents !== undefined ? patch.priceCents : a.priceCents,
      updatedAt: nowIso(),
    };
    Object.assign(a, next);
    return clone(a);
  },

  async cancelAppointment(id) {
    const s = st();
    sweep(s);
    const a = findAppt(s, id);
    if (a.status === "canceled") return clone(a);
    if (a.status === "completed")
      return fail("bad_state", "A completed appointment cannot be canceled.");
    touch(a, "canceled");
    await releaseAgreed(s, a.inquiryId);
    return clone(a);
  },

  async completeAppointment(id, input: CompleteInput) {
    const s = st();
    sweep(s);
    const a = findAppt(s, id);
    if (a.status === "completed") return clone(a); // repeat is idempotent: nothing changes
    if (a.kind === "block") return fail("bad_state", "Blocked time cannot be completed.");
    if (a.status !== "confirmed")
      return fail("bad_state", "Only a confirmed appointment can be marked complete.");
    const amount = checkAmount(input.amountCents);
    if (amount === null) return fail("invalid", "Enter the price for this job.");
    a.amountCents = amount;
    if (input.service?.trim()) a.service = text(input.service, 120, "Service");
    a.completedAt = nowIso();
    touch(a, "completed");
    const v = a.visitId ? findVisit(s, a.visitId) : null;
    recordCompletion(a, v, text(input.notes, 1000, "Notes"));
    if (v && v.status === "confirmed") {
      const open = s.appts.some(
        (x) => x.visitId === v.id && (x.status === "confirmed" || x.status === "requested"),
      );
      if (!open) v.status = "completed";
    }
    return clone(a);
  },

  async blockTime(input) {
    const s = st();
    sweep(s);
    const prior = s.idem.get(`appt:${input.idempotencyKey}`);
    if (prior) return clone(findAppt(s, prior));
    const { startAt, endAt } = rangeFromInput(
      input.localDate,
      input.startTime,
      input.endTime,
      undefined,
    );
    assertFree(s, startAt, endAt);
    const a = baseAppt(s, {
      kind: "block",
      status: "confirmed",
      startAt,
      endAt,
      localDate: input.localDate,
      service: "Blocked time",
      notes: text(input.notes, 500, "Notes"),
    });
    s.appts.push(a);
    s.idem.set(`appt:${input.idempotencyKey}`, a.id);
    return clone(a);
  },

  async listVisits(partnerId) {
    const s = st();
    sweep(s);
    return s.visits
      .filter((v) => v.status !== "draft" && (!partnerId || v.partnerId === partnerId))
      .sort((a, b) => (a.startAt < b.startAt ? 1 : -1))
      .map((v) => visitView(s, v));
  },
  async getVisit(id) {
    const s = st();
    sweep(s);
    return visitView(s, findVisit(s, id));
  },
  async previewVisit(input) {
    const s = st();
    sweep(s);
    const b = buildVisit(s, input);
    return { slots: clone(b.slots), conflicts: conflictsFor(s, b.startAt, b.endAt) };
  },
  async createVisit(input) {
    const s = st();
    sweep(s);
    const prior = s.idem.get(`visit:${input.idempotencyKey}`);
    if (prior) return visitView(s, findVisit(s, prior));
    const com = communityFor(s, input.partnerId);
    if (!com.enabled)
      return fail("bad_state", "Turn on the community page for this partnership first.");
    const b = buildVisit(s, input);
    assertFree(s, b.startAt, b.endAt);
    const v: Visit = {
      id: newId(s, "visit"),
      partnerId: input.partnerId,
      publicId: `v${randomCode(10).toLowerCase()}`,
      status: "proposed",
      closeReason: null,
      localDate: input.localDate,
      startAt: b.startAt,
      endAt: b.endAt,
      deadlineAt: b.deadlineAt,
      service: checkService(input.service),
      publicArrival: text(input.publicArrival ?? com.publicArrival, 300, "Arrival text"),
      slots: b.slots,
      createdAt: nowIso(),
      confirmedAt: null,
      closedAt: null,
    };
    s.visits.push(v);
    s.idem.set(`visit:${input.idempotencyKey}`, v.id);
    return visitView(s, v);
  },
  async updateVisit(id, patch) {
    const s = st();
    sweep(s);
    const v = findVisit(s, id);
    if (v.status !== "proposed") return fail("bad_state", "Only a proposed visit can be edited.");
    if (s.appts.some((a) => a.visitId === v.id && isOccupying(a)))
      return fail("bad_state", "This visit already has requests, so it can no longer be edited.");
    const cur = {
      localDate: patch.localDate ?? v.localDate,
      startTime: patch.startTime ?? clockTime(v.startAt),
      endTime: patch.endTime ?? clockTime(v.endAt),
      deadlineLocalDate: patch.deadlineLocalDate ?? localDateOf(v.deadlineAt),
      deadlineTime: patch.deadlineTime ?? clockTime(v.deadlineAt),
      service: patch.service ?? v.service,
    };
    const b = buildVisit(s, { partnerId: v.partnerId, ...cur });
    assertFree(s, b.startAt, b.endAt, { visitId: v.id });
    Object.assign(v, {
      localDate: cur.localDate,
      startAt: b.startAt,
      endAt: b.endAt,
      deadlineAt: b.deadlineAt,
      slots: b.slots,
      service: checkService(cur.service),
      publicArrival:
        patch.publicArrival !== undefined
          ? text(patch.publicArrival, 300, "Arrival text")
          : v.publicArrival,
    });
    return visitView(s, v);
  },
  async confirmVisit(id) {
    const s = st();
    sweep(s);
    const v = findVisit(s, id);
    if (v.status !== "proposed")
      return fail("bad_state", "This visit has already been confirmed, closed or canceled.");
    v.status = "confirmed";
    v.confirmedAt = nowIso();
    for (const a of s.appts)
      if (a.visitId === v.id && a.status === "requested") {
        touch(a, "confirmed");
        // Same as the Worker: a confirmed resident appointment moves an open record to "agreed".
        const cur = a.inquiryId ? inquirySource.get(a.inquiryId)?.status : undefined;
        if (a.inquiryId && (cur === "new" || cur === "contacted" || cur === "quoted"))
          setStatus(a.inquiryId, "agreed");
      }
    return visitView(s, v);
  },
  async closeVisit(id) {
    const s = st();
    sweep(s);
    const v = findVisit(s, id);
    if (v.status !== "proposed") return fail("bad_state", "Only a proposed visit can be closed.");
    v.status = "closed";
    v.closeReason = "owner_closed";
    v.closedAt = nowIso();
    for (const a of s.appts)
      if (a.visitId === v.id && a.status === "requested") touch(a, "not_proceeding");
    return visitView(s, v);
  },
  async cancelVisit(id) {
    const s = st();
    sweep(s);
    const v = findVisit(s, id);
    if (v.status !== "confirmed")
      return fail("bad_state", "Only a confirmed visit can be canceled.");
    v.status = "canceled";
    v.closeReason = "owner_canceled";
    v.closedAt = nowIso();
    const affected: string[] = [];
    for (const a of s.appts)
      if (a.visitId === v.id && (a.status === "requested" || a.status === "confirmed")) {
        touch(a, "canceled");
        if (a.inquiryId) affected.push(a.inquiryId);
      }
    // Same as the Worker: a resident whose LAST confirmed appointment went away is no longer "agreed".
    for (const id of new Set(affected)) await releaseAgreed(s, id);
    return visitView(s, v);
  },
  async addManualReservation(visitId, input: ManualReservationInput) {
    const s = st();
    sweep(s);
    const prior = s.idem.get(`appt:${input.idempotencyKey}`);
    if (prior) return clone(findAppt(s, prior));
    const v = findVisit(s, visitId);
    if (v.status !== "proposed" && v.status !== "confirmed")
      return fail("visit_closed", "This visit is no longer taking appointments.");
    const c = resolveCustomer(input);
    const a = reserve(s, v, input.slotIndex, {
      inquiryId: c.id,
      name: c.name,
      phone: c.phone,
      vehicle: text(input.vehicle, 80, "Vehicle"),
      notes: text(input.notes, 500, "Notes"),
    });
    s.idem.set(`appt:${input.idempotencyKey}`, a.id);
    return clone(a);
  },
  async moveAppointment(id, slotIndex) {
    const s = st();
    sweep(s);
    const a = findAppt(s, id);
    if (a.kind !== "community" || !a.visitId)
      return fail("bad_state", "Only community appointments move between visit times.");
    if (a.status !== "requested" && a.status !== "confirmed")
      return fail("bad_state", "This appointment can no longer be moved.");
    const v = findVisit(s, a.visitId);
    const slot = v.slots[slotIndex];
    if (!slot) return fail("invalid", "Choose one of the listed appointment times.");
    if (
      s.appts.some(
        (x) => x.id !== a.id && x.visitId === v.id && x.slotIndex === slotIndex && isOccupying(x),
      )
    )
      return fail(
        "slot_taken",
        "That time has just been taken. Please choose another available appointment.",
      );
    a.slotIndex = slotIndex;
    a.startAt = slot.startAt;
    a.endAt = slot.endAt;
    a.updatedAt = nowIso();
    return clone(a);
  },

  async getCommunitySettings(partnerId) {
    return clone(communityFor(st(), partnerId));
  },
  async saveCommunitySettings(partnerId, patch) {
    const s = st();
    const cur = communityFor(s, partnerId);
    const str = (k: keyof CommunitySettings, max: number) =>
      patch[k] !== undefined ? text(String(patch[k]), max, "That field") : cur[k];
    const next: CommunitySettings = {
      ...cur,
      publicName: str("publicName", 80) as string,
      publicWorkArea: str("publicWorkArea", 300) as string,
      publicArrival: str("publicArrival", 300) as string,
      privateAccess: str("privateAccess", 500) as string,
      permissionNotes: str("permissionNotes", 500) as string,
      utilities: str("utilities", 300) as string,
      address: str("address", 300) as string,
      // enabled/communityId only change through activateCommunity(): the public id never follows a rename.
    };
    if (cur.enabled && !next.publicName) fail("invalid", "Enter the name residents will see.");
    s.communities[partnerId] = next;
    return clone(next);
  },
  async activateCommunity(partnerId) {
    const s = st();
    const cur = communityFor(s, partnerId);
    if (!cur.communityId) cur.communityId = `c${randomCode(10).toLowerCase()}`;
    cur.enabled = true;
    return clone(cur);
  },
  async getCommunityService() {
    return clone(st().service);
  },
  async saveCommunityService(sv) {
    const s = st();
    const v = checkService(sv);
    guard(() => generateSlots("2030-01-01T12:00:00.000Z", "2030-01-01T23:00:00.000Z", v));
    s.service = v;
    return clone(v);
  },
};

function clockTime(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/New_York",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}
function localDateOf(iso: string): string {
  return todayInGeorgia(new Date(iso));
}

// ---- public client ----
const pubStatus = (v: Visit): PublicVisitStatus =>
  v.status === "closed" && v.closeReason === "deadline"
    ? "expired"
    : v.status === "draft"
      ? "closed"
      : v.status;

function publicVisit(s: State, v: Visit): PublicVisit {
  const slots: PublicSlot[] = v.slots.map((sl) => ({
    ...sl,
    available: !s.appts.some(
      (a) => a.visitId === v.id && a.slotIndex === sl.index && isOccupying(a),
    ),
  }));
  const open =
    (v.status === "proposed" || v.status === "confirmed") &&
    nowIso() < v.deadlineAt &&
    slots.some((x) => x.available);
  return {
    visitId: v.publicId,
    status: pubStatus(v),
    localDate: v.localDate,
    startAt: v.startAt,
    endAt: v.endAt,
    deadlineAt: v.deadlineAt,
    serviceName: v.service.name,
    serviceDescription: v.service.description,
    suitability: v.service.suitability,
    priceCents: v.service.priceCents,
    durationMin: v.service.durationMin,
    slots,
    arrival: v.publicArrival,
    bookingOpen: open,
  };
}
function communityByPublicId(
  s: State,
  communityId: string,
): { partnerId: string; c: CommunitySettings } {
  for (const [partnerId, c] of Object.entries(s.communities))
    if (c.enabled && c.communityId && c.communityId === communityId) return { partnerId, c };
  return fail("not_found", "This community page could not be found.");
}
const publicHead = (c: CommunitySettings) => ({
  communityId: c.communityId,
  name: c.publicName,
  workArea: c.publicWorkArea,
  contactPhone: business.phoneDisplay,
});

let placeholderSeq = 0;

export const demoPublicScheduling: PublicSchedulingClient = {
  async getCommunity(communityId): Promise<PublicCommunity> {
    const s = st();
    sweep(s);
    const { partnerId, c } = communityByPublicId(s, communityId);
    const now = nowIso();
    const visits = s.visits
      .filter(
        (v) =>
          v.partnerId === partnerId &&
          (v.status === "proposed" || v.status === "confirmed") &&
          v.endAt > now,
      )
      .sort((a, b) => (a.startAt < b.startAt ? -1 : 1))
      .map((v) => publicVisit(s, v));
    return clone({ ...publicHead(c), visits });
  },
  async getVisit(communityId, visitId) {
    const s = st();
    sweep(s);
    const { partnerId, c } = communityByPublicId(s, communityId);
    const v = s.visits.find(
      (x) => x.publicId === visitId && x.partnerId === partnerId && x.status !== "draft",
    );
    if (!v) return fail("not_found", "This visit could not be found.");
    return clone({ community: publicHead(c), visit: publicVisit(s, v) });
  },
  async requestSlot(communityId, visitId, input: ResidentRequestInput) {
    const s = st();
    sweep(s);
    const { partnerId } = communityByPublicId(s, communityId);
    const rk = `req:${communityId}:${visitId}:${input.requestId}`;
    const prior = s.results.get(rk);
    if (prior) return clone(prior); // retry of the same request: same answer, no second booking
    if (!input.requestId) fail("invalid", "Something went wrong. Please try again.");
    const v = s.visits.find(
      (x) => x.publicId === visitId && x.partnerId === partnerId && x.status !== "draft",
    );
    if (!v) return fail("not_found", "This visit could not be found.");
    if (v.status === "closed" && v.closeReason === "deadline")
      return fail("deadline_passed", "The deadline to request an appointment has passed.");
    if (v.status !== "proposed" && v.status !== "confirmed")
      return fail("visit_closed", "This visit is no longer taking appointments.");
    if (nowIso() >= v.deadlineAt)
      return fail("deadline_passed", "The deadline to request an appointment has passed.");
    // Validate like the Worker would, but never keep what the visitor typed (unprotected demo).
    const name = text(input.name, 80, "Name");
    if (!name) fail("invalid", "Enter your name.");
    if (normalizePhone(input.phone).length !== 10)
      fail("invalid", "Enter a 10-digit US mobile number.");
    if (!text(input.vehicle, 80, "Vehicle"))
      fail("invalid", "Enter your vehicle's make and model.");
    text(input.notes, 200, "Notes");
    if (v.service.suitability && !input.suitableConfirmed)
      fail("invalid", "Please confirm your vehicle suits this service.");
    placeholderSeq += 1;
    const n = placeholderSeq;
    const phone = `(770) 555-01${String(50 + (n % 50)).padStart(2, "0")}`;
    const c = findOrCreateCustomerLocal(
      { name: `Sample resident ${n}`, phone, vehicle: "Vehicle (hidden in the demo)" },
      clock(),
    );
    const a = reserve(s, v, input.slotIndex, {
      inquiryId: c.id,
      name: c.name,
      phone: c.phone,
      vehicle: "Vehicle (hidden in the demo)",
      notes: "",
    });
    const token = randomCode(24);
    s.tokens.set(token, a.id);
    const result: ResidentRequestResult = {
      ref: a.publicRef,
      statusToken: token,
      status: a.status,
    };
    s.results.set(rk, result);
    return clone(result);
  },
  async getStatus(token): Promise<ResidentStatusView> {
    const s = st();
    sweep(s);
    const id = s.tokens.get(token);
    const a = id ? s.appts.find((x) => x.id === id) : undefined;
    const v = a?.visitId ? s.visits.find((x) => x.id === a.visitId) : undefined;
    if (!a || !v) return fail("not_found", "We could not find that request.");
    const { c } = communityByPublicId(s, s.communities[v.partnerId]?.communityId ?? "");
    return clone({
      ref: a.publicRef,
      status: a.status,
      visitStatus: pubStatus(v),
      communityName: c.publicName,
      localDate: a.localDate,
      startAt: a.startAt,
      endAt: a.endAt,
      durationMin: v.service.durationMin,
      serviceName: v.service.name,
      priceCents: v.service.priceCents,
      deadlineAt: v.deadlineAt,
      arrival: v.publicArrival,
      contactPhone: business.phoneDisplay,
      communityId: c.communityId,
      visitId: v.publicId,
    });
  },
};
