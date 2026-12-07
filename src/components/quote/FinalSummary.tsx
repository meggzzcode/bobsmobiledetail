import { formatPreferredDate } from "@/features/quote/message";
import {
  CONTACT_LABELS,
  concernLabel,
  conditionLabel,
  timeText,
  vehicleLabel,
  type EstimateDisplay,
  type QuoteForm,
  type StepId,
} from "@/features/quote/flow";
import { quoteContent } from "@/content";
import { HELP_ME_CHOOSE } from "@/shared/pricing";
import { EstimateLines } from "./Estimate";

interface Row {
  label: string;
  value: string;
  step: StepId;
}

/** The compact final request summary inside step 3 (there is no separate review step). */
export function FinalSummary({
  form,
  serviceName,
  extraNames,
  display,
  onEdit,
}: {
  form: QuoteForm;
  serviceName: string;
  extraNames: string[];
  display: EstimateDisplay;
  onEdit: (step: StepId) => void;
}) {
  const when = [formatPreferredDate(form.date), timeText(form.time, quoteContent.timeWindows)]
    .filter(Boolean)
    .join(" · ");
  const interests = [
    form.additionalVehicle ? "Another vehicle" : "",
    form.recurring ? "Regular maintenance visits" : "",
  ].filter(Boolean);
  const rows: (Row | null)[] = [
    {
      label: "Vehicle",
      value: [vehicleLabel(form.vehicle), form.makeModel.trim()].filter(Boolean).join(" · "),
      step: 1,
    },
    {
      label: "Service",
      value:
        form.serviceId === HELP_ME_CHOOSE ? "Help me choose (personalized quote)" : serviceName,
      step: 2,
    },
    extraNames.length ? { label: "Extras", value: extraNames.join(", "), step: 2 } : null,
    form.concerns.length
      ? { label: "Help with", value: form.concerns.map(concernLabel).join(", "), step: 2 }
      : null,
    form.condition ? { label: "Condition", value: conditionLabel(form.condition), step: 2 } : null,
    interests.length ? { label: "Also interested in", value: interests.join(", "), step: 2 } : null,
    {
      label: "Location",
      value: [form.city.trim(), form.zip.trim()].filter(Boolean).join(" "),
      step: 3,
    },
    when ? { label: "Preferred time", value: when, step: 3 } : null,
    form.contactPreference
      ? { label: "Contact by", value: CONTACT_LABELS[form.contactPreference], step: 3 }
      : null,
  ];
  return (
    <section
      aria-labelledby="summary-h"
      data-testid="final-summary"
      className="rounded-md border border-line-light bg-white p-4 sm:p-5"
    >
      <h3 id="summary-h" className="font-display text-2xl font-bold text-ink">
        Your request
      </h3>
      <dl className="mt-2 divide-y divide-line-light text-[0.95rem]">
        {rows
          .filter((r): r is Row => !!r && !!r.value)
          .map((r) => (
            <div
              key={r.label}
              className="grid grid-cols-[7.5rem_minmax(0,1fr)_auto] items-baseline gap-x-3 py-2"
            >
              <dt className="text-muted-ink">{r.label}</dt>
              <dd className="min-w-0 break-words text-ink">{r.value}</dd>
              <dd>
                <button
                  type="button"
                  onClick={() => onEdit(r.step)}
                  aria-label={`Edit ${r.label.toLowerCase()}`}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm font-semibold text-teal-deep underline underline-offset-4"
                >
                  Edit
                </button>
              </dd>
            </div>
          ))}
      </dl>
      <div className="mt-3 border-t border-line-dark/20 pt-3">
        <p className="font-semibold text-ink">Estimate</p>
        <EstimateLines display={display} />
      </div>
    </section>
  );
}
