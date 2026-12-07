/**
 * Owner settings (D1 `settings` table) and the last-Turnstile-outcome record.
 * Rule: an ABSENT row (or a missing table, or an unreadable value) means "use the environment variable",
 * so behaviour is unchanged until the owner saves something, and staging keeps its env policy.
 */
import {
  RETENTION_DAYS_DEFAULT,
  RETENTION_DAYS_MAX,
  RETENTION_DAYS_MIN,
  type RetentionModeId,
  type RetentionSettingsDto,
} from "../../src/shared/settings";
import type { Env } from "./types";

const K_MODE = "retention_mode";
const K_DAYS = "retention_days";
const K_TURNSTILE = "turnstile_last";

export async function getSetting(env: Env, key: string): Promise<string | null> {
  try {
    const r = await env.DB.prepare("SELECT value FROM settings WHERE key = ?")
      .bind(key)
      .first<{ value: string }>();
    return r?.value ?? null;
  } catch {
    return null; // table missing (schema not applied yet) or D1 hiccup: fall back to the environment
  }
}

export async function putSetting(env: Env, key: string, value: string, at: Date = new Date()) {
  await env.DB.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  )
    .bind(key, value, at.toISOString())
    .run();
}

/** The policy implied by environment variables alone (the pre-settings behaviour; "days" is the default). */
export function envRetention(env: Env): { mode: RetentionModeId; days: number } {
  return {
    mode: env.RETENTION_MODE === "indefinite" ? "indefinite" : "days",
    days: Math.max(
      RETENTION_DAYS_MIN,
      Number(env.RETENTION_DAYS ?? "365") || RETENTION_DAYS_DEFAULT,
    ),
  };
}

const validDays = (n: number) =>
  Number.isInteger(n) && n >= RETENTION_DAYS_MIN && n <= RETENTION_DAYS_MAX;

/** Owner setting if one is saved, else the environment. */
export async function effectiveRetention(env: Env): Promise<RetentionSettingsDto> {
  const base = envRetention(env);
  const mode = await getSetting(env, K_MODE);
  if (mode !== "days" && mode !== "indefinite") return { ...base, source: "env" };
  const d = Number(await getSetting(env, K_DAYS));
  return { mode, days: validDays(d) ? d : base.days, source: "owner" };
}

/** Saves the owner's retention choice. Inputs are already validated by the route. */
export async function saveRetention(
  env: Env,
  mode: RetentionModeId,
  days: number | undefined,
  now: Date = new Date(),
): Promise<RetentionSettingsDto> {
  await putSetting(env, K_MODE, mode, now);
  if (days !== undefined) await putSetting(env, K_DAYS, String(days), now);
  return effectiveRetention(env);
}

/* ---- Turnstile verification tracking: outcome CLASS and time only, never a token or secret ---- */

export type TurnstileClass =
  | "ok"
  | "token_rejected" // normal for bots / expired or reused tokens
  | "secret_rejected" // Cloudflare says the SECRET is wrong or missing: owner must act
  | "secret_missing" // no secret in the Worker environment
  | "no_token"
  | "unreachable" // network error or non-200 from Cloudflare
  | "bad_response";

export interface TurnstileRecord {
  class: TurnstileClass;
  at: string;
}

/** Best-effort: recording must never affect a submission. */
export async function recordTurnstile(env: Env, cls: TurnstileClass, now: Date = new Date()) {
  try {
    await putSetting(env, K_TURNSTILE, JSON.stringify({ class: cls, at: now.toISOString() }), now);
  } catch {
    /* ignore */
  }
}

export async function lastTurnstile(env: Env): Promise<TurnstileRecord | null> {
  const raw = await getSetting(env, K_TURNSTILE);
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<TurnstileRecord>;
    return typeof v.class === "string" && typeof v.at === "string"
      ? { class: v.class as TurnstileClass, at: v.at }
      : null;
  } catch {
    return null;
  }
}
