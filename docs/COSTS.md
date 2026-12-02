# Cost and maintenance

All figures UNCONFIRMED unless re-checked on the provider's current pricing page before purchase. Design target: Cloudflare Pages, Workers, D1, Access and Turnstile free tiers, Pages CMS free, GitHub free; only the domain is a certain cost (yearly registrar fee). Open questions to verify: Access free-tier seat limit, whether a card is needed to enable Access/Zero Trust, Workers rate-limit binding on Free, D1 Time Travel retention, email-sending pricing. Maintenance: rotate secrets annually, review dependencies quarterly, test a backup restore once.

## Update (2 Dec 2026, from Cloudflare docs)

- **Email sending:** Cloudflare Email Service (beta) docs state that on Workers Free "Email Sending sends only to verified destination addresses in your account"; other recipients need Workers Paid. A Nov 24 2026 announcement itself was not located; only the docs page (modified 2026-11-24) was read. Bob's verified Gmail could be the backup destination. Binding is `send_email`; new accounts have a "conservative daily quota" (number not published). Nothing has been sent or enabled.
- **Zero Trust Free:** onboarding requires payment details, but the Free plan is not charged. Seat limit UNCONFIRMED.
- **Workers Free:** 100,000 requests/day, 10 ms CPU; D1 Free: 5 M reads/day, 100 k writes/day, 500 MB/db, Time Travel 7 days; Turnstile Free: 20 widgets.
- **Pages CMS:** hosted version free; Pro (US$29/month per project) is not needed.
- Staging costs and limits: see STAGING.md §9.
