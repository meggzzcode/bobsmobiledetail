/** Visit receipts: Bob's controls for a completed job's private links, and the page a customer opens. */
import { z } from "zod";
import { todayInGeorgia } from "../../src/shared/inquiry";
import type { ReceiptStatusDto, VisitReceiptDto } from "../../src/shared/receipt";
import { fail, json, readJson } from "./http";
import { addOns, memberRow, planStatus } from "./members";
import { reviewUrl } from "./opportunities";
import reviews from "../../src/content/reviews.json";
import { discountOn, referralCode } from "./referrals";
import { hashToken } from "./photos";
import type { Env } from "./types";

export const LINK_KEY_RE = /^[A-Za-z0-9_-]{24}$/;

interface JobRow {
  id: string;
  name: string;
  details: string;
  completed_service: string | null;
  completed_amount_cents: number | null;
  completed_on: string | null;
  updated_at: string;
  vehicle: string | null;
}

/** Bob's review link if set, else the "View on Google" listing the public site already links to. */
function receiptReviewUrl(env: Env): string {
  const set = (env.GOOGLE_REVIEW_URL ?? "").trim();
  return /^https:\/\//i.test(set) ? set : reviewUrl() || reviews.sourceUrl;
}

/** The job behind a record: only while it is completed. */
function job(env: Env, inquiryId: string): Promise<JobRow | null> {
  return env.DB.prepare(
    `SELECT i.id, i.name, i.details, i.completed_service, i.completed_amount_cents, i.completed_on, i.updated_at,
       (SELECT vehicle FROM appointments WHERE id = i.completion_appointment_id) AS vehicle
     FROM inquiries i WHERE i.id = ? AND i.kind = 'quote' AND i.status = 'completed'`,
  )
    .bind(inquiryId)
    .first<JobRow>();
}

/**
 * /api/owner/receipts/:ref (owner authentication and request checks already passed). `ref` is a record id, or
 * the appointment that was just completed. Bob's browser makes the link's key, so his texting app can open in
 * the same tap; only its hash is kept here.
 */
export async function ownerReceipts(
  req: Request,
  env: Env,
  path: string,
  now: Date,
): Promise<Response | null> {
  const hit = /^\/api\/owner\/receipts\/(A-[0-9A-Z]{8}|(?:Q|QM)-[0-9A-Z]{8})$/.exec(path);
  if (!hit) return null;
  const ref = hit[1]!;
  let id = ref;
  if (ref.startsWith("A-")) {
    const row = await env.DB.prepare("SELECT id FROM inquiries WHERE completion_appointment_id = ?")
      .bind(ref)
      .first<{ id: string }>();
    if (!row) return fail(404, "not_found", "Not found.");
    id = row.id;
  } else if (
    !(await env.DB.prepare("SELECT 1 AS x FROM inquiries WHERE id = ?").bind(id).first())
  ) {
    return fail(404, "not_found", "Not found.");
  }

  const reply = async () => {
    const found = await job(env, id);
    const count = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM receipt_links WHERE inquiry_id = ?",
    )
      .bind(id)
      .first<{ n: number }>();
    const receipt: ReceiptStatusDto = {
      ready: found?.completed_amount_cents != null,
      links: Number(count?.n ?? 0),
    };
    return json({ ok: true, receipt });
  };
  const off = () => env.DB.prepare("DELETE FROM receipt_links WHERE inquiry_id = ?").bind(id);

  if (req.method === "GET") return reply();
  if (req.method === "DELETE") {
    await off().run();
    return reply();
  }
  if (req.method !== "PUT") return null;
  const p = z
    .object({ token: z.string().regex(LINK_KEY_RE), replace: z.boolean().optional() })
    .strict()
    .safeParse(await readJson(req, 1024));
  if (!p.success) return fail(400, "invalid", "The update was not valid.");
  if ((await job(env, id))?.completed_amount_cents == null)
    return fail(409, "needs_price", "Add the price to this job first.");
  const add = env.DB.prepare(
    "INSERT OR IGNORE INTO receipt_links (token_hash, inquiry_id, created_at) VALUES (?, ?, ?)",
  ).bind(await hashToken(p.data.token), id, now.toISOString());
  await env.DB.batch(p.data.replace ? [off(), add] : [add]);
  return reply();
}

const parse = (text: string): { makeModel?: string } => {
  try {
    return JSON.parse(text) as { makeModel?: string };
  } catch {
    return {};
  }
};

const VEHICLE_WORDS: Record<string, string> = {
  car: "Car",
  suv: "SUV",
  truck: "Truck",
  "large-suv": "Large SUV",
};

/** GET /api/public/visit with the link's key in `x-visit-key`. The answer holds no contact details or address. */
export async function publicVisitReceipt(env: Env, token: string, now: Date): Promise<Response> {
  const none = () => fail(404, "not_found", "This link is not active.");
  if (!LINK_KEY_RE.test(token)) return none();
  const link = await env.DB.prepare("SELECT inquiry_id FROM receipt_links WHERE token_hash = ?")
    .bind(await hashToken(token))
    .first<{ inquiry_id: string }>();
  const found = link ? await job(env, link.inquiry_id) : null;
  // No price, no receipt.
  if (!found || found.completed_amount_cents == null) return none();
  const added = await addOns(env, found.id);
  const member = await memberRow(env, found.id);
  const visit: VisitReceiptDto = {
    firstName: found.name.trim().split(/\s+/)[0] ?? "",
    date: found.completed_on || todayInGeorgia(new Date(found.updated_at)),
    service: found.completed_service || "Mobile detail",
    vehicle: found.vehicle || parse(found.details).makeModel || VEHICLE_WORDS[added.vehicle] || "",
    priceCents: found.completed_amount_cents,
    reviewUrl: receiptReviewUrl(env),
    friendCode: await referralCode(env, found.id),
    discountPercent: await discountOn(env, found.id),
    plan: member ? await planStatus(env, member, now) : null,
    again: {
      vehicle: VEHICLE_WORDS[added.vehicle] ? added.vehicle : "",
      extraIds: added.extraIds,
      also: added.also,
    },
  };
  return json({ ok: true, visit });
}
