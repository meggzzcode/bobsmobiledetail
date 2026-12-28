import { formatPreferredDate } from "@/features/quote/message";
import {
  CONTACT_LABELS,
  concernLabel,
  conditionLabel,
  timeText,
  vehicleLabel,
  type EstimateDisplay,
  type FieldId,
  type QuoteForm,
  type StepId,
} from "@/features/quote/flow";
import { quoteContent } from "@/content";
import { TravelNote } from "@/components/site/travel-note";
import { HELP_ME_CHOOSE } from "@/shared/pricing";
import { EstimateLines } from "./Estimate";

interface Row {
  label: string;
  value: string;
  step: StepId;
  field: FieldId;
  secondary?: boolean;
}

/**
 * The final request summary inside step 3 (there is no separate review step). The estimate leads; the
 * details follow compactly; the vehicle answers (help with, condition, interests) are secondary.
 */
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
  onEdit: (step: StepId, field: FieldId) => void;
}) {
  const when = [formatPreferredDate(form.date), timeText(form.time, quoteContent.timeWindows)]
    .filter(Boolean)
    .join(" · ");
  const interests = [
    form.additionalVehicle ? "another vehicle" : "",
    form.recurring ? "regular maintenance visits" : "",
  ].filter(Boolean);
  const notesForBob = [
    form.concerns.length ? `Help with: ${form.concerns.map(concernLabel).join(", ")}` : "",
    form.condition ? `Condition: ${conditionLabel(form.condition)}` : "",
    interests.length ? `Also mentioned: ${interests.join(", ")}` : "",
  ].filter(Boolean);
  const service =
    form.serviceId === HELP_ME_CHOOSE ? "Help me choose (personalized quote)" : serviceName;
  const rows: (Row | null)[] = [
    {
      label: "Vehicle",
      value: [vehicleLabel(form.vehicle), form.makeModel.trim()].filter(Boolean).join(" · "),
      step: 1,
      field: "vehicle",
    },
    { label: "Service", value: service, step: 2, field: "service" },
    extraNames.length
      ? { label: "Extras", value: extraNames.join(", "), step: 2, field: "service" }
      : null,
    {
      label: "Location",
      value: [form.street.trim(), `${form.city.trim()} ${form.zip.trim()}`.trim()]
        .filter(Boolean)
        .join(", "),
      step: 3,
      field: "city",
    },
    { label: "Timing", value: when || "Flexible", step: 3, field: "date" },
    form.contactPreference
      ? {
          label: "Contact by",
          value: CONTACT_LABELS[form.contactPreference],
          step: 3,
          field: "phone",
        }
      : null,
    notesForBob.length
      ? {
          label: "For Bob",
          value: notesForBob.join(". "),
          step: 2,
          field: "concerns",
          secondary: true,
        }
      : null,
  ];
  return (
    <section aria-labelledby="summary-h" data-testid="final-summary" className="space-y-3">
      <h3 id="summary-h" className="font-display text-xl font-bold text-ink">
        Review your request
      </h3>
      <div
        data-testid="summary-estimate"
        className="rounded-md border-2 border-teal-deep bg-white p-3.5 sm:p-4"
      >
        <p className="font-semibold text-ink">
          {display.rows.some((r) => r.total) ? "Website estimate" : "Bob will quote this"}
        </p>
        <EstimateLines display={display} />
      </div>
      <dl className="divide-y divide-line-light rounded-md border border-line-light bg-white px-3.5 text-[0.95rem]">
        {rows
          .filter((r): r is Row => !!r && !!r.value)
          .map((r) => (
            <div
              key={r.label}
              className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-baseline gap-x-3 py-1"
            >
              <dt className="text-muted-ink">{r.label}</dt>
              <dd
                className={`min-w-0 break-words ${r.secondary ? "text-sm text-slate" : "text-ink"}`}
              >
                {r.value}
              </dd>
              <dd>
                <button
                  type="button"
                  onClick={() => onEdit(r.step, r.field)}
                  aria-label={`Edit ${r.label.toLowerCase()}`}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm font-semibold text-teal-deep underline underline-offset-4"
                >
                  Edit
                </button>
              </dd>
            </div>
          ))}
      </dl>
      <TravelNote />
    </section>
  );
}
