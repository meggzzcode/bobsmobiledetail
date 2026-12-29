/**
 * Schema-version guard. The database carries its version in `schema_meta` (migration 0005 onwards);
 * this Worker is built for REQUIRED_SCHEMA. If the database is older, database-backed routes answer
 * 503 (temporarily_unavailable / schema_outdated) BEFORE touching any table the Worker expects, so a
 * Worker deployed ahead of its migration never fails half-way through a write.
 *
 * Process rule (docs/MIGRATION-HANDOFF.md): migration first, Worker second. Every new migration bumps
 * `schema_meta.version` and this constant in the same release.
 */
import type { Env } from "./types";

export const REQUIRED_SCHEMA = 11;

export interface SchemaStatus {
  version: number;
  required: number;
  ok: boolean;
  /** False when the database could not be read at all (distinct from "read, but old"). */
  readable: boolean;
}

/** Databases already proven current. A schema version never goes down, so "ok" can be remembered. */
const proven = new WeakSet<object>();

export async function schemaStatus(env: Env, fresh = false): Promise<SchemaStatus> {
  if (!fresh && proven.has(env.DB))
    return { version: REQUIRED_SCHEMA, required: REQUIRED_SCHEMA, ok: true, readable: true };
  let version = 0;
  try {
    const row = await env.DB.prepare("SELECT version FROM schema_meta WHERE id = 1").first<{
      version: number;
    }>();
    version = Number(row?.version ?? 0) || 0;
  } catch (e) {
    // A missing table means "older than 0005". Anything else (D1 down, binding missing) is unreadable.
    if (!/no such table/i.test(String((e as Error)?.message ?? e)))
      return { version: 0, required: REQUIRED_SCHEMA, ok: false, readable: false };
  }
  const ok = version >= REQUIRED_SCHEMA;
  if (ok) proven.add(env.DB);
  return { version, required: REQUIRED_SCHEMA, ok, readable: true };
}
