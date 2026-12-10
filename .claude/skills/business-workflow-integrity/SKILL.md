---
name: business-workflow-integrity
description: Verify the backend rules behind any workflow change: pricing, idempotency, conflicts, auth, tokens, retention. Use whenever a UI change touches data, status, appointments, reservations, quotes or opportunities.
---

# business-workflow-integrity

**Purpose.** Make sure an attractive screen corresponds to a reliable operation.

## Method
1. For each changed action list the server rules it relies on and find the Worker test that proves each. Missing proof => write the test.
2. Check: owner/reviewer/anonymous separation, validation, server-side pricing, immutable estimates, unknown vs zero, idempotency (double tap, retry), conflict prevention, reservation concurrency, private status tokens, contact restrictions, retention/deletion, demo vs production isolation, schema gate.
3. Never fix a rule by hiding a control. Never show success before durable persistence. Copied/opened is not sent.

## Standards
Worker-backed tests with the d1 shim; a new migration only for a genuine need, tracked with rollback and the schema gate updated.

## Common mistakes
UI-only enforcement; optimistic success text; duplicate records on retry.

## Verification
npx vitest run (worker/ and src/), e2e suite, gate test; list rules checked.

## Done when
Each changed workflow has server-side proof and no weakened test.

## References
docs/AUDIT-BACKEND.md, docs/FINAL-BACKEND.md, docs/MIGRATION-HANDOFF.md.
