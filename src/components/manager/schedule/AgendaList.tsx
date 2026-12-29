import type { Appointment } from "@/shared/scheduling-types";
import type { AgendaItem } from "./agenda";
import { AppointmentCard, BlockRow, VisitCard } from "./cards";

/** A chronological list: private appointments, blocked time and grouped community visits. */
export function AgendaList({
  items,
  onView,
  onComplete,
  onRemoveBlock,
}: {
  items: AgendaItem[];
  onView: (a: Appointment) => void;
  onComplete: (a: Appointment) => void;
  onRemoveBlock?: (a: Appointment) => void;
}) {
  return (
    <ul className="space-y-3">
      {items.map((it) => (
        <li key={it.key} data-kind={it.kind}>
          {it.kind === "visit" ? (
            <VisitCard visit={it.visit} />
          ) : it.kind === "block" ? (
            <BlockRow appt={it.appt} onRemove={onRemoveBlock} />
          ) : (
            <AppointmentCard appt={it.appt} onView={onView} onComplete={onComplete} />
          )}
        </li>
      ))}
    </ul>
  );
}
