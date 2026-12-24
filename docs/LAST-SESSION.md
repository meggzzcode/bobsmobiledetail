# Handoff note (read this first in a new session)

Written at the end of a long cloud session. No secrets, keys or customer data in this file.

## State

- Work branch: `claude/bobs-detail-website-engineering-ag2ue4` (staging Worker builds from it automatically). `main` is untouched and still the old version; merging to `main` needs the owner's written go-ahead.
- Last verified: full e2e green (1,639 checks, 0 failed), unit tests green (about 1,720), clean checkout from `bun.lock` builds. Evidence is automated and agent-run, not real people or real phones.
- Customer lab (synthetic) rules and personas: `docs/CUSTOMER-LAB.md`. Agent walkthroughs are hypothesis-grade only.

## Standing rules (do not relax without the owner's written word)

- Do not enable submissions or notifications, change production, repo visibility, Cloudflare/secrets, or contact anyone. Push only to the claude/ branch, fast-forward only. No PR unless asked. Never rewrite pushed history.
- No AI features, no automated customer messages, no payments or accounts, no scores or predictions, no new Manager tab. No face of Bob. Sample wording is labelled and preview-only. Prices show only when confirmed.
- Keys and secrets never go in chat or the repo.

## Open, in order

1. Staging access keys: the owner could not find them; rotation steps are in `docs/STAGING.md` ("Rotating the staging access keys"). Needs the owner's Cloudflare login and Turnstile secret, on their own computer.
2. Hide due follow-up reminders for customers who already have an agreed appointment (not built).
3. Remaining owner wording and tidy-ups: plain label for "Opportunity", one-line explanation of Remind later / Reached out / Dismiss, repeated cards on More, template headlines, review-age note wherever the rating shows, fewer partner stages, hide opportunity settings, trim the community-visit form.
4. Waiting on Bob: real photos and clip, recent reviews, confirmed facts and prices, town/ZIP list, Services capability list (`docs/OWNER-CONFIRMATIONS.md`, `docs/OPEN-DECISIONS.md`).
5. Real-phone, hosted and real-person testing (`docs/FIVE-PERSON-TEST.md`). Owner handover checklist: `docs/OWNER-CHECKLIST.md`.

## Practical notes

- Install with `bun install --frozen-lockfile` (no npm lockfile). Run `npm run test:e2e` detached and poll it; it rebuilds `.output` several times, so do not edit or build while it runs.
- Do not run two builds at once. Generated `src/routeTree.gen.ts` is rebuilt, never hand-edited.
