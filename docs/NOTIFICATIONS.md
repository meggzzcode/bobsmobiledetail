# Notifications

Two optional alerts tell the owner "something is waiting". Both are best-effort and generic. **A notification failure never loses an accepted inquiry**: the inquiry is stored in D1 first, the alert runs afterwards (`ctx.waitUntil`), every alert function swallows its own errors, and the log write is itself guarded (tested in `worker/test/hardening.test.ts`: push service 500, network failure, a dropped `notification_log` table and a failing email binding all still return 201 with the inquiry stored).

## Web Push (owner phone) — how it actually works

Implemented in `worker/src/push.ts`, standard Web Push (RFC 8030) with VAPID (RFC 8292) on WebCrypto. The Worker sends a **payload-less** "tickle" (empty body, `TTL: 86400`, `Urgency: normal`) to every subscription in `push_subscriptions`; it signs an ES256 JWT with the VAPID private key (audience = the push service origin, expiry 12 h). Because there is no payload, **no customer data ever transits a push service**. The service worker (`public/manager/sw.js`) shows FIXED generic wording on the lock screen: title "New detailing quote request", body "A new customer inquiry is waiting. Tap to review the details." Tapping opens `/manager/inquiries/?filter=new`, which is behind sign-in. Dead subscriptions (404/410) are deleted; other failures count up and the subscription is dropped after 5. Delivery results (sent/failed counts, no personal data) go to `notification_log`.

### The exact names the code reads

| Name                | Kind                  | Format                                                                                                     | Where                                     |
| ------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `PUSH_ENABLED`      | variable (not secret) | the text `true` to send; anything else = off                                                               | Worker > Settings > Variables and Secrets |
| `VAPID_PUBLIC_KEY`  | variable (not secret) | base64url of the 65-byte uncompressed P-256 point (87 characters, no `=`), exactly as the script prints it | same                                      |
| `VAPID_PRIVATE_JWK` | **secret**            | ONE-LINE JSON Web Key: `{"kty":"EC","crv":"P-256","x":"…","y":"…","d":"…",…}`                              | same, type **Secret**                     |
| `VAPID_SUBJECT`     | variable (not secret) | `mailto:you@example.com` (an address you control) or an `https://` URL                                     | same                                      |

Older notes or examples that say `VAPID_PRIVATE_KEY` are wrong: the Worker reads **`VAPID_PRIVATE_JWK`** only (`worker/src/types.ts`, `push.ts`). Sending is skipped silently unless `PUSH_ENABLED` is `true` AND both `VAPID_PRIVATE_JWK` and `VAPID_PUBLIC_KEY` are present. `GET /api/owner/push/config` gives the Manager the public key; the browser subscribes with it.

### 1. Generate the key pair (trusted local computer, once per environment)

Generate separate keys for staging and for production. Never reuse them, never generate them in a chat, a ticket or a shared document.

1. Install Node.js 22 on a computer you trust, and get the repository (`git clone`, or download the ZIP) so you have `scripts/generate-vapid.mjs`.
2. In a terminal, in the repository folder, run: `node scripts/generate-vapid.mjs`
3. It prints two things **to that terminal only**: `VAPID_PUBLIC_KEY=<87 characters>` and a single line of JSON (the private JWK). The script uses Node's built-in WebCrypto, writes nothing to disk, and refuses to print into a file or pipe unless you add `--stdout` on purpose. Keep the terminal window open until step 2 below is finished.
4. Keep the private line in your password manager as a backup (it cannot be read back from Cloudflare later). Do not email it, paste it into a document, or commit it. The repository's `.gitignore` blocks `vapid*`, `*.jwk` and `*.pem` as a guard.
5. When finished, clear the terminal (`clear`) and close it.

### 2. Configure the Worker (browser only, Cloudflare dashboard)

