import { useState } from "react";
import { btn } from "@/components/site/btn";
import { useOpportunitySettings } from "@/features/opportunities/hooks";
import {
  DEFAULT_OPPORTUNITY_SETTINGS,
  OPPORTUNITY_CATEGORIES,
  SETTING_CHOICES,
  type OpportunityCategory,
  type OpportunitySettings,
} from "@/features/opportunities/types";
import { CATEGORY_META, OPP_FIELD } from "./meta";

type NumKey = keyof typeof SETTING_CHOICES;

const CHOICES: { key: NumKey; label: string; unit: "days" | "jobs" }[] = [
  { key: "returningDays", label: "Returning customers: days since their last job", unit: "days" },
  { key: "maintenanceDays", label: "Maintenance: days since their last job", unit: "days" },
  { key: "quoteDays", label: "Prices: days after you gave the price", unit: "days" },
  { key: "partnerDays", label: "Previous partners: days since the last visit", unit: "days" },
  { key: "reviewWindowDays", label: "Reviews: days after a finished job", unit: "days" },
  { key: "referralMinJobs", label: "Referrals: completed jobs needed", unit: "jobs" },
];

const SWITCH_LABEL: Record<OpportunityCategory, string> = {
  returning: "Returning customers",
  maintenance: "Maintenance",
  quote: "Prices given",
  vehicle: "Another vehicle",
  partner: "Previous partners",
  review: "Reviews",
  referral: "Referrals",
};

/** The five choices, the category switches and Restore defaults. Saves as you change them. */
export function SettingsPanel() {
  const s = useOpportunitySettings();
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState(false);
  const apply = async (next: OpportunitySettings) => {
    setErr(false);
    setSaved(false);
    try {
      await s.save(next);
      setSaved(true);
    } catch {
      setErr(true);
    }
  };
  const cur = s.settings;
  return (
    <div className="space-y-5" data-testid="opportunity-settings">
      <p className="text-sm text-slate">
        These settings control when opportunities appear on this page. They do not control when
        messages are sent: nothing is ever sent automatically.
      </p>
      <div className="space-y-3">
        {CHOICES.map((c) => (
          <div key={c.key} className="space-y-1">
            <label htmlFor={`opp-set-${c.key}`} className="text-sm font-medium text-slate">
              {c.label}
            </label>
            <select
              id={`opp-set-${c.key}`}
              className={OPP_FIELD}
              value={String(cur[c.key])}
              disabled={s.saving}
              onChange={(e) =>
                void apply({ ...cur, [c.key]: Number(e.target.value) } as OpportunitySettings)
              }
            >
              {SETTING_CHOICES[c.key].map((n) => (
                <option key={n} value={n}>
                  {n} {c.unit}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium text-slate">
          Show these kinds of opportunities
        </legend>
        {OPPORTUNITY_CATEGORIES.map((k) => {
          const Icon = CATEGORY_META[k].Icon;
          return (
            <label
              key={k}
              className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-md border border-line-light bg-white px-3"
            >
              <span className="flex items-center gap-2 font-semibold text-ink">
                <Icon className="size-4" aria-hidden="true" />
                {SWITCH_LABEL[k]}
              </span>
              <span className="flex items-center gap-2 text-sm text-slate">
                {cur.enabled[k] ? "On" : "Off"}
                <input
                  type="checkbox"
                  role="switch"
                  className="size-6 accent-[var(--teal-deep)]"
                  checked={cur.enabled[k]}
                  disabled={s.saving}
                  aria-label={SWITCH_LABEL[k]}
                  onChange={(e) =>
                    void apply({ ...cur, enabled: { ...cur.enabled, [k]: e.target.checked } })
                  }
                />
              </span>
            </label>
          );
        })}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={btn({ variant: "outlineLight", size: "sm" })}
          disabled={s.saving}
          onClick={() => void apply(DEFAULT_OPPORTUNITY_SETTINGS)}
        >
          Restore defaults
        </button>
        {saved && !err && (
          <span role="status" className="text-sm font-semibold text-ink">
            Saved
          </span>
        )}
        {err && (
          <span role="alert" className="text-sm font-semibold text-destructive">
            That did not save. Please try again.
          </span>
        )}
      </div>
    </div>
  );
}
