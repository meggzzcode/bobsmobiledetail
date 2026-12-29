/** "Send a friend": codes, who referred whom, and the discount Bob applies. */
import { z } from "zod";
import {
  REFERRAL_CODE_RE,
  REFERRAL_PERCENT,
  type ReferralRewardDto,
} from "../../src/shared/referral";
import { fail, json, readJson } from "./http";
import type { Env } from "./types";

const first = (name: string) => name.trim().split(/\s+/)[0] ?? "";

/** Every record with the same phone number as `?1` (the record itself if it has none). */
const PERSON = `SELECT id FROM inquiries WHERE id = ?1
  OR (phone_norm <> '' AND phone_norm = (SELECT phone_norm FROM inquiries WHERE id = ?1))`;

export async function referralCode(env: Env, inquiryId: string): Promise<string> {
  const fresh = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(6))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  await env.DB.prepare("INSERT OR IGNORE INTO referral_codes (code, inquiry_id) VALUES (?, ?)")
    .bind(fresh, inquiryId)
    .run();
  const row = await env.DB.prepare("SELECT code FROM referral_codes WHERE inquiry_id = ?")
    .bind(inquiryId)
    .first<{ code: string }>();
  return row?.code ?? "";
}

/**
 * Notes who sent a new booking. Only for someone new: not the referrer's own phone number, not a number that
 * has had a job done, and not one already referred. Anything else is silently left alone.
 */
export async function recordReferral(env: Env, code: string, friendId: string, at: string) {
  if (!REFERRAL_CODE_RE.test(code)) return;
  const found = await env.DB.prepare(
    `SELECT r.id, r.name, r.phone_norm, f.phone_norm AS friend_phone FROM referral_codes c
     JOIN inquiries r ON r.id = c.inquiry_id JOIN inquiries f ON f.id = ?2 WHERE c.code = ?1`,
  )
    .bind(code, friendId)
    .first<{ id: string; name: string; phone_norm: string; friend_phone: string }>();
  if (!found || !found.friend_phone || found.friend_phone === found.phone_norm) return;
  const seen = await env.DB.prepare(
    `SELECT 1 AS x FROM inquiries i WHERE i.phone_norm = ?1 AND i.id <> ?2
       AND (i.status = 'completed' OR EXISTS (SELECT 1 FROM referrals r WHERE r.friend_id = i.id))`,
  )
    .bind(found.friend_phone, friendId)
    .first();
  if (seen) return;
  await env.DB.batch([
    env.DB.prepare(
      "INSERT OR IGNORE INTO referrals (friend_id, referrer_id, created_at) VALUES (?, ?, ?)",
    ).bind(friendId, found.id, at),
    env.DB.prepare(
      "UPDATE inquiries SET lead_source = 'referral', lead_source_note = ? WHERE id = ? AND COALESCE(lead_source, '') IN ('', 'website')",
    ).bind(first(found.name).slice(0, 80), friendId),
  ]);
}

/**
 * The one discount this customer can have on a job (they never stack). Their own first-detail discount comes
 * first and lapses once they have had another job done; then the oldest one earned by sending a friend.
 * `job` is the job being priced, so that it does not count as an earlier one.
 */
export async function pendingReward(
  env: Env,
  inquiryId: string,
  job = inquiryId,
): Promise<ReferralRewardDto | null> {
  const own = await env.DB.prepare(
    `SELECT r.friend_id, i.name FROM referrals r JOIN inquiries i ON i.id = r.referrer_id
     WHERE r.friend_used_on IS NULL AND r.friend_id IN (${PERSON})
       AND NOT EXISTS (SELECT 1 FROM inquiries d WHERE d.status = 'completed' AND d.id <> ?2 AND d.id IN (${PERSON}))
     LIMIT 1`,
  )
    .bind(inquiryId, job)
    .first<{ friend_id: string; name: string }>();
  if (own) return { kind: "friend", friendId: own.friend_id, otherFirstName: first(own.name) };
  const row = await env.DB.prepare(
    `SELECT r.friend_id, f.name FROM referrals r JOIN inquiries f ON f.id = r.friend_id
     WHERE r.used_on IS NULL AND r.referrer_id IN (${PERSON})
       AND EXISTS (SELECT 1 FROM inquiries d WHERE d.status = 'completed' AND d.completed_amount_cents IS NOT NULL
         AND (d.id = f.id OR (f.phone_norm <> '' AND d.phone_norm = f.phone_norm)))
     ORDER BY r.created_at LIMIT 1`,
  )
    .bind(inquiryId)
    .first<{ friend_id: string; name: string }>();
  return row
    ? { kind: "referrer", friendId: row.friend_id, otherFirstName: first(row.name) }
    : null;
}

/** The percentage taken off this job, or null. */
export async function discountOn(env: Env, jobId: string): Promise<number | null> {
  const row = await env.DB.prepare(
    "SELECT 1 AS x FROM referrals WHERE used_on = ?1 OR friend_used_on = ?1 LIMIT 1",
  )
    .bind(jobId)
    .first();
  return row ? REFERRAL_PERCENT : null;
}

/**
 * /api/owner/referrals/:ref (owner authentication and request checks already passed). GET: the discount
 * waiting for this customer. PUT {friendId}: Bob applied it to this completed job.
 */
export async function ownerReferrals(
  req: Request,
  env: Env,
  path: string,
): Promise<Response | null> {
  const hit = /^\/api\/owner\/referrals\/(A-[0-9A-Z]{8}|(?:Q|QM)-[0-9A-Z]{8})$/.exec(path);
  if (!hit) return null;
  const ref = hit[1]!;
  let id = ref;
  let job = ref;
  if (ref.startsWith("A-")) {
    const row = await env.DB.prepare(
      `SELECT a.inquiry_id, i.id AS job FROM appointments a
       LEFT JOIN inquiries i ON i.completion_appointment_id = a.id WHERE a.id = ?`,
    )
      .bind(ref)
      .first<{ inquiry_id: string | null; job: string | null }>();
    id = row?.inquiry_id ?? row?.job ?? "";
    job = row?.job ?? "";
  }
  if (req.method === "GET")
    return json({ ok: true, reward: await pendingReward(env, id, job || id) });
  if (req.method !== "PUT") return null;
  const p = z
    .object({ friendId: z.string().max(20) })
    .strict()
    .safeParse(await readJson(req, 1024));
  if (!p.success || !job) return fail(400, "invalid", "The update was not valid.");
  const reward = await pendingReward(env, id, job);
  if (reward?.friendId !== p.data.friendId || (await discountOn(env, job)) !== null)
    return fail(409, "bad_state", "That discount is not available.");
  const column = reward.kind === "friend" ? "friend_used_on" : "used_on";
  await env.DB.prepare(
    `UPDATE referrals SET ${column} = ? WHERE friend_id = ? AND ${column} IS NULL`,
  )
    .bind(job, p.data.friendId)
    .run();
  return json({ ok: true, reward: null });
}