1. Cloudflare dashboard > **Workers & Pages** > open the Worker (staging: `bobs-detail-staging`; production: the client's Worker) > **Settings** > **Variables and Secrets**.
2. **Add** variable `VAPID_PUBLIC_KEY` = the 87-character public key (type **Text**).
3. **Add** variable `VAPID_SUBJECT` = `mailto:` followed by an address you control.
4. **Add** `VAPID_PRIVATE_JWK` with type **Secret**; paste the one-line JSON exactly as printed. Do not add line breaks or surrounding quotes.
5. **Deploy** the change if the dashboard asks. (Variables set in the dashboard are replaced by the values in `wrangler*.toml` on the next code deploy only if the same name appears there; `VAPID_PUBLIC_KEY` and `VAPID_SUBJECT` are intentionally absent from the staging file, and present with empty/placeholder values in `worker/wrangler.toml`. If a code deploy resets a variable, set it in `[vars]` in a reviewed commit instead. Secrets are never touched by deploys.)
6. Only when the owner has authorized notification testing: set `PUSH_ENABLED` to `true` (Text) and deploy. Leaving it `false` keeps everything off.
7. Check the Manager health panel (if your version has one) or `GET /api/owner/health` while signed in as owner: `pushConfigured` should show `vapidPublic`, `vapidPrivate` and `subject` all `true`. That proves the values are present, **not** that they are valid; step 3 proves delivery.

### 3. Enroll the owner's phone and prove delivery

1. On the phone, open the site's `/manager/` address and sign in. iPhone/iPad: first **Share > Add to Home Screen** and open the app from the Home Screen (Web Push on iOS requires that; the minimum iOS version is UNCONFIRMED here, use a current iOS).
2. **More > Notifications > Turn on notifications** and allow the permission prompt.
3. From a different device or browser, submit a test quote on the public site (fictional details on staging).
4. A notification titled "New detailing quote request" with the generic body should arrive, and the inquiry shows as **New** in the Manager. Tapping it opens the Inquiries list after sign-in.
5. If nothing arrives: the inquiry is still stored (check the Manager). Check `pushConfigured` in the health report, check `notification_log` (D1 console: `SELECT channel, outcome, detail, at FROM notification_log ORDER BY id DESC LIMIT 5;` — `skipped/disabled` means `PUSH_ENABLED` or a key is missing; `failed` means the push service refused it), and re-enroll the phone.

### Rotating or replacing keys

Generate a new pair, replace `VAPID_PUBLIC_KEY` and the `VAPID_PRIVATE_JWK` secret together, deploy, and then **every phone must turn notifications off and on again** (existing subscriptions are bound to the old public key). Old subscriptions fail and are removed automatically.

### Status

The signing is unit-tested (`worker/test/worker.test.ts`) and the generator is tested to produce a pair the Worker accepts and a push service could verify (`worker/test/scripts.test.ts`). **No push has been delivered to a real browser or phone.**

## Email backup (optional)

`EMAIL_BACKUP_ENABLED="false"` by default; uses a Cloudflare `send_email` binding `EMAIL` plus variables `EMAIL_FROM` and `EMAIL_TO`. Generic wording only ("New customer inquiry waiting"), never customer data. Implemented but UNVERIFIED against Cloudflare. Per Cloudflare's docs, on Workers Free the Email Service sends only to _verified destination addresses_ (so Bob's verified Gmail can be the backup destination), is in beta, and has a daily quota that is not published. A failed email never loses the stored inquiry. Do not enable until the owner approves and the destination is verified. The customer is never the sender.

Nothing in this procedure sends a notification by itself; the first one is sent only when a real submission arrives after `PUSH_ENABLED` is `true`.

## Staging

Push is switched on for staging (`worker/wrangler.staging.toml`); production stays off. Set `VAPID_PUBLIC_KEY`,
`VAPID_PRIVATE_JWK` and `VAPID_SUBJECT` as Worker **secrets** (dashboard variables are replaced by the next
deploy). `VAPID_SUBJECT` may be an `https:` address, such as the site's own, instead of an email.
