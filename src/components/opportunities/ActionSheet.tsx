import { useState } from "react";
import { Check } from "lucide-react";
import { btn } from "@/components/site/btn";
import { Sheet } from "@/components/manager/schedule/Sheet";
import { useOpportunityActions } from "@/features/opportunities/hooks";
import { inDays, today } from "@/features/opportunities/format";
import type { OpportunityCard } from "@/features/opportunities/types";
import { formatLocalDateShort } from "@/features/scheduling";
import { OPP_FIELD } from "./meta";

export type ActionKind = "snooze" | "reached" | "dismiss" | "restrict";

export interface ActionDone {
  text: string;
  /** Present after "Do not suggest promotional contact": a deliberate way back. */
  undoRestrictionFor?: string;
}

const TITLES: Record<ActionKind, string> = {
  snooze: "Remind me later",
  reached: "Mark as reached out",
  dismiss: "Dismiss this suggestion",
  restrict: "Do not suggest promotional contact",
};

type Choice = "a" | "b" | "pick";

/** One date choice: two quick options or a chosen date (Georgia time, never in the past). */
function DateChoice({
  options,
  value,
  onChange,
  picked,
  onPick,
}: {
  options: { id: "a" | "b"; label: string; days: number }[];
  value: Choice;
  onChange: (c: Choice) => void;
  picked: string;
  onPick: (d: string) => void;
}) {
  const all = [...options, { id: "pick" as const, label: "Choose a date", days: 0 }];
  return (
    <div className="space-y-3">
      <div role="group" aria-label="When" className="grid gap-2">
        {all.map((o) => {
          const on = value === o.id;
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(o.id)}
              className={`flex min-h-12 items-center justify-between gap-2 rounded-md border-2 px-3 text-left font-semibold text-ink ${on ? "border-teal-deep bg-white" : "border-line-light bg-white"}`}
            >
              <span>
                {o.label}
                {o.id !== "pick" && (
                  <span className="block text-sm font-normal text-slate">
                    {formatLocalDateShort(inDays(o.days))}
                  </span>
                )}
              </span>
              {on && <Check className="size-5 text-teal-deep" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      {value === "pick" && (
        <div className="space-y-1">
          <label htmlFor="opp-date" className="text-sm font-medium text-slate">
            Date (Georgia time)
          </label>
          <input
            id="opp-date"
            type="date"
            className={OPP_FIELD}
            min={inDays(1)}
            value={picked}
            onChange={(e) => onPick(e.target.value)}
          />
        </div>
      )}
    </div>
  );
}

export function ActionSheet({
  card,
  kind,
  onClose,
  onDone,
}: {
  card: OpportunityCard;
  kind: ActionKind;
  onClose: () => void;
  onDone: (d: ActionDone) => void;
}) {
  const actions = useOpportunityActions();
  const [choice, setChoice] = useState<Choice>("a");
  const [picked, setPicked] = useState("");
  const [err, setErr] = useState("");
  const options =
    kind === "snooze"
      ? [
          { id: "a" as const, label: "In 7 days", days: 7 },
          { id: "b" as const, label: "In 30 days", days: 30 },
        ]
      : [
          { id: "a" as const, label: "In 30 days", days: 30 },
          { id: "b" as const, label: "In 90 days", days: 90 },
        ];
  const date = choice === "pick" ? picked : inDays(options.find((o) => o.id === choice)?.days ?? 7);
  const needsDate = kind === "snooze";
  const dateOk = !needsDate || (/^\d{4}-\d{2}-\d{2}$/.test(date) && date > today());

  async function confirm() {
    if (!dateOk) {
      setErr("Choose a day after today.");
      return;
    }
    setErr("");
    try {
      if (kind === "restrict") {
        await actions.setRestricted(card.inquiryId, true);
        onDone({
          text: `${card.name} will no longer be suggested. Their record and history are unchanged.`,
          undoRestrictionFor: card.inquiryId,
        });
      } else {
        await actions.record(
          card.primary.key,
          kind === "snooze" ? "snooze" : kind === "reached" ? "reached_out" : "dismiss",
          needsDate ? date : undefined,
        );
        onDone({
          text:
            kind === "snooze"
              ? `Reminder set for ${formatLocalDateShort(date)}. ${card.name} is hidden until then.`
              : kind === "reached"
                ? `Marked as reached out: ${card.name}.`
                : `Dismissed: ${card.name}.`,
        });
      }
    } catch {
      setErr("That did not save. Please try again.");
    }
  }

  const label =
    kind === "snooze"
      ? "Remind me later"
      : kind === "reached"
        ? "Yes, I reached out"
        : kind === "dismiss"
          ? "Dismiss"
          : "Do not suggest promotional contact";

  return (
    <Sheet
      open
      onClose={onClose}
      title={TITLES[kind]}
      description={`${card.name}: ${card.primary.label}`}
    >
      <div className="space-y-4" data-testid={`action-${kind}`}>
        {kind === "snooze" && (
          <p className="text-slate">
            This suggestion is hidden until the day you choose. Nothing is sent to anyone.
          </p>
        )}
        {kind === "reached" && (
          <p className="text-slate">
            Only tap this once you have really contacted {card.name}. Opening Call, Text or Email
            does not record anything. This suggestion will be taken off your list. It can appear
            again only if something new happens, such as another completed job.
          </p>
        )}
        {kind === "dismiss" && (
          <p className="text-slate">
            This suggestion will not come back on its own. It can appear again only if something new
            happens, such as another completed job or a new quote.
          </p>
        )}
        {kind === "restrict" && (
          <p className="text-slate">
            {card.name} will no longer appear in Customer opportunities. Their record, schedule and
            history stay exactly as they are. You can turn this off again on their customer record,
            or right after.
          </p>
        )}
        {needsDate && (
          <DateChoice
            options={options}
            value={choice}
            onChange={setChoice}
            picked={picked}
            onPick={setPicked}
          />
        )}
        {err && (
          <p role="alert" className="text-sm font-semibold text-destructive">
            {err}
          </p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <button
            type="button"
            onClick={() => void confirm()}
            disabled={actions.saving}
            className={btn({ variant: kind === "restrict" ? "ink" : "primary" })}
          >
            {label}
          </button>
          <button type="button" onClick={onClose} className={btn({ variant: "outlineLight" })}>
            Cancel
          </button>
        </div>
      </div>
    </Sheet>
  );
}
