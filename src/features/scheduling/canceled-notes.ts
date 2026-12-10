import { useSyncExternalStore } from "react";
import type { Appointment } from "@/shared/scheduling-types";

/**
 * Canceled appointments leave the schedule (the owner API does not list them), so the customer's page would show
 * no trace of one. This keeps a one-line note for the current visit only: in memory, never in browser storage,
 * and gone on reload. "Undo: put it back" removes the note again.
 */
export type CanceledNote = Pick<
  Appointment,
  "id" | "inquiryId" | "localDate" | "startAt" | "endAt"
>;

let notes: CanceledNote[] = [];
const listeners = new Set<() => void>();
const emit = (next: CanceledNote[]) => {
  notes = next;
  listeners.forEach((l) => l());
};

export function noteCanceled(a: Appointment): void {
  if (!a.inquiryId || notes.some((n) => n.id === a.id)) return;
  emit([
    {
      id: a.id,
      inquiryId: a.inquiryId,
      localDate: a.localDate,
      startAt: a.startAt,
      endAt: a.endAt,
    },
    ...notes,
  ]);
}
export function clearCanceledNote(id: string): void {
  if (notes.some((n) => n.id === id)) emit(notes.filter((n) => n.id !== id));
}
export function resetCanceledNotes(): void {
  if (notes.length) emit([]);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const empty: CanceledNote[] = [];

/** This visit's canceled appointments for one customer, most recent first. */
export function useCanceledNotes(inquiryId: string | undefined): CanceledNote[] {
  const all = useSyncExternalStore(
    subscribe,
    () => notes,
    () => empty,
  );
  return inquiryId ? all.filter((n) => n.inquiryId === inquiryId) : empty;
}
