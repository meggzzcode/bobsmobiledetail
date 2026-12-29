/**
 * Booking photos. A customer (or their phone, through the QR link) uploads into a short-lived session
 * named by an unguessable token; storing the request attaches them. Only the owner can read them later.
 */
import { z } from "zod";
import {
  MAX_PHOTOS,
  MAX_PHOTO_BYTES,
  PHOTO_SESSION_SECONDS,
  PHOTO_TOKEN_RE,
  stripJpegMetadata,
} from "../../src/shared/photo";
import { fail, json, readJson } from "./http";
import type { Env } from "./types";

/** Ceiling on photos waiting for a request, so abandoned uploads cannot fill the database. */
export const MAX_PENDING_PHOTOS = 200;
const MAX_BASE64 = Math.ceil(MAX_PHOTO_BYTES / 3) * 4;
export const MAX_PHOTO_BODY = MAX_BASE64 + 512;

const token = z.string().regex(PHOTO_TOKEN_RE);
const uploadSchema = z.object({ token, data: z.string().min(8).max(MAX_BASE64) }).strict();
const listSchema = z
  .object({ token, have: z.array(z.string().max(64)).max(MAX_PHOTOS).default([]) })
  .strict();
const removeSchema = z.object({ token, id: z.string().max(64) }).strict();

const b64url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

export async function hashToken(t: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
  return Array.from(d, (x) => x.toString(16).padStart(2, "0")).join("");
}

/** Base64 JPEG in, the same photo without metadata out; null when it is not an acceptable photo. */
export function cleanPhoto(data: string): string | null {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return null;
  let raw: string;
  try {
    raw = atob(data);
  } catch {
    return null;
  }
  if (raw.length > MAX_PHOTO_BYTES) return null;
  const clean = stripJpegMetadata(Uint8Array.from(raw, (c) => c.charCodeAt(0)));
  if (!clean) return null;
  let s = "";
  for (let i = 0; i < clean.length; i += 0x8000)
    s += String.fromCharCode(...clean.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Removes expired sessions and the photos that never reached a request. */
export async function purgePhotos(env: Env, nowSec: number): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM inquiry_photos WHERE inquiry_id IS NULL AND created_at < ?").bind(
      nowSec - PHOTO_SESSION_SECONDS,
    ),
    env.DB.prepare("DELETE FROM photo_sessions WHERE expires_at <= ?").bind(nowSec),
  ]);
}

export async function createPhotoSession(env: Env, nowSec: number): Promise<string> {
  await purgePhotos(env, nowSec);
  const t = b64url(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare("INSERT INTO photo_sessions (token_hash, expires_at) VALUES (?, ?)")
    .bind(await hashToken(t), nowSec + PHOTO_SESSION_SECONDS)
    .run();
  return t;
}

async function liveSession(env: Env, t: string, nowSec: number): Promise<string | null> {
  const h = await hashToken(t);
  const row = await env.DB.prepare(
    "SELECT 1 AS x FROM photo_sessions WHERE token_hash = ? AND expires_at > ?",
  )
    .bind(h, nowSec)
    .first();
  return row ? h : null;
}

const expired = () =>
  fail(404, "session_expired", "This photo link has expired. Start again from the booking form.");

export type PhotoAction = "upload" | "list" | "remove";

/** The token travels in the request body only, never in an address that could be logged. */
export async function photoRequest(
  req: Request,
  env: Env,
  action: PhotoAction,
  nowSec: number,
): Promise<Response> {
  const body = await readJson(req, action === "upload" ? MAX_PHOTO_BODY : 1024);
  const bad = () => fail(400, "invalid_input", "That photo could not be used.");
  if (action === "upload") {
    const p = uploadSchema.safeParse(body);
    if (!p.success) return bad();
    const h = await liveSession(env, p.data.token, nowSec);
    if (!h) return expired();
    const data = cleanPhoto(p.data.data);
    if (!data) return bad();
    const id = crypto.randomUUID();
    // One statement, so concurrent uploads cannot pass the count limits.
    const r = await env.DB.prepare(
      `INSERT INTO inquiry_photos (id, session_hash, data, created_at)
       SELECT ?, ?, ?, ?
       WHERE (SELECT COUNT(*) FROM inquiry_photos WHERE session_hash = ?) < ?
         AND (SELECT COUNT(*) FROM inquiry_photos WHERE inquiry_id IS NULL) < ?`,
    )
      .bind(id, h, data, nowSec, h, MAX_PHOTOS, MAX_PENDING_PHOTOS)
      .run();
    if (!r.meta?.changes) return fail(409, "too_many", `You can add up to ${MAX_PHOTOS} photos.`);
    return json({ ok: true, id }, 201);
  }
  if (action === "list") {
    const p = listSchema.safeParse(body);
    if (!p.success) return bad();
    const h = await liveSession(env, p.data.token, nowSec);
    if (!h) return expired();
    const rows = await env.DB.prepare(
      "SELECT id, data FROM inquiry_photos WHERE session_hash = ? ORDER BY created_at, id",
    )
      .bind(h)
      .all<{ id: string; data: string }>();
    // A photo the browser already holds is named but not sent again.
    const have = new Set(p.data.have);
    return json({
      ok: true,
      photos: (rows.results ?? []).map((x) =>
        have.has(x.id) ? { id: x.id } : { id: x.id, data: x.data },
      ),
    });
  }
  const p = removeSchema.safeParse(body);
  if (!p.success) return bad();
  const h = await liveSession(env, p.data.token, nowSec);
  if (!h) return expired();
  await env.DB.prepare("DELETE FROM inquiry_photos WHERE id = ? AND session_hash = ?")
    .bind(p.data.id, h)
    .run();
  return json({ ok: true });
}

/** Called once the request is stored: its photos now belong to it and the link stops working. */
export async function attachPhotos(
  env: Env,
  t: string,
  inquiryId: string,
  nowSec: number,
): Promise<void> {
  const h = await liveSession(env, t, nowSec);
  if (!h) return;
  await env.DB.batch([
    env.DB.prepare(
      "UPDATE inquiry_photos SET inquiry_id = ?, session_hash = NULL WHERE session_hash = ?",
    ).bind(inquiryId, h),
    env.DB.prepare("DELETE FROM photo_sessions WHERE token_hash = ?").bind(h),
  ]);
}

export async function ownerPhotos(env: Env, inquiryId: string): Promise<Response> {
  const rows = await env.DB.prepare(
    "SELECT id, data FROM inquiry_photos WHERE inquiry_id = ? ORDER BY created_at, id",
  )
    .bind(inquiryId)
    .all<{ id: string; data: string }>();
  return json({ ok: true, photos: rows.results ?? [] });
}
