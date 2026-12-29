/** "Due for a text": when Bob is reminded to follow up. Days since the last job; two texts at most. */
export const NUDGE_DAYS: readonly [number, number] = [90, 180];
/** How long a sent text stays listed, so a text that was never sent can be undone. */
export const NUDGE_UNDO_DAYS = 7;

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export interface NudgeState {
  /** Whole days since the last completed job. */
  days: number;
  /** A text can be sent now. */
  due: boolean;
  /** YYYY-MM-DD of the latest text since that job, else null. */
  textedOn: string | null;
}

/**
 * Where one customer stands. `texts` are the dates (YYYY-MM-DD) Bob has texted them, any order; only those on
 * or after the last job count, so a new job starts again from nothing. null = not listed.
 */
export function nudgeState(lastDone: string, texts: string[], today: string): NudgeState | null {
  const days = daysBetween(lastDone, today);
  const since = texts.filter((d) => d >= lastDone).sort();
  const textedOn = since.at(-1) ?? null;
  const next = NUDGE_DAYS[since.length];
  // The second text also keeps its distance from the first, however late the first one went.
  const due =
    next !== undefined &&
    days >= next &&
    (!textedOn || daysBetween(textedOn, today) >= NUDGE_DAYS[1] - NUDGE_DAYS[0]);
  const recent = textedOn !== null && daysBetween(textedOn, today) < NUDGE_UNDO_DAYS;
  return due || recent ? { days, due, textedOn } : null;
}

export interface NudgeDto extends NudgeState {
  /** Their latest completed record. */
  inquiryId: string;
  name: string;
  phone: string;
}
