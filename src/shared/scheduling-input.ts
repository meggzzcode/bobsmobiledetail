/**
 * Request-body validation for the scheduling API (used by the Worker; the demo store may reuse it).
 * Strict schemas: unknown fields are rejected, lengths are capped. Reuses the inquiry validators so phone
 * numbers, emails and single-line text behave exactly like the public quote form.
 */
import { z } from "zod";
import { EMAIL_RE, isRealIsoDate, isValidPhone, line, para } from "./inquiry";
import { MAX_AMOUNT_DOLLARS } from "./normalize";
import { REF_RE } from "./outbound";
import { LIMITS } from "./scheduling";

export const localDateSchema = z.string().refine(isRealIsoDate, "Enter a valid date");
export const localTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a valid time");
/** Client-chosen key that makes retries idempotent. */
export const idempotencyKeySchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{8,80}$/, "Invalid idempotency key");

const phone = z.string().trim().max(30).refine(isValidPhone, "Enter a 10-digit phone number");
const optionalEmail = z
  .string()
  .trim()
  .max(254)
  .refine((s) => s === "" || EMAIL_RE.test(s), "Enter a valid email address");
const refId = z.string().regex(REF_RE, "Invalid reference");
const cents = (max: number) => z.number().int().min(0).max(max);

export const newCustomerSchema = z
  .object({ name: line(80).min(1), phone, email: optionalEmail.optional() })
  .strict();

const customerShape = {
  inquiryId: refId.optional(),
  newCustomer: newCustomerSchema.optional(),
};
const oneCustomer = (v: { inquiryId?: string | undefined; newCustomer?: unknown }) =>
  (v.inquiryId !== undefined) !== (v.newCustomer !== undefined);
const ONE_CUSTOMER = "Choose an existing customer or enter a new one";

const durationMin = z.number().int().min(LIMITS.durationMin.min).max(LIMITS.maxWindowMin);

const privateShape = {
  localDate: localDateSchema,
  startTime: localTimeSchema,
  endTime: localTimeSchema.optional(),
  durationMin: durationMin.optional(),
  vehicle: line(80),
  service: line(120),
  address: line(200).optional(),
  priceCents: cents(10_000_000).nullable().optional(),
  notes: para(500).optional(),
};

export const privateAppointmentSchema = z
  .object({ ...customerShape, ...privateShape, idempotencyKey: idempotencyKeySchema })
  .strict()
  .refine(oneCustomer, ONE_CUSTOMER)
  .refine((v) => (v.endTime !== undefined) !== (v.durationMin !== undefined), {
    message: "Give an end time or a duration",
  });
export type PrivateAppointmentBody = z.infer<typeof privateAppointmentSchema>;

export const privatePatchSchema = z
  .object({
    localDate: privateShape.localDate.optional(),
    startTime: privateShape.startTime.optional(),
    endTime: privateShape.endTime,
    durationMin: privateShape.durationMin,
    vehicle: privateShape.vehicle.optional(),
    service: privateShape.service.optional(),
    address: privateShape.address,
    priceCents: privateShape.priceCents,
    notes: privateShape.notes,
  })
  .strict()
  .refine((v) => !(v.endTime !== undefined && v.durationMin !== undefined), {
    message: "Give an end time or a duration, not both",
  });
export type PrivatePatchBody = z.infer<typeof privatePatchSchema>;

export const completeSchema = z
  .object({
    service: line(120).optional(),
    /** The price of the job. Required: the customer's receipt always shows one. */
    amountCents: cents(MAX_AMOUNT_DOLLARS * 100),
    notes: para(1000).optional(),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();
export type CompleteBody = z.infer<typeof completeSchema>;

export const blockSchema = z
  .object({
    localDate: localDateSchema,
    startTime: localTimeSchema,
    endTime: localTimeSchema,
    notes: para(200).optional(),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export const communityServiceSchema = z
  .object({
    name: line(80).min(1),
    description: para(400),
    suitability: para(300),
    priceCents: cents(1_000_000),
    durationMin: z.number().int().min(LIMITS.durationMin.min).max(LIMITS.durationMin.max),
    bufferMin: z.number().int().min(LIMITS.bufferMin.min).max(LIMITS.bufferMin.max),
    setupMin: z.number().int().min(LIMITS.setupMin.min).max(LIMITS.setupMin.max),
    packMin: z.number().int().min(LIMITS.packMin.min).max(LIMITS.packMin.max),
  })
  .strict();

const visitShape = {
  localDate: localDateSchema,
  startTime: localTimeSchema,
  endTime: localTimeSchema,
  deadlineLocalDate: localDateSchema,
  deadlineTime: localTimeSchema,
  service: communityServiceSchema,
  publicArrival: para(300).optional(),
};

export const visitCreateSchema = z
  .object({ partnerId: refId, ...visitShape, idempotencyKey: idempotencyKeySchema })
  .strict();
export const visitPreviewSchema = z
  .object({ partnerId: refId, ...visitShape, idempotencyKey: idempotencyKeySchema.optional() })
  .strict();
export const visitPatchSchema = z
  .object({
    localDate: visitShape.localDate.optional(),
    startTime: visitShape.startTime.optional(),
    endTime: visitShape.endTime.optional(),
    deadlineLocalDate: visitShape.deadlineLocalDate.optional(),
    deadlineTime: visitShape.deadlineTime.optional(),
    service: communityServiceSchema.optional(),
    publicArrival: visitShape.publicArrival,
  })
  .strict();
export type VisitCreateBody = z.infer<typeof visitCreateSchema>;
export type VisitPatchBody = z.infer<typeof visitPatchSchema>;

const slotIndex = z
  .number()
  .int()
  .min(0)
  .max(LIMITS.maxSlots - 1);
export const manualReservationSchema = z
  .object({
    ...customerShape,
    slotIndex,
    vehicle: line(80),
    notes: para(200).optional(),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict()
  .refine(oneCustomer, ONE_CUSTOMER);
export const moveSchema = z.object({ slotIndex }).strict();

export const communityPatchSchema = z
  .object({
    enabled: z.boolean().optional(),
    publicName: line(80).optional(),
    publicWorkArea: para(300).optional(),
    publicArrival: para(300).optional(),
    privateAccess: para(500).optional(),
    permissionNotes: para(500).optional(),
    utilities: para(300).optional(),
    address: line(200).optional(),
  })
  .strict();

export const residentRequestSchema = z
  .object({
    slotIndex,
    name: line(80).min(1),
    phone,
    vehicle: line(80).min(1),
    vehicleColor: line(40).optional(),
    email: optionalEmail.optional(),
    notes: para(200).optional(),
    suitableConfirmed: z.boolean().optional(),
    requestId: z.uuid(),
    turnstileToken: z.string().max(4096).optional(),
  })
  .strict();
export type ResidentRequestBody = z.infer<typeof residentRequestSchema>;

export const statusTokenSchema = z.object({ token: z.string().min(1).max(200) }).strict();
