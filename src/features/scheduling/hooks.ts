/**
 * React Query hooks for scheduling screens. Server data lives in React Query's in-memory cache only
 * (never browser storage). Mutations generate ONE idempotency key per user action and keep it across
 * retries of that action; a successful mutation rotates it.
 */
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { DEMO_MODE } from "@/config/demo";
import { AuthError, NotFoundError } from "../manager/source";
import { addDaysLocal, todayLocal } from "./format";
import { getOwnerScheduling, getPublicScheduling } from "./clients";
import {
  SchedulingApiError,
  waitPhrase,
  type CompleteInput,
  type ManualReservationInput,
  type PrivateAppointmentInput,
  type PrivateAppointmentPatch,
  type Schedule,
  type VisitInput,
} from "./types";
import type {
  CommunitySettings,
  CommunityService,
  ResidentRequestInput,
} from "@/shared/scheduling-types";

export const newKey = (): string => crypto.randomUUID();

/** Plain-English message for any scheduling failure. Never includes ids or technical details. */
export function describeSchedulingError(e: unknown): string {
  if (e instanceof AuthError) return "Your sign-in has expired. Please sign in again.";
  if (e instanceof NotFoundError) return "That could not be found. It may have been removed.";
  if (e instanceof SchedulingApiError) {
    const server = e.message.trim();
    switch (e.code) {
      case "slot_taken":
        return "That time has just been taken. Please choose another available appointment.";
      case "visit_closed":
        return "This visit is no longer taking appointments.";
      case "deadline_passed":
        return "The deadline to request an appointment has passed.";
      case "disabled":
        return "Appointment requests are not open yet. Please check back soon.";
      case "rate_limited":
        return `Too many attempts. Please wait ${waitPhrase(e.retryAfterSec)} and try again.`;
      case "schema_outdated":
        return "This feature is being updated. Please try again in a few minutes.";
      case "not_found":
        return server || "That could not be found. It may have been removed.";
      case "conflict":
        return server || "That time overlaps other work on the schedule.";
      case "bad_state":
        return (
          server ||
          "That can no longer be changed because something else changed first. Refresh and try again."
        );
      case "invalid":
        return server || "Please check the details and try again.";
    }
  }
  return "Something went wrong. Please check your connection and try again.";
}

const retry = (n: number, e: unknown) =>
  !(e instanceof AuthError || e instanceof NotFoundError || e instanceof SchedulingApiError) &&
  n < 1;
const poll = DEMO_MODE ? false : 60_000;

const OWNER = ["owner", "scheduling"] as const;
export const schedulingKeys = {
  schedule: (from: string, to: string) => [...OWNER, "schedule", from, to] as const,
  visit: (id: string) => [...OWNER, "visit", id] as const,
  visits: (partnerId?: string) => [...OWNER, "visits", partnerId ?? "all"] as const,
  community: (partnerId: string) => [...OWNER, "community", partnerId] as const,
  service: () => [...OWNER, "community-service"] as const,
  publicCommunity: (id: string) => ["public", "community", id] as const,
  publicVisit: (id: string, visitId: string) =>
    ["public", "community", id, "visit", visitId] as const,
  status: (token: string) => ["public", "status", token] as const,
};

function refresh(qc: QueryClient, opts: { customers?: boolean; community?: boolean } = {}) {
  void qc.invalidateQueries({ queryKey: [...OWNER, "schedule"] });
  void qc.invalidateQueries({ queryKey: [...OWNER, "visit"] });
  void qc.invalidateQueries({ queryKey: [...OWNER, "visits"] });
  if (opts.customers) {
    // New/updated customer records, history, partnership results and the inbox.
    for (const k of [
      "inquiries",
      "inquiry",
      "history",
      "search",
      "partner",
      "partners",
      "followups",
    ])
      void qc.invalidateQueries({ queryKey: ["owner", k] });
  }
  if (opts.community) void qc.invalidateQueries({ queryKey: [...OWNER, "community"] });
}

// ---- owner queries ----
export function useSchedule(from: string, to: string) {
  return useQuery({
    queryKey: schedulingKeys.schedule(from, to),
    queryFn: () => getOwnerScheduling().getSchedule(from, to),
    refetchInterval: poll,
    refetchOnWindowFocus: true,
    gcTime: 5 * 60_000,
    retry,
  });
}
/** The Worker answers at most 62 days per request, so a longer span is asked for in 56-day pieces. */
const SPAN_CHUNK_DAYS = 56;

