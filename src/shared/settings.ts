/** Owner settings, health and filter types shared by the Worker and the Business Manager. */
import { z } from "zod";

export type RetentionModeId = "days" | "indefinite";
export const RETENTION_DAYS_MIN = 30;
export const RETENTION_DAYS_MAX = 3650;
export const RETENTION_DAYS_DEFAULT = 365;

export interface RetentionSettingsDto {
  mode: RetentionModeId;
  /** Days kept (completed/closed records) in "days" mode; informational when mode is "indefinite". */
  days: number;
  /** "owner" = saved by the owner in the Business Manager; "env" = the Worker's environment default. */
  source: "env" | "owner";
}

/** GET /api/owner/settings -> `{ ok: true, retention }`. */
export interface SettingsDto {
  retention: RetentionSettingsDto;
}

/** PUT /api/owner/settings body. `retentionDays` is required in "days" mode unless a value is already in force. */
export interface SettingsUpdate {
  retentionMode: RetentionModeId;
  retentionDays?: number;
}

/** GET /api/owner/health. Never carries a secret value, length or fragment. */
export interface HealthDto {
  ok: true;
  checks: {
    database: "ok" | "error";
    schema: { version: number; required: number; ok: boolean };
    turnstileSecret: "configured" | "missing";
    turnstileVerify: "not-tested" | "last-ok" | "last-failed";
    /** Class (never a token) and time of the last verification, or null when none has happened. */
    turnstileLast: { class: string; at: string } | null;
    submissionsEnabled: boolean;
    pushEnabled: boolean;
    pushConfigured: { vapidPublic: boolean; vapidPrivate: boolean; subject: boolean };
    authMode: string;
    retention: RetentionSettingsDto;
  };
  /** Plain-language caveats, e.g. that "configured" does not prove a secret is valid. */
  notes: string[];
}

/**
 * Status filters understood by GET /api/owner/inquiries?filter=...
 *   all        every record (same as no filter)
 *   new        status new
 *   open       new + contacted + quoted + agreed (not completed, not closed)
 *   follow-up  contacted + quoted (who owes the next reply is not recorded)
 *   arranged   agreed (an appointment is arranged)
 *   completed  status completed
 *   closed     status closed ONLY (previously "closed" also included completed)
 *   finished   completed + closed  (the OLD meaning of "closed"; use for backward compatibility)
 *   dated      open records that have a follow-up date
 *   due        dated AND the follow-up date is today or earlier (`today` = YYYY-MM-DD, Georgia; defaults to the server's Georgia date)
 * Any other value is refused with 400 `invalid_filter` (never "everything"). Definition: src/shared/inquiry-filters.ts.
 */
export const INQUIRY_FILTER_IDS = [
  "all",
  "new",
  "open",
  "follow-up",
  "arranged",
  "completed",
  "closed",
  "finished",
  "dated",
  "due",
] as const;
export type InquiryFilterId = (typeof INQUIRY_FILTER_IDS)[number];

/** PUT /api/owner/settings body. Unknown keys are refused. */
export const settingsUpdateSchema = z
  .object({
    retentionMode: z.enum(["days", "indefinite"]),
    retentionDays: z.number().int().min(RETENTION_DAYS_MIN).max(RETENTION_DAYS_MAX).optional(),
  })
  .strict();
