import { useSyncExternalStore } from "react";
import { DEMO_MODE } from "@/config/demo";
import { normalizePhone } from "@/shared/normalize";
import {
  SAMPLE_INQUIRIES,
  SAMPLE_NOTIFICATIONS,
  SCHEDULING_FIXTURE_CUSTOMERS,
} from "./sample-inquiries";
import {
  MAX_LOG_ENTRIES,
  checkFollowUpDate,
  checkManualDates,
  checkServiceDays,
  newPartnerCode,
  statusForStage,
  type ManualInput,
  type OwnerPatch,
} from "@/shared/outbound";
import { DEFAULT_RETENTION, type RetentionSettings } from "./health";
import type { Completion, Inquiry, InquiryStatus, NewInquiry, OwnerNotification } from "./types";

/**
 * In-memory demo store for the Business Manager. Lives for the current visit only:
 * nothing is written to browser storage or sent anywhere, and a reload resets it.
 * Production: replace with protected, server-backed reads/writes behind the same functions.
 */
export interface ManagerState {
  inquiries: Inquiry[];
  notifications: OwnerNotification[];
  /** Notification shown as an in-app banner the next time the manager is open. */
  toast: OwnerNotification | null;
  settings: { quotes: boolean; partnerships: boolean; permission: "not-asked" | "demo-enabled" };
  /** Demo twin of GET/PUT /api/owner/settings (fictional; reset with the demo data). */
  retention: RetentionSettings;
}

/** A customer record created without a website request (owner-added, or a demo schedule fixture). */
function customerRecord(
  id: string,
  c: { name: string; phone: string; email?: string; vehicle?: string; agreed?: boolean },
  receivedAt: string,
  fixture: boolean,
): Inquiry {
  return {
    kind: "quote",
    id,
    origin: fixture ? "sample" : "manual-demo",
    addedBy: fixture ? "website" : "manual",
    receivedAt,
    status: c.agreed ? "agreed" : "contacted",
    note: "",
    name: c.name,
    phone: c.phone,
    email: c.email ?? "",
    location: "",
    notes: "",
    leadSource: "",
    leadSourceNote: "",
    followUpDate: "",
    vehicle: "",
    makeModel: c.vehicle ?? "",
    concern: "",
    service: "",
    condition: "",
    preferredDate: "",
    preferredTime: "",
    flexibleDates: false,
    recurring: false,
    partnerId: null,
  };
}

// Sample records exist ONLY in demonstration mode; a production build never contains or renders them.
// The schedule's fictional customers are included from the start (not added when Schedule first loads), so
// every screen counts the same records however the owner arrived.
const initial: ManagerState = {
  inquiries: DEMO_MODE
    ? [
        ...SAMPLE_INQUIRIES,
        ...SCHEDULING_FIXTURE_CUSTOMERS.map((c, n) =>
          customerRecord(`qm-demo-fx${n + 1}`, c, "2026-12-04T15:00:00-05:00", true),
        ),
      ]
    : [],
  notifications: DEMO_MODE ? SAMPLE_NOTIFICATIONS : [],
  toast: null,
  settings: { quotes: true, partnerships: true, permission: "not-asked" },
  retention: DEFAULT_RETENTION,
};