/** A schedule over a long span (a customer's history and next months), merged from several short requests. */
export async function loadScheduleSpan(
  client: { getSchedule(from: string, to: string): Promise<Schedule> },
  from: string,
  to: string,
): Promise<Schedule> {
  const windows: Array<[string, string]> = [];
  for (let start = from; start <= to; start = addDaysLocal(start, SPAN_CHUNK_DAYS)) {
    const end = addDaysLocal(start, SPAN_CHUNK_DAYS - 1);
    windows.push([start, end < to ? end : to]);
  }
  const parts = await Promise.all(windows.map(([a, b]) => client.getSchedule(a, b)));
  const appointments = new Map<string, Schedule["appointments"][number]>();
  const visits = new Map<string, Schedule["visits"][number]>();
  for (const part of parts) {
    for (const a of part.appointments) appointments.set(a.id, a);
    for (const v of part.visits) visits.set(v.id, v);
  }
  return { from, to, appointments: [...appointments.values()], visits: [...visits.values()] };
}

export function useScheduleSpan(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: schedulingKeys.schedule(from, to),
    enabled,
    queryFn: () => loadScheduleSpan(getOwnerScheduling(), from, to),
    refetchInterval: poll,
    refetchOnWindowFocus: true,
    gcTime: 5 * 60_000,
    retry,
  });
}
/** Today's schedule (Georgia date). */
export function useToday(now: Date = new Date()) {
  const d = todayLocal(now);
  return useSchedule(d, d);
}
export function useVisit(id: string | undefined) {
  return useQuery({
    queryKey: schedulingKeys.visit(id ?? ""),
    queryFn: () => getOwnerScheduling().getVisit(id!),
    enabled: !!id,
    refetchInterval: poll,
    retry,
  });
}
export function useVisits(partnerId?: string) {
  return useQuery({
    queryKey: schedulingKeys.visits(partnerId),
    queryFn: () => getOwnerScheduling().listVisits(partnerId),
    refetchInterval: poll,
    retry,
  });
}
export function useCommunitySettings(partnerId: string | undefined) {
  return useQuery({
    queryKey: schedulingKeys.community(partnerId ?? ""),
    queryFn: () => getOwnerScheduling().getCommunitySettings(partnerId!),
    enabled: !!partnerId,
    retry,
  });
}
export function useCommunityService() {
  return useQuery({
    queryKey: schedulingKeys.service(),
    queryFn: () => getOwnerScheduling().getCommunityService(),
    retry,
  });
}

// ---- owner mutations ----
/** One key per user action: stable across retries after an error, rotated after success. */
function useActionKey() {
  const ref = useRef(newKey());
  return { get: () => ref.current, rotate: () => void (ref.current = newKey()) };
}
type WithKey<T extends { idempotencyKey: string }> = Omit<T, "idempotencyKey"> & {
  idempotencyKey?: string;
};

export function useCreatePrivate() {
  const qc = useQueryClient();
  const key = useActionKey();
  return useMutation({
    mutationFn: (v: WithKey<PrivateAppointmentInput>) =>
      getOwnerScheduling().createPrivate({ ...v, idempotencyKey: v.idempotencyKey ?? key.get() }),
    onSuccess: () => {
      key.rotate();
      refresh(qc, { customers: true });
    },
  });
}
export function useUpdateAppointment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; patch: PrivateAppointmentPatch }) =>
      getOwnerScheduling().updateAppointment(v.id, v.patch),
    onSuccess: () => refresh(qc),
  });
}
export function useCancelAppointment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => getOwnerScheduling().cancelAppointment(id),
    onSuccess: () => refresh(qc),
  });
}
export function useCompleteAppointment() {
  const qc = useQueryClient();
  const key = useActionKey();
  return useMutation({
    mutationFn: (v: { id: string; input: WithKey<CompleteInput> }) =>
      getOwnerScheduling().completeAppointment(v.id, {
        ...v.input,
        idempotencyKey: v.input.idempotencyKey ?? key.get(),
      }),
    onSuccess: () => {
      key.rotate();
      refresh(qc, { customers: true });
    },
  });
}
export function useBlockTime() {
  const qc = useQueryClient();
  const key = useActionKey();
  return useMutation({
    mutationFn: (v: {
      localDate: string;
      startTime: string;
      endTime: string;
      notes?: string;
      idempotencyKey?: string;
    }) => getOwnerScheduling().blockTime({ ...v, idempotencyKey: v.idempotencyKey ?? key.get() }),
    onSuccess: () => {
      key.rotate();
      refresh(qc);
    },
  });
}
export function usePreviewVisit() {
  return useMutation({
    mutationFn: (v: Omit<VisitInput, "idempotencyKey">) => getOwnerScheduling().previewVisit(v),
  });
}
export function useCreateVisit() {
  const qc = useQueryClient();
  const key = useActionKey();
  return useMutation({
    mutationFn: (v: WithKey<VisitInput>) =>
      getOwnerScheduling().createVisit({ ...v, idempotencyKey: v.idempotencyKey ?? key.get() }),
    onSuccess: () => {
      key.rotate();
      refresh(qc);
    },
  });
}
export function useUpdateVisit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: {
      id: string;
      patch: Partial<Omit<VisitInput, "partnerId" | "idempotencyKey">>;
    }) => getOwnerScheduling().updateVisit(v.id, v.patch),
    onSuccess: () => refresh(qc),
  });
}
const visitAction = (act: "confirmVisit" | "closeVisit" | "cancelVisit") =>
  function useVisitAction() {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: (id: string) => getOwnerScheduling()[act](id),
      onSuccess: () => refresh(qc, { customers: true }),
    });
  };
