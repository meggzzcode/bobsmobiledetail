import { useSyncExternalStore } from "react";
import { DEMO_MODE } from "@/config/demo";
import { SAMPLE_INQUIRIES, SAMPLE_NOTIFICATIONS } from "./sample-inquiries";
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
}

// Sample records exist ONLY in demonstration mode; a production build never contains or renders them.
const initial: ManagerState = {
  inquiries: DEMO_MODE ? SAMPLE_INQUIRIES : [],
  notifications: DEMO_MODE ? SAMPLE_NOTIFICATIONS : [],
  toast: null,
  settings: { quotes: true, partnerships: true, permission: "not-asked" },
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
export function removeInquiry(id: string) {
  set({
    ...state,
    inquiries: state.inquiries.filter((i) => i.id !== id),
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
export function resetManager() {
  set(initial);
}
