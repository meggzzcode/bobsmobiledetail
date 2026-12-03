import { checkCompletionDate, completionSchema } from "@/shared/inquiry";
import type { CompletionInput } from "@/shared/inquiry";
import type { Completion } from "./types";

export interface CompletionForm {
  service: string;
  /** Dollars as typed, e.g. "125" or "$125.50". */
  amount: string;
  completedOn: string;
  notes: string;
}

export const EMPTY_FORM: CompletionForm = { service: "", amount: "", completedOn: "", notes: "" };

export function completionToForm(c: Completion | null | undefined): CompletionForm {
  if (!c) return EMPTY_FORM;
  return {
    service: c.service,
    amount: c.amountCents === null ? "" : (c.amountCents / 100).toFixed(2),
    completedOn: c.completedOn,
    notes: c.notes,
  };
}

export const toCompletion = (v: CompletionInput): Completion => ({
  service: v.service,
  amountCents: v.amount === null ? null : Math.round(v.amount * 100),
  completedOn: v.completedOn,
  notes: v.notes,
});

export type ParsedCompletion =
  { ok: true; value: CompletionInput | null } | { ok: false; error: string };

/** Same rules as the Worker (shared schema). An all-empty form means "clear". */
export function parseCompletionForm(f: CompletionForm, now: Date = new Date()): ParsedCompletion {
  const amountText = f.amount.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!f.service.trim() && !amountText && !f.completedOn && !f.notes.trim())
    return { ok: true, value: null };
  let amount: number | null = null;
  if (amountText) {
    if (!/^\d+(\.\d{1,2})?$/.test(amountText))
      return { ok: false, error: "Enter the amount as dollars, like 125 or 125.50." };
    amount = Number(amountText);
  }
  const r = completionSchema.safeParse({
    service: f.service,
    amount,
    completedOn: f.completedOn,
    notes: f.notes,
  });
  if (!r.success) {
    const field = String(r.error.issues[0]?.path[0] ?? "");
    const msg: Record<string, string> = {
      service: "Describe the service in 120 characters or fewer, on one line.",
      amount: "The amount must be between $0 and $100,000.",
      completedOn: "Choose a real date.",
      notes: "Keep the notes under 1,000 characters.",
    };
    return { ok: false, error: msg[field] ?? "Please check the details." };
  }
  const bad = checkCompletionDate(r.data.completedOn, now);
  if (bad) return { ok: false, error: `${bad}.` };
  return { ok: true, value: r.data };
}
