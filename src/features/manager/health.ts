/**
 * System health + retention settings: types, demo (fictional) data and the plain-language wording.
 * Shapes follow GET /api/owner/health and GET/PUT /api/owner/settings (owner-only, no-store).
 */
export type RetentionMode = "days" | "indefinite";
export interface RetentionSettings {
  mode: RetentionMode;
  days: number;
  /** "env" = set by the website's setup (the owner has not changed it); "owner" = chosen in the app. */
  source: "env" | "owner";
}
export const MIN_RETENTION_DAYS = 30;
export const MAX_RETENTION_DAYS = 3650;
export const DEFAULT_RETENTION: RetentionSettings = { mode: "days", days: 365, source: "env" };

export interface HealthReport {
  ok: boolean;
  checks: {
    database: boolean | "ok" | "error";
    schema: { version: number; required: number; ok: boolean };
    turnstileSecret: "configured" | "missing";
    turnstileVerify: "not-tested" | "last-ok" | "last-failed";
    submissionsEnabled: boolean;
    pushConfigured: { vapidPublic: boolean; vapidPrivate: boolean; subject: boolean };
    authMode: string;
    retention: { mode: RetentionMode; days: number; source?: "env" | "owner" } | string;
  };
  notes: string[];
}

/** Fictional report for the demonstration (nothing is checked). */
export const DEMO_HEALTH: HealthReport = {
  ok: true,
  checks: {
    database: true,
    schema: { version: 8, required: 8, ok: true },
    turnstileSecret: "configured",
    turnstileVerify: "not-tested",
    submissionsEnabled: false,
    pushConfigured: { vapidPublic: true, vapidPrivate: true, subject: true },
    authMode: "demo",
    retention: { mode: "days", days: 365, source: "env" },
  },
  notes: ["Demonstration only: these are sample values, nothing was checked."],
};

export type Tone = "good" | "warn" | "bad" | "info";
export interface HealthRow {
  id: string;
  label: string;
  value: string;
  tone: Tone;
  help: string;
}

/** Plain wording for each check. "Set" is never presented as proof that a secret is valid. */
export function healthRows(h: HealthReport): HealthRow[] {
  const c = h.checks;
  const db = c.database === true || c.database === "ok";
  const push = c.pushConfigured;
  const pushAll = push.vapidPublic && push.vapidPrivate && push.subject;
  const pushNone = !push.vapidPublic && !push.vapidPrivate && !push.subject;
  const rows: HealthRow[] = [
    {
      id: "database",
      label: "Inquiry storage",
      value: db ? "Reachable" : "Not reachable",
      tone: db ? "good" : "bad",
      help: db
        ? "The system could read the inquiry database just now."
        : "Customer requests may not be saved. Contact your website helper.",
    },
    {
      id: "schema",
      label: "Database version",
      value: c.schema.ok
        ? `Up to date (v${c.schema.version})`
        : `Out of date (v${c.schema.version}, needs v${c.schema.required})`,
      tone: c.schema.ok ? "good" : "bad",
      help: c.schema.ok
        ? "The stored data matches what this app expects."
        : "Online requests are paused until the database is updated. Contact your website helper.",
    },
    {
      id: "turnstile-secret",
      label: "Spam protection key",
      value: c.turnstileSecret === "configured" ? "Set" : "Missing",
      tone: c.turnstileSecret === "configured" ? "info" : "bad",
      help:
        c.turnstileSecret === "configured"
          ? "A key is present. Present does not mean valid: the next line shows whether a real visitor check has worked."
          : "Without it, online requests cannot be accepted.",
    },
    {
      id: "turnstile-verify",
      label: "Last spam check",
      value:
        c.turnstileVerify === "last-ok"
          ? "Worked"
          : c.turnstileVerify === "last-failed"
            ? "Failed"
            : "Not tested yet",
      tone:
        c.turnstileVerify === "last-ok"
          ? "good"
          : c.turnstileVerify === "last-failed"
            ? "bad"
            : "info",
      help:
        c.turnstileVerify === "last-ok"
          ? "The most recent visitor check was accepted."
          : c.turnstileVerify === "last-failed"
            ? "The most recent visitor check failed. A wrong key is one possible cause."
            : "No visitor has been checked since the system last started. Send a test request to find out.",
    },
    {
      id: "submissions",
      label: "Online requests",
      value: c.submissionsEnabled ? "Open" : "Closed",
      tone: c.submissionsEnabled ? "good" : "warn",
      help: c.submissionsEnabled
        ? "Quote and partnership forms are accepting requests."
        : "Forms tell visitors to call or text instead. Opening them needs the owner's written go-ahead.",
    },
    {
      id: "push",
      label: "Phone notifications",
      value: pushAll ? "Set up" : pushNone ? "Not set up" : "Partly set up",
      tone: pushAll ? "info" : "warn",
      help: pushAll
        ? "All notification settings are present. Turn notifications on under Notifications to confirm it works on this phone."
        : "Some notification settings are missing, so phones may not be notified.",
    },
    {
      id: "auth",
      label: "Sign-in",
      value: c.authMode,
      tone: "info",
      help: "How the Business Manager checks who you are.",
    },
  ];
  const r = c.retention;
  const kept =
    typeof r === "string" ? r : r.mode === "indefinite" ? "Kept indefinitely" : `${r.days} days`;
  rows.push({
    id: "retention",
    label: "Record keeping",
    value: kept,
    tone: "info",
    help: "How long finished inquiries are kept. Change it under Data retention.",
  });
  return rows;
}
