import { useCallback, useState, type ReactNode } from "react";
import type { Appointment } from "@/shared/scheduling-types";
import type { AddPrefill } from "./agenda";
import { AppointmentDetail } from "./AppointmentDetail";
import { AppointmentForm } from "./AppointmentForm";
import { CompleteForm } from "./CompleteForm";
import { Sheet } from "./Sheet";

type Flow =
  | { t: "add"; prefill?: AddPrefill | undefined }
  | { t: "view"; appt: Appointment }
  | { t: "edit"; appt: Appointment }
  | { t: "complete"; appt: Appointment };

/** Optional say in where keyboard focus lands when the sheet closes (default: the control that opened it). */
export interface FlowFocus {
  /** Selector of the control to return to (use when the opener is a menu item that disappears). */
  returnTo?: string;
  /** Used when the opener and `returnTo` are gone (the card left the list). */
  fallback?: () => HTMLElement | null;
}

const OPEN_META = {
  add: {
    title: "Add appointment",
    description: "Customer, vehicle and service, then day and time.",
  },
  view: { title: "Appointment", description: undefined },
  edit: { title: "Change appointment", description: "Update the details, then save." },
  complete: {
    title: "Complete job",
    description: "Confirm the work you completed. Add the amount charged or notes if you'd like.",
  },
} as const;

/** After a save the heading says what happened, not what to do. */
const DONE_TITLE = {
  add: "Appointment saved",
  edit: "Appointment changed",
  complete: "Job saved",
} as const;

/**
 * One place that owns the appointment sheets (add, view, change, complete) so Home, Schedule and the
 * customer page open exactly the same ones. Render `node` once on the page.
 */
export function useAppointmentFlow(): {
  openAdd: (prefill?: AddPrefill, focus?: FlowFocus) => void;
  openView: (a: Appointment) => void;
  openComplete: (a: Appointment) => void;
  node: ReactNode;
} {
  const [state, setState] = useState<{
    flow: Flow;
    n: number;
    focus?: FlowFocus | undefined;
    done: boolean;
  } | null>(null);
  const open = useCallback(
    (flow: Flow, focus?: FlowFocus) =>
      setState((s) => ({ flow, n: (s?.n ?? 0) + 1, focus: focus ?? s?.focus, done: false })),
    [],
  );
  const close = useCallback(() => setState(null), []);
  const markDone = useCallback(() => setState((s) => (s ? { ...s, done: true } : s)), []);

  let node: ReactNode = null;
  if (state) {
    const { flow, n, focus, done } = state;
    const meta =
      done && flow.t !== "view"
        ? { title: DONE_TITLE[flow.t], description: undefined }
        : OPEN_META[flow.t];
    node = (
      <Sheet
        open
        onClose={close}
        title={meta.title}
        description={meta.description}
        returnFocusTo={focus?.returnTo}
        returnFocusFallback={
          focus?.fallback ??
          (flow.t === "add"
            ? undefined
            : () => document.querySelector<HTMLElement>(`[data-appt-id="${flow.appt.id}"]`))
        }
      >
        {flow.t === "add" && (
          <AppointmentForm key={n} prefill={flow.prefill} onClose={close} onSaved={markDone} />
        )}
        {flow.t === "edit" && (
          <AppointmentForm key={n} editing={flow.appt} onClose={close} onSaved={markDone} />
        )}
        {flow.t === "complete" && (
          <CompleteForm key={n} appt={flow.appt} onClose={close} onSaved={markDone} />
        )}
        {flow.t === "view" && (
          <AppointmentDetail
            key={n}
            appt={flow.appt}
            onClose={close}
            onEdit={(appt) => open({ t: "edit", appt })}
            onComplete={(appt) => open({ t: "complete", appt })}
          />
        )}
      </Sheet>
    );
  }
  return {
    openAdd: (prefill, focus) => open({ t: "add", prefill }, focus),
    openView: (appt) => open({ t: "view", appt }),
    openComplete: (appt) => open({ t: "complete", appt }),
    node,
  };
}
