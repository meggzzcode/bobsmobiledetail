/**
 * Pure rules for the "Arrange a visit" form: one plain draft in, either field errors or a ready
 * `VisitInput` out. The server enforces the same rules again; this only gives instant, plain feedback.
 */
import type { VisitInput } from "@/features/scheduling";
import {
  LIMITS,
  SchedulingError,
  generateSlots,
  localToUtc,
  minutesBetween,
} from "@/shared/scheduling";
import type { CommunityService, VisitWithAppointments } from "@/shared/scheduling-types";

export interface VisitDraft {
  localDate: string;
  startTime: string;
  endTime: string;
  deadlineDate: string;
  deadlineTime: string;
  serviceName: string;
  description: string;
  suitability: string;
  /** Dollars, as typed. */
  price: string;
  durationMin: string;
  bufferMin: string;
  setupMin: string;
  packMin: string;
  publicArrival: string;
}

export const EMPTY_DRAFT: VisitDraft = {
  localDate: "",
  startTime: "",
  endTime: "",
  deadlineDate: "",
  deadlineTime: "12:00",
  serviceName: "",
  description: "",
  suitability: "",
  price: "",
  durationMin: "",
  bufferMin: "0",
  setupMin: "0",
  packMin: "0",
  publicArrival: "",
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function draftFromService(s: CommunityService | null, arrival = ""): VisitDraft {
  if (!s) return { ...EMPTY_DRAFT, publicArrival: arrival };
  return {
    ...EMPTY_DRAFT,
    serviceName: s.name,
    description: s.description,
    suitability: s.suitability,
    price: String(s.priceCents / 100),
    durationMin: String(s.durationMin),
    bufferMin: String(s.bufferMin),
    setupMin: String(s.setupMin),
    packMin: String(s.packMin),
    publicArrival: arrival,
  };
}

/** "Arrange another visit": same service, price, timing and arrival text; NEW date, deadline and no residents. */
export function draftFromVisit(v: VisitWithAppointments): VisitDraft {
  const clock = (iso: string) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "America/New_York",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date(iso));
  return {
    ...draftFromService(v.service, v.publicArrival),
    startTime: clock(v.startAt),
    endTime: clock(v.endAt),
  };
}

/** A sensible deadline: noon the day before the visit. */
export function suggestDeadlineDate(localDate: string): string {
  if (!DATE.test(localDate)) return "";
  const d = new Date(`${localDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export type DraftField = keyof VisitDraft;
export interface DraftResult {
  errors: Partial<Record<DraftField, string>>;
  service?: CommunityService;
  input?: Omit<VisitInput, "partnerId" | "idempotencyKey">;
  slots?: number;
}

const whole = (s: string): number => (/^\d{1,4}$/.test(s.trim()) ? Number(s.trim()) : NaN);

export function priceToCents(price: string): number | null {
  const t = price.trim().replace(/^\$/, "");
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(t)) return null;
  const c = Math.round(Number(t) * 100);
  return c > 0 ? c : null;
}

export interface ServiceResult {
  errors: Partial<Record<DraftField, string>>;
  service?: CommunityService;
}

/** The reusable service on its own (name, what is included, suitability, price, length, buffer, setup, packing). */
export function validateService(d: VisitDraft): ServiceResult {
  const errors: ServiceResult["errors"] = {};
  if (!d.serviceName.trim()) errors.serviceName = "Name the service residents will request.";
  const priceCents = priceToCents(d.price);
  if (priceCents === null) errors.price = "Enter the price per vehicle, for example 65.";
  const durationMin = whole(d.durationMin);
  if (!(durationMin >= LIMITS.durationMin.min && durationMin <= LIMITS.durationMin.max))
    errors.durationMin = "Appointment length must be between 10 minutes and 8 hours.";
  const bufferMin = whole(d.bufferMin);
  if (!(bufferMin >= LIMITS.bufferMin.min && bufferMin <= LIMITS.bufferMin.max))
    errors.bufferMin = "Buffer must be between 0 and 120 minutes.";
  const setupMin = whole(d.setupMin);
  if (!(setupMin >= LIMITS.setupMin.min && setupMin <= LIMITS.setupMin.max))
    errors.setupMin = "Setup must be between 0 and 180 minutes.";
  const packMin = whole(d.packMin);
  if (!(packMin >= LIMITS.packMin.min && packMin <= LIMITS.packMin.max))
    errors.packMin = "Packing must be between 0 and 180 minutes.";
  if (d.description.length > 400) errors.description = "Keep this under 400 characters.";
  if (d.suitability.length > 300) errors.suitability = "Keep this under 300 characters.";
  if (Object.keys(errors).length) return { errors };
  return {
    errors,
    service: {
      name: d.serviceName.trim(),
      description: d.description.trim(),
      suitability: d.suitability.trim(),
      priceCents: priceCents as number,
      durationMin,
      bufferMin,
      setupMin,
      packMin,
    },
  };
}

export function validateDraft(d: VisitDraft, now: Date = new Date()): DraftResult {
  const errors: DraftResult["errors"] = {};
  if (!DATE.test(d.localDate)) errors.localDate = "Choose the date of the visit.";
  if (!TIME.test(d.startTime)) errors.startTime = "Choose when you arrive.";
  if (!TIME.test(d.endTime)) errors.endTime = "Choose when you finish.";
  const sv = validateService(d);
  Object.assign(errors, sv.errors);
  if (d.publicArrival.length > 300) errors.publicArrival = "Keep this under 300 characters.";

  let startAt = "";
  let endAt = "";
  if (!errors.localDate && !errors.startTime && !errors.endTime) {
    startAt = localToUtc(d.localDate, d.startTime);
    endAt = localToUtc(d.localDate, d.endTime);
    if (endAt <= startAt) errors.endTime = "The visit must end after it starts.";
    else if (minutesBetween(startAt, endAt) > LIMITS.maxWindowMin)
      errors.endTime = "A visit can last at most 12 hours.";
    else if (startAt <= now.toISOString()) errors.localDate = "Choose a date in the future.";
  }
  if (!DATE.test(d.deadlineDate) || !TIME.test(d.deadlineTime))
    errors.deadlineDate = "Choose the date and time you will decide by.";
  else if (startAt) {
    const deadlineAt = localToUtc(d.deadlineDate, d.deadlineTime);
    if (deadlineAt >= startAt)
      errors.deadlineDate = "Your decision deadline must be before the visit.";
    else if (deadlineAt <= now.toISOString())
      errors.deadlineDate = "Choose a deadline in the future.";
  }
  if (Object.keys(errors).length) return { errors };

  const service = sv.service as CommunityService;
  let slots = 0;
  try {
    slots = generateSlots(startAt, endAt, service).length;
  } catch (e) {
    if (!(e instanceof SchedulingError)) throw e;
    return {
      errors: {
        endTime:
          "No full appointment fits in that time. Make the visit longer or the appointments shorter.",
      },
    };
  }
  return {
    errors: {},
    service,
    slots,
    input: {
      localDate: d.localDate,
      startTime: d.startTime,
      endTime: d.endTime,
      deadlineLocalDate: d.deadlineDate,
      deadlineTime: d.deadlineTime,
      service,
      publicArrival: d.publicArrival.trim(),
    },
  };
}
