/**
 * The owner's pre-launch intake page at /bob-intake, and the private review page at /intake-review.
 * STAGING ONLY.
 *
 * /bob-intake exists only when both secrets are set (INTAKE_TOKEN_HASH = SHA-256 hex of the link token,
 * INTAKE_EXPIRES = YYYY-MM-DD); otherwise 404. It is the one staging route reachable without a sign-in, so it
 * carries its own checks: a 256-bit token from the URL fragment sent in the Authorization header (never a
 * path or query, never logged), same-origin writes, fixed content types, size limits and a rate limit.
 *
 * /intake-review is reached only through the staging owner session (see staging-entry.ts). Every change is
 * kept in intake_history; nothing here is ever published automatically.
 */
import { z } from "zod";
import servicesRaw from "../../src/content/services.json";
import extrasRaw from "../../src/content/extras.json";
import { EXAMPLE_INCLUSIONS } from "../../src/content/example-inclusions";
import { PHOTO_TOKEN_RE, stripJpegMetadata } from "../../src/shared/photo";
import { diffIntake } from "../../scripts/lib/intake-diff.mjs";
import { fail, HttpError, json, readJson } from "./http";
import { INTAKE_QUESTIONS, SERVICE_ROUNDS } from "./intake-items";
import { INTAKE_HTML, INTAKE_SCRIPT, REVIEW_HTML, REVIEW_SCRIPT } from "./intake-page";
import { allowSubmission, RATE_RETRY_AFTER_SEC } from "./ratelimit";
import { schemaStatus } from "./schema";
import type { Env } from "./types";

export const INTAKE_MAX_PHOTOS = 40;
/** Removed photos are kept for the owner, so the table itself is capped too. */
export const INTAKE_MAX_PHOTO_ROWS = 200;
/** Largest stored photo. Base64 of this stays under D1's 2 MB row limit. */
export const INTAKE_MAX_PHOTO_BYTES = 1_400_000;
export const INTAKE_MAX_SAVE_BYTES = 64 * 1024;
export const INTAKE_MAX_FIELDS = 800;
/** Requests per 10 minutes from one address. 40 photos plus autosaves fit comfortably. */
export const INTAKE_MAX_REQUESTS = 300;
export const INTAKE_MAX_BAD_TOKENS = 20;

export const isIntakePath = (p: string) => p === "/bob-intake" || p.startsWith("/bob-intake/");
export const isReviewPath = (p: string) =>
  p === "/intake-review" || p.startsWith("/intake-review/");

const SIZES = [
  { id: "car", label: "Car" },
  { id: "suv", label: "SUV" },
  { id: "truck", label: "Truck" },
  { id: "large-suv", label: "Large SUV / 3-row" },
] as const;

/** The current website values (offered as suggestions) and the questions. Sent only to a holder of the link. */
export function intakeSeed() {
  const services = servicesRaw.services.filter((s) => s.visible);
  const roundOf = (id: string) => SERVICE_ROUNDS[id] ?? 1;
  const questions = [
    ...INTAKE_QUESTIONS.slice(0, 3),
    ...services.map((s) => ({
      id: `time-${s.id}`,
      round: roundOf(s.id),
      text: `How long does ${s.name} take?`,
    })),
    ...INTAKE_QUESTIONS.slice(3),
  ];
  const priced = services.map((s) => {
    const prices = s.prices as unknown as Record<string, { amount?: string } | string>;
    const same = typeof prices["samePrice"] === "string" ? prices["samePrice"] : "";
    const own: string[] = s.inclusions;
    return {
      id: s.id,
      name: s.name,
      round: roundOf(s.id),
      prices: Object.fromEntries(
        SIZES.map((size) => {
          const p = prices[size.id];
          return [size.id, (typeof p === "object" && p.amount) || same];
        }),
      ) as Record<string, string>,
      // What the website already says is pre-ticked; example and general items wait for his tick.
      current: own,
      options: [
        ...new Set([...own, ...(EXAMPLE_INCLUSIONS[s.id] ?? []), ...servicesRaw.capabilities]),
      ],
    };
  });
  const extras = extrasRaw.extras
    .filter((e) => e.active)
    .map((e) => ({
      id: e.id,
      name: e.name,
      round: roundOf(e.id),
      prices: e.vehicleAmounts as Record<string, string>,
    }));
  const round = Math.max(1, ...[...questions, ...priced, ...extras].map((x) => x.round));
  return { sizes: SIZES, services: priced, extras, questions, round };
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** The label and the value before he touched it, or null for a field that does not exist. */
export function describeField(field: string, seed = intakeSeed()) {
  const [kind, ...rest] = field.split(":");
  const id = rest.join(":");
  if (kind === "price") {
    const [item, size] = id.split(".");
    const s = [...seed.services, ...seed.extras].find((x) => x.id === item);
    const z2 = seed.sizes.find((x) => x.id === size);
    return s && z2 ? { label: `${s.name}, ${z2.label} price`, base: s.prices[z2.id] ?? "" } : null;
  }
  if (kind === "include") {
    const s = seed.services.find((x) => x.id === rest[0]);
    const name = rest.slice(1).join(":");
    if (!s || !name || name.length > 200) return null;
    return { label: `${s.name} includes: ${name}`, base: s.current.includes(name) ? "yes" : "" };
  }
  if (kind === "q") {
    const q = seed.questions.find((x) => x.id === id);
    return q ? { label: q.text, base: "" } : null;
  }
  if (kind === "caption" && new RegExp(`^${UUID}$`).test(id))
    return { label: `Caption for photo ${id.slice(0, 8)}`, base: "" };
  if (field === "check:google") return { label: "Added me to his Google profile", base: "" };
  if (field === "link:review") return { label: "His Google review link", base: "" };
  if (field === "check:prices") return { label: "He checked the prices", base: "" };
  if (field === "check:permission") return { label: "Permission to use the photos", base: "" };
  return null;
}

const saveSchema = z
  .object({ changes: z.record(z.string().max(300), z.string().max(2000)), done: z.boolean() })
  .strict();
const reviewedSchema = z.object({ seq: z.number().int().min(0) }).strict();

const PHOTO_PATH = new RegExp(`^/(?:bob-intake|intake-review)/photos/(${UUID})$`);

const HEADERS: Record<string, string> = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex, nofollow",
};
const no = (status: number, code: string, message: string, extra: Record<string, string> = {}) =>
  fail(status, code, message, { ...HEADERS, ...extra });
