# Notifications

**Web Push (owner PWA).** Payload-less VAPID pushes; the service worker shows a fixed generic text ("New inquiry") so nothing about the customer appears on a lock screen. Dead subscriptions (404/410) are removed. Disabled by default (`PUSH_ENABLED="false"`). Generate a VAPID key pair, put the public key in `VAPID_PUBLIC_KEY` and the private JWK in the `VAPID_PRIVATE_JWK` secret.
Status: signing and cleanup logic unit-tested; **no push was delivered to any real browser or phone.** iOS requires the app to be added to the Home Screen; the exact minimum iOS version and behavior are UNCONFIRMED from sources consulted. A notification failure never loses the stored inquiry.

**Email backup (optional).** `EMAIL_BACKUP_ENABLED="false"`; uses a Cloudflare `send_email` binding. Implemented but UNVERIFIED against Cloudflare. The customer is never the sender.