export const useConfirmVisit = visitAction("confirmVisit");
export const useCloseVisit = visitAction("closeVisit");
export const useCancelVisit = visitAction("cancelVisit");
export function useAddReservation() {
  const qc = useQueryClient();
  const key = useActionKey();
  return useMutation({
    mutationFn: (v: { visitId: string; input: WithKey<ManualReservationInput> }) =>
      getOwnerScheduling().addManualReservation(v.visitId, {
        ...v.input,
        idempotencyKey: v.input.idempotencyKey ?? key.get(),
      }),
    onSuccess: () => {
      key.rotate();
      refresh(qc, { customers: true });
    },
  });
}
export function useMoveAppointment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; slotIndex: number }) =>
      getOwnerScheduling().moveAppointment(v.id, v.slotIndex),
    onSuccess: () => refresh(qc),
  });
}
export function useSaveCommunitySettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { partnerId: string; patch: Partial<CommunitySettings> }) =>
      getOwnerScheduling().saveCommunitySettings(v.partnerId, v.patch),
    onSuccess: () => refresh(qc, { community: true }),
  });
}
export function useActivateCommunity() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (partnerId: string) => getOwnerScheduling().activateCommunity(partnerId),
    onSuccess: () => refresh(qc, { community: true }),
  });
}
export function useSaveCommunityService() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (s: CommunityService) => getOwnerScheduling().saveCommunityService(s),
    onSuccess: () => void qc.invalidateQueries({ queryKey: schedulingKeys.service() }),
  });
}

// ---- public ----
export function usePublicCommunity(communityId: string | undefined) {
  return useQuery({
    queryKey: schedulingKeys.publicCommunity(communityId ?? ""),
    queryFn: () => getPublicScheduling().getCommunity(communityId!),
    enabled: !!communityId,
    refetchOnWindowFocus: true,
    retry,
  });
}
export function usePublicVisit(communityId: string | undefined, visitId: string | undefined) {
  return useQuery({
    queryKey: schedulingKeys.publicVisit(communityId ?? "", visitId ?? ""),
    queryFn: () => getPublicScheduling().getVisit(communityId!, visitId!),
    enabled: !!communityId && !!visitId,
    refetchOnWindowFocus: true,
    retry,
  });
}
/** `requestId` stays the same for retries of one submission (server dedupes), then rotates on success. */
export function useRequestSlot() {
  const qc = useQueryClient();
  const key = useActionKey();
  return useMutation({
    mutationFn: (v: {
      communityId: string;
      visitId: string;
      input: Omit<ResidentRequestInput, "requestId"> & { requestId?: string };
    }) =>
      getPublicScheduling().requestSlot(v.communityId, v.visitId, {
        ...v.input,
        requestId: v.input.requestId ?? key.get(),
      }),
    onSuccess: (_r, v) => {
      key.rotate();
      void qc.invalidateQueries({ queryKey: schedulingKeys.publicVisit(v.communityId, v.visitId) });
      void qc.invalidateQueries({ queryKey: schedulingKeys.publicCommunity(v.communityId) });
    },
    onError: (e, v) => {
      // The slot is gone: refresh availability so the resident sees what is still free.
      if (e instanceof SchedulingApiError)
        void qc.invalidateQueries({
          queryKey: schedulingKeys.publicVisit(v.communityId, v.visitId),
        });
    },
  });
}
/** Status by private token. Cached in memory only; the token is never put in a URL path or storage. */
export function useResidentStatus(token: string | undefined) {
  return useQuery({
    queryKey: schedulingKeys.status(token ?? ""),
    queryFn: () => getPublicScheduling().getStatus(token!),
    enabled: !!token,
    refetchOnWindowFocus: true,
    gcTime: 60_000,
    retry,
  });
}