const notFound = () => no(404, "not_found", "Not found.");
const ok = (body: Record<string, unknown>, status = 200) =>
  json({ ok: true, ...body }, status, HEADERS);
const throttled = () =>
  no(429, "rate_limited", "Too many tries. Wait a few minutes.", {
    "retry-after": String(RATE_RETRY_AFTER_SEC),
  });
const notReady = () => no(503, "temporarily_unavailable", "Not ready yet. Try again later.");

async function sha256Hex(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(d, (x) => x.toString(16).padStart(2, "0")).join("");
}

function sameText(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i % b.length);
  return diff === 0;
}

/** End of the expiry day (UTC) in unix seconds; NaN when unset or malformed, which disables the page. */
const expiry = (d: string | undefined) =>
  d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.parse(`${d}T23:59:59Z`) / 1000 : NaN;

async function readPhoto(req: Request): Promise<Uint8Array> {
  if (req.headers.get("content-type") !== "image/jpeg")
    throw new HttpError(415, "bad_type", "Expected a JPEG photo.");
  const tooBig = () => new HttpError(413, "too_large", "That photo is too large.");
  if (Number(req.headers.get("content-length") ?? "0") > INTAKE_MAX_PHOTO_BYTES) throw tooBig();
  const reader = req.body?.getReader();
  if (!reader) throw new HttpError(400, "empty", "Empty request.");
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > INTAKE_MAX_PHOTO_BYTES) {
      await reader.cancel();
      throw tooBig();
    }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return all;
}

function base64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

function page(template: string, script: string): Response {
  const nonce = base64(crypto.getRandomValues(new Uint8Array(18)));
  const html = template.replaceAll("__NONCE__", nonce).replace("__SCRIPT__", () => script);
  return new Response(html, {
    headers: {
      ...HEADERS,
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src data: blob:; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'`,
    },
  });
}

async function photoBytes(env: Env, id: string): Promise<Response> {
  const row = await env.DB.prepare("SELECT data FROM intake_photos WHERE id = ?")
    .bind(id)
    .first<{ data: string }>();
  if (!row) return notFound();
  return new Response(
    Uint8Array.from(atob(row.data), (c) => c.charCodeAt(0)),
    { headers: { ...HEADERS, "content-type": "image/jpeg" } },
  );
}

async function stateNumber(env: Env, key: string): Promise<number> {
  const r = await env.DB.prepare("SELECT value FROM intake_state WHERE key = ?")
    .bind(key)
    .first<{ value: number }>();
  return r?.value ?? 0;
}

const setState = (env: Env, key: string, value: number) =>
  env.DB.prepare(
    "INSERT INTO intake_state (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
  ).bind(key, value);

