/** Minimal Cloudflare binding types (kept local so the Worker needs no extra type packages). */
export interface D1Result<T = unknown> {
  results?: T[];
  success: boolean;
  meta?: { changes?: number };
}
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch<T = unknown>(stmts: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

export interface Env {
  DB: D1Database;
  /** "true" enables public collection. Anything else => endpoint answers 503. Default OFF. */
  SUBMISSIONS_ENABLED?: string;
  /** "local" allows the dev-only owner bypass. Never set in production. */
  ENVIRONMENT?: string;
  /** "session" = staging sign-in (reviewer/owner keys). Unset/"access" = Cloudflare Access (production). */
  AUTH_MODE?: string;
  SESSION_SECRET?: string;
  OWNER_KEY_HASH?: string;
  REVIEWER_KEY_HASH?: string;
  /** Staging intake page: SHA-256 hex of the link token, and its last valid day (YYYY-MM-DD). */
  INTAKE_TOKEN_HASH?: string;
  INTAKE_EXPIRES?: string;
  /** The address Bob invites to his Google profile (a Worker setting, never in the repo). */
  GOOGLE_INVITE_EMAIL?: string;
  /** Bob's "Ask for reviews" link for the receipt page. Unset: the toolkit link, else the public Google listing. */
  GOOGLE_REVIEW_URL?: string;
  /** Mirror of VITE_STAGING_SHOW_PRICES for the staging Worker ("false" hides prices). Ignored in production. */
  STAGING_SHOW_PRICES?: string;
  /** Workers Static Assets binding (staging). */
  ASSETS?: { fetch(request: Request): Promise<Response> };
  /**
   * "true" (staging): the public submission endpoint ALSO requires a valid Access identity that is on
   * the OWNER_EMAILS tester allowlist, so reaching the API through any unprotected alias is useless.
   */
  REQUIRE_ACCESS_FOR_PUBLIC?: string;
  /** Exact site origin, e.g. https://www.example.com — used for Origin checks. */
  ALLOWED_ORIGIN: string;
  /** Turnstile secret (Worker secret). */
  TURNSTILE_SECRET?: string;
  /** Cloudflare Access: team domain (e.g. acme.cloudflareaccess.com) and application AUD tag. */
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  /** Comma-separated owner emails allowed through (defence in depth on top of the Access policy). */
  OWNER_EMAILS?: string;
  /** Dev only (ENVIRONMENT=local): pretend this owner is signed in. */
  DEV_OWNER_EMAIL?: string;
  /** Web Push (VAPID). Private key is a JWK JSON string stored as a Worker secret. */
  PUSH_ENABLED?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_JWK?: string;
  VAPID_SUBJECT?: string;
  /** Optional backup email (Cloudflare Email Service `send_email` binding). Disabled by default. */
  EMAIL_BACKUP_ENABLED?: string;
  EMAIL_FROM?: string;
  EMAIL_TO?: string;
  EMAIL?: { send(message: Record<string, unknown>): Promise<unknown> };
  /** Optional Workers rate-limit binding. When absent, a D1 fallback throttle is used. */
  SUBMIT_LIMITER?: { limit(opts: { key: string }): Promise<{ success: boolean }> };
  /** Salt for hashing client addresses in the fallback throttle. */
  RATE_SALT?: string;
  /** Days to keep completed/closed inquiries before the scheduled purge. Default 365. */
  RETENTION_DAYS?: string;
  /**
   * "days" (default; any other value behaves the same) = delete completed/closed inquiries after RETENTION_DAYS.
   * "indefinite" = never expire inquiries automatically. Owner must approve this policy in writing.
   * Expired sessions and rate-limit rows are cleaned up in both modes.
   */
  RETENTION_MODE?: string;
}

export interface Owner {
  email: string;
}
