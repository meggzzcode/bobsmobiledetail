# Cowork browser handoff (only what remains; do not recreate existing resources)

Already done by Cowork: D1 `bobs-detail-db-staging` (id `adcfb319-654d-4a2e-b07e-be7f33733918`), Pages CMS connection. Do NOT enable Zero Trust/Access, buy a domain, or accept any billing prompt — stop and report one if it appears.

1. Workers & Pages → note the account **workers.dev subdomain** and send it to the engineer (non-secret) so `ALLOWED_ORIGIN` can be set.
2. Turnstile → add widget "Bob staging", hostname `bobs-detail-staging.<subdomain>.workers.dev`. Keep the **site key** (public) for the build variable; keep the **secret** in the dashboard — do not paste it in chat.
3. **After the owner authorizes deployment:** Workers & Pages → Create → Import a repository → `meggzzcode/bobsmobiledetail`; Worker name `bobs-detail-staging`; production branch `claude/bobs-detail-website-engineering-ag2ue4`; build command `npm ci && npm run build:staging`; deploy command `npx wrangler deploy -c worker/wrangler.staging.toml`; build variables from `docs/STAGING.md` ("Variables and secrets"); turn off non-production branch builds.
4. Worker → Settings → Variables and Secrets: add secrets `TURNSTILE_SECRET` (from step 2) and the values the owner generates privately (`SESSION_SECRET`, `OWNER_KEY_HASH`, `REVIEWER_KEY_HASH`, `RATE_SALT`, `VAPID_PRIVATE_JWK`).
5. Report back: any billing/card prompt, whether the branch setting accepted the non-`main` branch, whether `<name>.<sub>.workers.dev` loads the sign-in page, and whether preview URLs are off.

## Final staging corrections (hand-off)

- **Deploy:** the operator runs `npm run setup:staging` locally (see `docs/STAGING.md`). Nothing is deployed, no remote migration applied, no secret set until then.
- **Workers Builds (Cowork, after the first protected deploy; do NOT connect before):** repo `meggzzcode/bobsmobiledetail`, branch `claude/bobs-detail-website-engineering-ag2ue4`, root `/`, build `npm ci && npm run build:staging`, deploy `npx wrangler@4.170.0 deploy -c worker/wrangler.staging.toml`, config path `worker/wrangler.staging.toml`, `NODE_VERSION=22`, no other build variables, non-production branch builds OFF, do not edit runtime secrets/vars (keep `SUBMISSIONS_ENABLED`/`PUSH_ENABLED` false). Verify: main cannot deploy to this Worker; whether connecting triggers a build.
- **Hosted Pages CMS test (unverified):** open the editor URL; `.pages.yml` loads without error; Photos & Logo and Business Info edit separate files; one Phone field; Services: existing ids shown read-only, a new service gets a UUID, saving a commit rebuilds; thumbnails for `/demo-assets` and `/uploads` images; `approvedUploads` list.
