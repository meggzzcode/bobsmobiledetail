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

- Static-only: no server functions, server routes, Lovable Cloud or databases; every public route is listed in `vite.config.ts` `pages` and prerendered (client must deploy `dist/client` to Cloudflare Pages independently).
- Router uses `trailingSlash: "preserve"` — prerender requests `/path/`; other settings cause a redirect loop and skip pages.
- All editable copy/data lives in `src/content/*.json`, mirrored by `.pages.yml` (Pages CMS); never hardcode business facts in components — keep the two in sync when adding fields.
- Images are referenced by public path strings from JSON (`/uploads/…` owner uploads, `/demo-assets/…` samples), never imported, so CMS uploads need no code change.
- Every phone/text/email action goes through `ContactAction` (`src/components/site/contact.tsx`), which honors `DEMO_MODE` in `src/config/demo.ts`.
- Use `btn()` (tailwind-merge wrapped) for buttons so responsive `hidden`/`sm:` overrides win.
- Services are referenced by stable `id`; hidden or unknown ids must fall back gracefully.
- Quote requests go through the replaceable `quoteSubmitter` (`src/features/quote/submit.ts`); keep the network-free demo submitter until real email delivery is approved and tested — the customer is only ever Reply-To, never the sender.
- Quote personal details stay in component state only: no browser storage, URL params or analytics.
- Owner Business Manager (`/manager/*`) is a frontend demo: fictional sample data only, never linked from public navigation, always noindex, and labelled as unprotected — real auth/data come later.
- Manager data goes through `src/features/manager/store.ts` (`inquirySource`, `addInquiry`, status/note setters) in memory only; swap that module for protected server data without changing screens.
- Demo website submissions reach the inbox only via `src/features/manager/from-website.ts`, which replaces contact details and free-text notes with fictional placeholders so no real personal data is kept.