let state: ManagerState = initial;
const listeners = new Set<() => void>();
function set(next: ManagerState) {
  state = next;
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useManager<T>(select: (s: ManagerState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => select(state),
    () => select(initial),
  );
}

export const inquirySource = {
  list: () => state.inquiries,
  get: (id: string) => state.inquiries.find((i) => i.id === id),
};

let seq = 0;
/** Adds an inquiry to the top of the inbox as New and raises an in-app notification. */
export function addInquiry(inq: NewInquiry, now: Date = new Date()): Inquiry {
  seq += 1;
  const id = `${inq.kind === "quote" ? "q" : "p"}-demo-${seq}`;
  const full = { ...inq, id, status: "new", note: "", receivedAt: now.toISOString() } as Inquiry;
  const enabled = inq.kind === "quote" ? state.settings.quotes : state.settings.partnerships;
  const n: OwnerNotification = {
    id: `n-demo-${seq}`,
    inquiryId: id,
    title: inq.kind === "quote" ? "New detailing quote request" : "New partnership inquiry",
    body:
      inq.kind === "quote"
        ? "A new customer inquiry is waiting. Tap to review the details."
        : "A community or business would like to talk. Tap to review the details.",
    at: full.receivedAt,
    read: false,
  };
  set({
    ...state,
    inquiries: [full, ...state.inquiries],
    notifications: enabled ? [n, ...state.notifications] : state.notifications,
    toast: enabled ? n : state.toast,
  });
  return full;
}

export function setStatus(id: string, status: InquiryStatus) {
  set({ ...state, inquiries: state.inquiries.map((i) => (i.id === id ? { ...i, status } : i)) });
}
export function setNote(id: string, note: string) {
  set({ ...state, inquiries: state.inquiries.map((i) => (i.id === id ? { ...i, note } : i)) });
}
export function setCompletion(id: string, completion: Completion | null) {
  set({
    ...state,
    inquiries: state.inquiries.map((i) => (i.id === id ? { ...i, completion } : i)),
  });
}
/**
 * Owner adds a lead or partnership by hand (demo twin of POST /api/owner/inquiries). The Worker has
 * already validated with the same shared schema in live mode; here the caller validates first.
 * Starts as "Contacted" and raises no notification, exactly like the Worker.
 */
export function addManual(v: ManualInput, now: Date = new Date()): Inquiry | "invalid" {
  if (checkManualDates(v, now).length) return "invalid";
  if (v.kind === "quote" && v.partnerId) {
    const t = state.inquiries.find((i) => i.id === v.partnerId);
    if (t?.kind !== "partnership") return "invalid";
  }
  seq += 1;
  const base = {
    id: `${v.kind === "quote" ? "q" : "p"}m-demo-${seq}`,
    origin: "manual-demo" as const,
    addedBy: "manual" as const,
    receivedAt: now.toISOString(),
    status: "contacted" as const,
    note: v.note,
    name: v.name,
    phone: v.phone,
    email: v.email,
    location: v.location,
    notes: "",
    leadSource: v.leadSource,
    leadSourceNote: v.leadSourceNote,
    followUpDate: v.followUpDate,
  };
  const full: Inquiry =
    v.kind === "quote"
      ? {
          ...base,
          kind: "quote",
          vehicle: "",
          makeModel: v.vehicle,
          concern: "",
          service: "",
          condition: "",
          preferredDate: "",
          preferredTime: "",
          flexibleDates: false,
          recurring: false,
          partnerId: v.partnerId,
          ...(v.org ? { org: v.org } : {}),
        }
      : {
          ...base,
          kind: "partnership",
          org: v.org,
          propertyType: "",
          arrangement: "",
          timeframe: "",
          interest: "",
          extras: { stage: v.stage, agreed: "", log: [], serviceDays: [], linkCode: null },
        };
  set({ ...state, inquiries: [full, ...state.inquiries] });
  return full;
}

/**
 * Demo twin of PATCH /api/owner/inquiries/:id: same shared rules (stage -> status mapping, caps,
 * date bounds, partner pointing at a partnership only). Returns "invalid" without changing anything.
 */
export function patchLocal(id: string, d: OwnerPatch, now: Date = new Date()): "ok" | "invalid" {
  const cur = state.inquiries.find((i) => i.id === id);
  if (!cur) return "invalid";
  const isPartner = cur.kind === "partnership";
  if (
    !isPartner &&
    (d.partnerStage !== undefined ||
      d.arrangement !== undefined ||
      d.addNote !== undefined ||
      d.deleteNote !== undefined ||
      d.serviceDays !== undefined)
  )
    return "invalid";
  if (isPartner && d.partnerId !== undefined) return "invalid";
  if (d.followUpDate && checkFollowUpDate(d.followUpDate, now)) return "invalid";
  if (d.serviceDays && !checkServiceDays(d.serviceDays, now)) return "invalid";
  if (d.partnerId) {
    if (state.inquiries.find((i) => i.id === d.partnerId)?.kind !== "partnership") return "invalid";
  }
  const status =
    d.status ?? (d.partnerStage ? statusForStage(d.partnerStage, cur.status) : undefined);
  const next = { ...cur } as Inquiry;
  if (status !== undefined) next.status = status;
  if (d.note !== undefined) next.note = d.note;
  if (d.followUpDate !== undefined) next.followUpDate = d.followUpDate ?? "";
  if (d.leadSource !== undefined) next.leadSource = d.leadSource;
  if (d.leadSourceNote !== undefined) next.leadSourceNote = d.leadSourceNote;
  if (d.partnerId !== undefined) next.partnerId = d.partnerId;
  if (next.kind === "partnership") {
    const x = { stage: null, agreed: "", log: [], serviceDays: [], linkCode: null, ...next.extras };
    if (d.partnerStage !== undefined) x.stage = d.partnerStage;
    if (d.arrangement !== undefined) x.agreed = d.arrangement;
    let log = x.log;
    if (d.deleteNote !== undefined) log = log.filter((e) => e.at !== d.deleteNote);
    if (d.addNote !== undefined) {
      if (log.length >= MAX_LOG_ENTRIES) return "invalid";
      let t = now.getTime();
      while (log.some((e) => e.at === new Date(t).toISOString())) t += 1;
      log = [...log, { at: new Date(t).toISOString(), text: d.addNote }];
    }
    x.log = log;
    if (d.serviceDays !== undefined)
      x.serviceDays = [...d.serviceDays].sort((a, b) => (a.date < b.date ? 1 : -1));
    next.extras = x;
  }
  set({ ...state, inquiries: state.inquiries.map((i) => (i.id === id ? next : i)) });
  return "ok";
}

/** Demo twin of the link-code endpoints. The code is fictional: the demo site resolves nothing. */
export function setLinkCodeLocal(id: string, action: "generate" | "revoke") {
  set({
    ...state,
    inquiries: state.inquiries.map((i) =>
      i.id === id && i.kind === "partnership"
        ? {
            ...i,
            extras: {
              stage: null,
              agreed: "",
              log: [],
              serviceDays: [],
              ...i.extras,
              linkCode: action === "generate" ? newPartnerCode() : null,
            },
          }
        : i,
    ),
  });
}

export function removeInquiry(id: string) {
  set({
    ...state,
    // Customer records referred by a deleted partnership are kept; only the link is cleared.
    inquiries: state.inquiries
      .filter((i) => i.id !== id)
      .map((i) => (i.partnerId === id ? { ...i, partnerId: null } : i)),
    notifications: state.notifications.filter((n) => n.inquiryId !== id),
    toast: state.toast?.inquiryId === id ? null : state.toast,
  });
}
export function markRead(inquiryId: string) {
  set({
    ...state,
    notifications: state.notifications.map((n) =>
      n.inquiryId === inquiryId ? { ...n, read: true } : n,
    ),
    toast: state.toast?.inquiryId === inquiryId ? null : state.toast,
  });
}
export function dismissToast() {
  set({ ...state, toast: null });
}
export function updateSettings(p: Partial<ManagerState["settings"]>) {
  set({ ...state, settings: { ...state.settings, ...p } });
}
export function setRetentionLocal(r: Pick<RetentionSettings, "mode" | "days">) {
  set({ ...state, retention: { ...r, source: "owner" } });
}
export function resetManager() {
  set(initial);
}

/**
 * Scheduling demo: one customer record per phone number (normalized, so formats match), created
 * without an inbox notification. Returns the existing record when the phone is already known.
 * Scheduling, Inquiries and history therefore share one source of truth.
 */
export function findOrCreateCustomerLocal(
  c: { name: string; phone: string; email?: string; vehicle?: string },
  now: Date = new Date(),
  /** Fictional demo fixtures are not "added by you". */
  fixture = false,
): Inquiry {
  const key = normalizePhone(c.phone);
  const hit = key
    ? state.inquiries.find((i) => i.kind === "quote" && normalizePhone(i.phone) === key)
    : undefined;
  if (hit) return hit;
  seq += 1;
  const full = customerRecord(`qm-demo-${seq}`, c, now.toISOString(), fixture);
  set({ ...state, inquiries: [full, ...state.inquiries] });
  return full;
}
/** Points a customer record at the partnership that brought the work (completed community visits). */
export function setCustomerPartnerLocal(id: string, partnerId: string | null) {
  set({
    ...state,
    inquiries: state.inquiries.map((i) =>
      i.id === id && i.kind === "quote" ? { ...i, partnerId } : i,
    ),
  });
}
