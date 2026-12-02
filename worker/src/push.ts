/**
 * Standard Web Push (RFC 8030) with VAPID (RFC 8292), implemented with WebCrypto.
 * Messages carry NO payload: the service worker shows fixed, generic wording, so no customer
 * data ever transits a push service. The stored inquiry stays authoritative.
 */
import type { Env } from "./types";

const b64url = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

export async function vapidAuthHeader(
  endpoint: string,
  env: Pick<Env, "VAPID_PRIVATE_JWK" | "VAPID_PUBLIC_KEY" | "VAPID_SUBJECT">,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<string> {
  const jwk = JSON.parse(env.VAPID_PRIVATE_JWK ?? "") as JsonWebKey;
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const head = enc({ typ: "JWT", alg: "ES256" });
  const body = enc({
    aud: new URL(endpoint).origin,
    exp: nowSec + 12 * 3600, // RFC 8292: must be < 24h
    sub: env.VAPID_SUBJECT ?? "mailto:owner@example.invalid",
  });
  const sig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(`${head}.${body}`),
  );
  return `vapid t=${head}.${body}.${b64url(sig)}, k=${env.VAPID_PUBLIC_KEY}`;
}

/** Sends one empty "tickle" push to every registered owner device. Never throws. */
export async function notifyOwnerDevices(
  env: Env,
  inquiryId: string,
  fetcher: typeof fetch = fetch,
): Promise<{ sent: number; failed: number }> {
  const stats = { sent: 0, failed: 0 };
  if (env.PUSH_ENABLED !== "true" || !env.VAPID_PRIVATE_JWK || !env.VAPID_PUBLIC_KEY) {
    await log(env, inquiryId, "push", "skipped", "disabled");
    return stats;
  }
  try {
    const subs =
      (
        await env.DB.prepare("SELECT id, endpoint FROM push_subscriptions").all<{
          id: number;
          endpoint: string;
        }>()
      ).results ?? [];
    for (const s of subs) {
      try {
        const res = await fetcher(s.endpoint, {
          method: "POST",
          headers: {
            Authorization: await vapidAuthHeader(s.endpoint, env),
            TTL: "86400",
            Urgency: "normal",
            "Content-Length": "0",
          },
        });
        if (res.ok) {
          stats.sent++;
          await env.DB.prepare(
            "UPDATE push_subscriptions SET last_success_at = ?, failure_count = 0 WHERE id = ?",
          )
            .bind(new Date().toISOString(), s.id)
            .run();
        } else if (res.status === 404 || res.status === 410) {
          stats.failed++;
          await env.DB.prepare("DELETE FROM push_subscriptions WHERE id = ?").bind(s.id).run(); // expired
        } else {
          stats.failed++;
          await env.DB.prepare(
            "UPDATE push_subscriptions SET failure_count = failure_count + 1 WHERE id = ?",
          )
            .bind(s.id)
            .run();
          await env.DB.prepare("DELETE FROM push_subscriptions WHERE id = ? AND failure_count >= 5")
            .bind(s.id)
            .run();
        }
      } catch {
        stats.failed++;
      }
    }
    await log(
      env,
      inquiryId,
      "push",
      stats.sent ? "sent" : "failed",
      `${stats.sent} ok, ${stats.failed} failed`,
    );
  } catch {
    await log(env, inquiryId, "push", "failed", "error");
  }
  return stats;
}

/**
 * Optional backup alert via the Cloudflare Email Service `send_email` binding.
 * Generic wording only (no customer data). Disabled unless EMAIL_BACKUP_ENABLED=true and the
 * account/domain requirements in docs/NOTIFICATIONS.md are met. UNVERIFIED against a live account.
 */
export async function notifyOwnerEmail(env: Env, inquiryId: string): Promise<void> {
  if (env.EMAIL_BACKUP_ENABLED !== "true" || !env.EMAIL || !env.EMAIL_FROM || !env.EMAIL_TO) {
    await log(env, inquiryId, "email", "skipped", "disabled");
    return;
  }
  try {
    await env.EMAIL.send({
      from: env.EMAIL_FROM,
      to: env.EMAIL_TO,
      subject: "New customer inquiry waiting",
      text: "A new customer inquiry is waiting in your Business Manager. Open the app to review it.",
    });
    await log(env, inquiryId, "email", "sent", "");
  } catch {
    await log(env, inquiryId, "email", "failed", "error");
  }
}

async function log(
  env: Env,
  inquiryId: string,
  channel: "push" | "email",
  outcome: string,
  detail: string,
) {
  try {
    await env.DB.prepare(
      "INSERT INTO notification_log (inquiry_id, channel, outcome, detail, at) VALUES (?, ?, ?, ?, ?)",
    )
      .bind(inquiryId, channel, outcome, detail, new Date().toISOString())
      .run();
  } catch {
    /* logging must never break submission */
  }
}
