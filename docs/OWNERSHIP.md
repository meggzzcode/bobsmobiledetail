# Client ownership requirements

Everything the site needs runs on accounts the business owns. No agency subscriptions are required.

| Item                                        | Owner                               | Cost                                   |
| ------------------------------------------- | ----------------------------------- | -------------------------------------- |
| GitHub repository (source code + content)   | Business owner's GitHub account     | Free                                   |
| Pages CMS (content editing)                 | Signs in with the owner's GitHub    | Free tier                              |
| Cloudflare Pages (hosting)                  | Business owner's Cloudflare account | Free tier                              |
| Cloudflare Worker + D1 + Access + Turnstile | Owner's Cloudflare account          | Free tiers (UNCONFIRMED, see COSTS.md) |
| Domain name                                 | Registered in the owner's name      | Annual registrar fee                   |

Handover checklist

- Transfer or create the repository under the owner's GitHub; add the agency as a collaborator only if desired.
- Connect Cloudflare Pages from the owner's account (see DEPLOYMENT.md).
- Confirm logo and photo usage rights in writing.
- Keep a copy of this `docs/` folder with the repository.

Account transfer and recovery

- Keep the Cloudflare, GitHub and domain registrar logins in the owner's name with two-factor authentication; store recovery codes offline.
- Backups: `wrangler d1 export` (see DATABASE.md). Secrets cannot be read back; keep them in the owner's password manager.
- Lost device: see SECURITY-PRIVACY.md.