async function save(req: Request, env: Env, nowSec: number): Promise<Response> {
  const body = saveSchema.safeParse(await readJson(req, INTAKE_MAX_SAVE_BYTES));
  const bad = () => no(400, "invalid_input", "That could not be saved.");
  if (!body.success) return bad();
  const seed = intakeSeed();
  const changes = Object.entries(body.data.changes).map(([field, value]) => ({
    field,
    value,
    info: describeField(field, seed),
  }));
  if (changes.some((c) => !c.info)) return bad();
  const have = await env.DB.prepare("SELECT COUNT(*) AS n FROM intake_fields").first<{
    n: number;
  }>();
  if ((have?.n ?? 0) + changes.length > INTAKE_MAX_FIELDS) {
    const known = await env.DB.prepare("SELECT field FROM intake_fields").all<{ field: string }>();
    const all = new Set((known.results ?? []).map((r) => r.field));
    for (const c of changes) all.add(c.field);
    if (all.size > INTAKE_MAX_FIELDS) return no(409, "too_many", "That is too many items.");
  }
  const statements = changes.flatMap(({ field, value, info }) => {
    // History first, in the same transaction, and only when the value really differs.
    const current = "COALESCE((SELECT value FROM intake_fields WHERE field = ?), ?)";
    return [
      env.DB.prepare(
        `INSERT INTO intake_history (at, round, kind, field, old, new)
         SELECT ?, ?, 'set', ?, ${current}, ? WHERE ${current} <> ?`,
      ).bind(nowSec, seed.round, field, field, info!.base, value, field, info!.base, value),
      env.DB.prepare(
        `INSERT INTO intake_fields (field, label, value, updated_at)
         SELECT ?, ?, ?, ? WHERE ${current} <> ?
         ON CONFLICT (field) DO UPDATE SET value = excluded.value, label = excluded.label,
           updated_at = excluded.updated_at`,
      ).bind(field, info!.label, value, nowSec, field, info!.base, value),
    ];
  });
  if (body.data.done)
    statements.push(
      setState(env, "done_at", nowSec),
      setState(env, "done_round", seed.round),
      env.DB.prepare(
        "INSERT INTO intake_history (at, round, kind, field) VALUES (?, ?, 'done', 'done')",
      ).bind(nowSec, seed.round),
    );
  if (statements.length) await env.DB.batch(statements);
  return ok({});
}

async function addPhoto(req: Request, env: Env, id: string, nowSec: number): Promise<Response> {
  const clean = stripJpegMetadata(await readPhoto(req));
  if (!clean) return no(400, "invalid_input", "That photo could not be used.");
  const round = intakeSeed().round;
  // The browser names the photo, so a retried upload cannot store it twice; the limits are checked inside
  // the transaction, so parallel uploads cannot pass them.
  const room = `NOT EXISTS (SELECT 1 FROM intake_photos WHERE id = ?)
    AND (SELECT COUNT(*) FROM intake_photos WHERE removed_at IS NULL) < ?
    AND (SELECT COUNT(*) FROM intake_photos) < ?`;
  const limits = [id, INTAKE_MAX_PHOTOS, INTAKE_MAX_PHOTO_ROWS];
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO intake_history (at, round, kind, field) SELECT ?, ?, 'photo_added', ? WHERE ${room}`,
    ).bind(nowSec, round, id, ...limits),
    env.DB.prepare(
      `INSERT INTO intake_photos (id, data, round, created_at) SELECT ?, ?, ?, ? WHERE ${room}`,
    ).bind(id, base64(clean), round, nowSec, ...limits),
  ]);
  const stored = await env.DB.prepare("SELECT 1 AS x FROM intake_photos WHERE id = ?")
    .bind(id)
    .first();
  if (!stored) return no(409, "too_many", `You can add up to ${INTAKE_MAX_PHOTOS} photos.`);
  return ok({}, 201);
}

async function removePhoto(env: Env, id: string, nowSec: number): Promise<Response> {
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO intake_history (at, round, kind, field)
       SELECT ?, ?, 'photo_removed', id FROM intake_photos WHERE id = ? AND removed_at IS NULL`,
    ).bind(nowSec, intakeSeed().round, id),
    env.DB.prepare(
      "UPDATE intake_photos SET removed_at = ? WHERE id = ? AND removed_at IS NULL",
    ).bind(nowSec, id),
  ]);
  return ok({});
}

const fieldRows = async (env: Env) =>
  (
    await env.DB.prepare("SELECT field, label, value FROM intake_fields ORDER BY field").all<{
      field: string;
      label: string;
      value: string;
    }>()
  ).results ?? [];

