# Deployment (Cloudflare Pages, static)

The site is fully static: every page is prerendered to HTML at build time. No server, database, Lovable service or paid infrastructure is needed at runtime.

## Build

```bash
bun install          # or: npm install
bun run build        # or: npm run build
```

Static output: `dist/client/` (one `index.html` per page: `/`, `/services/`, `/our-work/`, `/about/`, `/partnerships/`, `/request-quote/`, `/privacy/`, plus assets).

## Cloudflare Pages

1. Push the repository to the client's GitHub account.
2. Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git → select the repository.
3. Build command: `npm run build` · Output directory: `dist/client` · Environment variable `NODE_VERSION=22`.
4. Add the client's domain under Custom domains.
5. Every commit (including Pages CMS edits) redeploys automatically.

Unknown URLs: a static host shows its default 404 for mistyped addresses; the branded "Looks like we missed a spot" page appears for any unknown link followed inside the site. Verified: `dist/client` served by a plain static file server (python -m http.server) loads, hydrates and runs the quote builder with no requests to any other host.

## Before going public

- In `src/config/demo.ts` set `DEMO_MODE = false` (removes noindex, the demo notice, sample labels, and turns Call/Text/Email into real links).
- Replace sample photos, confirm hours and reviews wording, replace the privacy notice.
- Then add a sitemap and connect Search Console.

## Quote email delivery (before launch)

Quote requests are built into a structured email (`buildQuoteEmail` in `src/features/quote/message.ts`) addressed to the business email in `src/content/business.json`. Delivery goes through the replaceable `quoteSubmitter` in `src/features/quote/submit.ts`; in the demonstration it never touches the network. To launch: choose an approved form-to-email service, send from Bob's verified address with the customer's email as Reply-To (never as the sender), keep provider credentials on the provider side, swap `quoteSubmitter` for the provider adapter, set `DEMO_MODE` to false, and test success and failure paths end to end. Only show the confirmation after the provider accepts the request. Update the Privacy page to name the provider.
