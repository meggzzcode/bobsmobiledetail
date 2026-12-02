<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.

<!-- LOVABLE:END -->

## Project rules

- The website is static-only: no server functions, server routes, Lovable Cloud or Supabase; every public route is listed in `vite.config.ts` `pages` and prerendered. Build with `npm run build:static` (runs `scripts/finalize-static.mjs`); output is `.output/public` (deploy that to Cloudflare Pages independently).
- Inquiry storage lives OUTSIDE the static app in the Cloudflare Worker in `worker/` (D1 database, Access-protected owner API, Web Push). Its schema lives in `worker/migrations/` (the Lovable `supabase/migrations`/`drizzle` rule does not apply to it; do not run it against Lovable).
- Three environments, resolved only in `scripts/app-env.mjs`: demo (default), staging (`VITE_APP_ENV=staging`: real backend, restricted testers, noindex, fictional data; wins over `VITE_DEMO_MODE`), production (`VITE_DEMO_MODE=false`, no override). Staging is ONE Worker with Static Assets (`worker/src/staging-entry.ts`, `worker/wrangler.staging.toml`) and a staging-only session sign-in (reviewer/owner keys, `AUTH_MODE=session`); production keeps Cloudflare Access. See `docs/STAGING.md`. `DEMO_MODE` is driven by `VITE_DEMO_MODE` (default demo; only `"false"` is live). The Worker stays closed until `SUBMISSIONS_ENABLED="true"`. Never flip either without the owner's written authorization.
- Prices are shown only when `pricesConfirmed` is true in `services.json`; `/uploads/*` images render only if listed in `media.json` `approvedUploads`.
- Router uses `trailingSlash: "preserve"` — prerender requests `/path/`; other settings cause a redirect loop and skip pages.
- Business details (`business.json`) and photo settings (`photos.json`) are separate files so CMS editors cannot overwrite each other; the phone is one field (`phone`), normalized by `scripts/phone.mjs`.
- All editable copy/data lives in `src/content/*.json`, mirrored by `.pages.yml` (Pages CMS); never hardcode business facts in components — keep the two in sync when adding fields.
- Images are referenced by public path strings from JSON (`/uploads/…` owner uploads, `/demo-assets/…` samples), never imported, so CMS uploads need no code change.
- Every phone/text/email action goes through `ContactAction` (`src/components/site/contact.tsx`), which honors `DEMO_MODE` in `src/config/demo.ts`.
- Use `btn()` (tailwind-merge wrapped) for buttons so responsive `hidden`/`sm:` overrides win.
- Services are referenced by stable `id`; hidden or unknown ids must fall back gracefully.
- Quote and partnership requests go through `inquirySubmitter` (`src/features/inquiry/submit.ts`); the network-free demo submitter stays active in demo mode. The live submitter reports success only after the Worker has stored the inquiry. Shared validation is in `src/shared/inquiry.ts` (used by site and Worker).
- Quote personal details stay in component state only: no browser storage, URL params or analytics.
- Owner Business Manager (`/manager/*`): demo builds use fictional sample data only and are labelled unprotected; live builds read from the Worker owner API behind Cloudflare Access. Never linked from public navigation, always noindex, no-store.
- Demo manager data goes through `src/features/manager/store.ts` (in memory); live data goes through `src/features/manager/source.ts` (React Query, in memory only: no browser storage of customer data).
- Demo website submissions reach the inbox only via `src/features/manager/from-website.ts`, which replaces contact details and free-text notes with fictional placeholders so no real personal data is kept.