export async function intakeFetch(
  req: Request,
  env: Env,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<Response> {
  const hash = (env.INTAKE_TOKEN_HASH ?? "").trim().toLowerCase();
  const until = expiry(env.INTAKE_EXPIRES?.trim());
  if (env.ENVIRONMENT !== "staging" || !/^[0-9a-f]{64}$/.test(hash) || Number.isNaN(until))
    return notFound();

  const path = new URL(req.url).pathname;
  const method = req.method;
  if (path === "/bob-intake")
    return method === "GET" ? page(INTAKE_HTML, INTAKE_SCRIPT) : notFound();

  const photo = path.startsWith("/bob-intake/") ? PHOTO_PATH.exec(path)?.[1] : undefined;
  const route =
    path === "/bob-intake/state" && method === "GET"
      ? "state"
      : path === "/bob-intake/answers" && method === "PUT"
        ? "save"
        : photo && (method === "GET" || method === "PUT" || method === "DELETE")
          ? "photo"
          : null;
  if (!route) return notFound();

  const origin = req.headers.get("origin");
  if ((method !== "GET" || origin !== null) && origin !== env.ALLOWED_ORIGIN)
    return no(403, "forbidden", "Request not allowed.");

  const ip = req.headers.get("cf-connecting-ip");
  const token = /^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  if (!PHOTO_TOKEN_RE.test(token) || !sameText(await sha256Hex(token), hash)) {
    const allowed = await allowSubmission(env, ip, nowSec, {
      scope: "intake-bad",
      max: INTAKE_MAX_BAD_TOKENS,
    });
    return allowed ? no(401, "bad_link", "This link is not valid.") : throttled();
  }
  if (nowSec > until) return no(410, "expired", "This link has expired. Ask for it to be renewed.");
  if (!(await allowSubmission(env, ip, nowSec, { scope: "intake", max: INTAKE_MAX_REQUESTS })))
    return throttled();
  if (!(await schemaStatus(env)).ok) return notReady();

  try {
    if (route === "state") {
      const photos = await env.DB.prepare(
        "SELECT id FROM intake_photos WHERE removed_at IS NULL ORDER BY created_at, rowid",
      ).all<{ id: string }>();
      return ok({
        seed: intakeSeed(),
        googleEmail: (env.GOOGLE_INVITE_EMAIL ?? "").trim(),
        fields: Object.fromEntries((await fieldRows(env)).map((f) => [f.field, f.value])),
        doneRound: await stateNumber(env, "done_round"),
        photos: (photos.results ?? []).map((p) => p.id),
        maxPhotos: INTAKE_MAX_PHOTOS,
      });
    }
    if (route === "save") return await save(req, env, nowSec);
    if (method === "DELETE") return await removePhoto(env, photo!, nowSec);
    if (method === "GET") return await photoBytes(env, photo!);
    return await addPhoto(req, env, photo!, nowSec);
  } catch (e) {
    if (e instanceof HttpError) return no(e.status, e.code, e.message);
    return no(500, "error", "Something went wrong. Try again.");
  }
}

/** The owner's side. The CALLER has already required a staging owner session. */
export async function reviewFetch(req: Request, env: Env): Promise<Response> {
  if (env.ENVIRONMENT !== "staging") return notFound();
  const path = new URL(req.url).pathname;
  const method = req.method;
  if (path === "/intake-review")
    return method === "GET" ? page(REVIEW_HTML, REVIEW_SCRIPT) : notFound();
  if (!(await schemaStatus(env)).ok) return notReady();
  try {
    if (path === "/intake-review/data" && method === "GET") {
      const history =
        (
          await env.DB.prepare(
            "SELECT seq, at, kind, field, old, new FROM intake_history ORDER BY seq",
          ).all<{
            seq: number;
            at: number;
            kind: string;
            field: string;
            old: string;
            new: string;
          }>()
        ).results ?? [];
      const photos =
        (
          await env.DB.prepare(
            "SELECT id, round, removed_at FROM intake_photos ORDER BY created_at, rowid",
          ).all<{ id: string; round: number; removed_at: number | null }>()
        ).results ?? [];
      const fields = await fieldRows(env);
      const reviewedSeq = await stateNumber(env, "reviewed_seq");
      return ok({
        ...diffIntake({ fields, history, photos, reviewedSeq }),
        history,
        seq: history.at(-1)?.seq ?? 0,
        doneAt: (await stateNumber(env, "done_at")) || null,
        google: {
          email: (env.GOOGLE_INVITE_EMAIL ?? "").trim(),
          done: fields.some((f) => f.field === "check:google" && f.value === "yes"),
        },
      });
    }
    if (path === "/intake-review/reviewed" && method === "POST") {
      if (req.headers.get("origin") !== env.ALLOWED_ORIGIN)
        return no(403, "forbidden", "Request not allowed.");
      const body = reviewedSchema.safeParse(await readJson(req, 100));
      if (!body.success) return no(400, "invalid_input", "Not valid.");
      // Only what the page showed: a change that arrived meanwhile stays highlighted.
      await setState(env, "reviewed_seq", body.data.seq).run();
      return ok({});
    }
    const photo = PHOTO_PATH.exec(path)?.[1];
    if (photo && method === "GET") return await photoBytes(env, photo);
    return notFound();
  } catch (e) {
    if (e instanceof HttpError) return no(e.status, e.code, e.message);
    return no(500, "error", "Something went wrong. Try again.");
  }
}
