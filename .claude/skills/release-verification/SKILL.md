---
name: release-verification
description: Verify a material change independently with real tests and a real browser (Playwright, Chromium) before calling any customer-facing or owner-facing change done. Phone and desktop acceptance checks and a strict status vocabulary.
---

# release-verification

Source: owner-supplied skill from a sister project, adapted for this repository.

1. Define measurable acceptance criteria first.
2. Run this project's checks: `npx tsc --noEmit`, `npx eslint src worker scripts e2e`, `npx vitest run`, `npm run build:static` (and the production build with `VITE_DEMO_MODE=false VITE_SITE_URL=https://example.test`), `npm run test:e2e`. Restore any generated file a build rewrites (for example `src/routeTree.gen.ts`). Do not run two builds at once (shared `.output` and `.nitro`).
3. Browser: Playwright with Chromium at phone 390 wide and desktop 1280 wide (plus 320 and short heights for Manager screens). Take screenshots only if they will be viewed; otherwise say "not visually inspected".
4. Material changes are verified by someone who did not build them (`independent-qa` or `independent-ux-accessibility-reviewer`); the implementer does not grade itself.
5. Record per requirement: **Passed, Failed, Blocked, Not tested, Not applicable**, with commit, expected, actual, evidence and limits. Blocked or untested is never Passed. Keep test counts out of documents unless the project says where they live.
6. A clean-checkout run (`scratchpad/cleanverify.sh <commit>` pattern: fresh clone, fresh install, every check) is required before a candidate is called verified.
7. On failure: root cause, targeted fix, retest the defect and what it touches; keep the first failing log as evidence; at most two cycles, then reassess or escalate.
8. Label evidence honestly: local demo, Worker-backed local, Chromium emulation, agent walkthrough. Never claim hosted, real-device or screen-reader verification without it.
