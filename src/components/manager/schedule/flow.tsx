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

/**
 * One place that owns the appointment sheets (add, view, change, complete) so Home, Schedule and the
 * customer page open exactly the same ones. Render `node` once on the page.
 */
export function useAppointmentFlow(): {
  openAdd: (prefill?: AddPrefill) => void;
  openView: (a: Appointment) => void;
  openComplete: (a: Appointment) => void;
  node: ReactNode;
} {
  const [state, setState] = useState<{ flow: Flow; n: number } | null>(null);
  const open = useCallback((flow: Flow) => setState((s) => ({ flow, n: (s?.n ?? 0) + 1 })), []);
  const close = useCallback(() => setState(null), []);

  let node: ReactNode = null;
  if (state) {
    const { flow, n } = state;
    const meta = {
      add: { title: "Add appointment", description: "Pick the customer, the day and the time." },
      view: { title: "Appointment", description: undefined },
      edit: { title: "Change appointment", description: "Update the details, then save." },
      complete: {
        title: "Complete job",
        description:
          "Confirm the work you completed. Add the amount charged or notes if you'd like.",
      },
    }[flow.t];
    node = (
      <Sheet open onClose={close} title={meta.title} description={meta.description}>
        {flow.t === "add" && <AppointmentForm key={n} prefill={flow.prefill} onClose={close} />}
        {flow.t === "edit" && <AppointmentForm key={n} editing={flow.appt} onClose={close} />}
        {flow.t === "complete" && <CompleteForm key={n} appt={flow.appt} onClose={close} />}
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
    openAdd: (prefill) => open({ t: "add", prefill }),
    openView: (appt) => open({ t: "view", appt }),
    openComplete: (appt) => open({ t: "complete", appt }),
    node,
  };
}
