/** "Due for a text": past customers with nothing booked. Bob sends every text himself. */
import { z } from "zod";
import { todayInGeorgia } from "../../src/shared/inquiry";
import { nudgeState, type NudgeDto } from "../../src/shared/followup";
import { fail, json, readJson } from "./http";
import type { Env } from "./types";

async function all<T>(env: Env, sql: string, ...args: unknown[]): Promise<T[]> {
  return (
    (
      await env.DB.prepare(sql)
        .bind(...args)
        .all<T>()
    ).results ?? []
  );
}

export async function dueForText(env: Env, now: Date): Promise<NudgeDto[]> {
  const today = todayInGeorgia(now);
  const [done, busy, texts] = await Promise.all([
    all<{ id: string; name: string; phone: string; phone_norm: string; completed_on: string }>(
      env,
      `SELECT id, name, phone, phone_norm, completed_on FROM inquiries
       WHERE kind = 'quote' AND status = 'completed' AND completed_on IS NOT NULL AND phone_norm <> ''
       ORDER BY completed_on DESC, created_at DESC LIMIT 2000`,
    ),
    // Someone to leave alone: something booked or asked for, on a plan, or marked "Don't text".
    all<{ phone_norm: string }>(
      env,
      `SELECT phone_norm FROM inquiries WHERE status IN ('new','contacted','quoted','agreed')
       UNION SELECT i.phone_norm FROM appointments a JOIN inquiries i ON i.id = a.inquiry_id
         WHERE a.status IN ('requested','confirmed') AND a.local_date >= ?1
       UNION SELECT i.phone_norm FROM memberships m JOIN inquiries i ON i.id = m.inquiry_id
       UNION SELECT i.phone_norm FROM opportunity_restriction r JOIN inquiries i ON i.id = r.inquiry_id`,
      today,
    ),
    all<{ phone_norm: string; sent_at: string }>(
      env,
      `SELECT i.phone_norm, n.sent_at FROM text_nudges n JOIN inquiries i ON i.id = n.inquiry_id`,
    ),
  ]);
  const skip = new Set(busy.map((b) => b.phone_norm));
  const sent = new Map<string, string[]>();
  for (const t of texts)
    sent.set(t.phone_norm, [
      ...(sent.get(t.phone_norm) ?? []),
      todayInGeorgia(new Date(t.sent_at)),
    ]);
  const out: NudgeDto[] = [];
  for (const r of done) {
    if (skip.has(r.phone_norm)) continue;
    skip.add(r.phone_norm); // newest job per person only
    const state = nudgeState(r.completed_on, sent.get(r.phone_norm) ?? [], today);
    if (state) out.push({ inquiryId: r.id, name: r.name, phone: r.phone, ...state });
  }
  return out.sort((a, b) => Number(b.due) - Number(a.due) || a.days - b.days);
}

/**
 * /api/owner/nudges (owner authentication and request checks already passed). POST {inquiryId}: Bob opened a
 * text, count it. DELETE /:id: he did not send it, take the latest one back.
 */
export async function ownerNudges(
  req: Request,
  env: Env,
  path: string,
  now: Date,
): Promise<Response | null> {
  const hit = /^\/api\/owner\/nudges(?:\/((?:Q|QM)-[0-9A-Z]{8}))?$/.exec(path);
  if (!hit) return null;
  const reply = async () => json({ ok: true, due: await dueForText(env, now) });
  const id = hit[1];
  if (!id && req.method === "GET") return reply();
  if (!id && req.method === "POST") {
    const p = z
      .object({ inquiryId: z.string().regex(/^(?:Q|QM)-[0-9A-Z]{8}$/) })
      .strict()
      .safeParse(await readJson(req, 1024));
    if (!p.success) return fail(400, "invalid", "The update was not valid.");
    // Only someone who is due is counted, so a double tap counts once.
    if ((await dueForText(env, now)).some((n) => n.inquiryId === p.data.inquiryId && n.due))
      await env.DB.prepare("INSERT INTO text_nudges (inquiry_id, sent_at) VALUES (?, ?)")
        .bind(p.data.inquiryId, now.toISOString())
        .run();
    return reply();
  }
  if (id && req.method === "DELETE") {
    await env.DB.prepare(
      `DELETE FROM text_nudges WHERE id = (SELECT MAX(id) FROM text_nudges WHERE inquiry_id IN (
         SELECT id FROM inquiries WHERE id = ?1
         OR (phone_norm <> '' AND phone_norm = (SELECT phone_norm FROM inquiries WHERE id = ?1))))`,
    )
      .bind(id)
      .run();
    return reply();
  }
  return null;
}
