# Migration and deployment handoff (browser-only) — for Cowork

## URGENT: confirm what is live before anything else
`docs/STAGING.md` still says Workers Builds is "not connected yet". That text was written before Cowork connected it; the CMS commits and the staging-enable commit on this branch show automatic builds are in use. **Assume every push to `claude/bobs-detail-website-engineering-ag2ue4` deploys staging.**

The Worker from commit `555cc94` (merged in `0e9232c`) writes `phone_norm`, `email_norm` and `org_norm` on every new inquiry and reads them in search. Those columns exist only after migration `0003`. If `0003` has not been applied to `bobs-detail-db-staging`, then on the deployed Worker: public quote/partnership submissions and owner list/search return errors.

Cowork, please check (Cloudflare dashboard, no terminal):
1. Workers & Pages → `bobs-detail-staging` → Deployments (or the Builds tab): which commit SHA is live, and when did it build?
2. D1 → `bobs-detail-db-staging` → Console, run: `SELECT name FROM pragma_table_info('inquiries');`. If `phone_norm` is not listed, migration 0003 is **not** applied.
3. If the live commit is `44ebf2e` or `0e9232c` and 0003 is missing, do ONE of:
   - (a) apply 0003 now using the steps below (preferred; it is additive and backward compatible), or
   - (b) Deployments → roll back to the previous version until 0003 is applied.
4. Report the live SHA and the pragma result back so the discrepancy is closed on record.

Nothing further will be pushed by Claude until Cowork confirms the above.

## Apply migration 0003 (browser only)
Before: D1 → `bobs-detail-db-staging` → note the row count (`SELECT count(*) FROM inquiries;`). If the dashboard offers Export, export a backup first (unverified in the dashboard; D1 Time Travel also keeps point-in-time history).
Open Console and paste the statements from `worker/migrations/0003_customer_history.sql` **in order**, a few at a time (ALTER TABLEs first, then the UPDATEs, then the CREATE INDEX/TABLE). Do not run them twice: a repeated `ALTER TABLE ADD COLUMN` fails harmlessly, so if a statement errors with "duplicate column name" that step is already done; continue with the next.
After: `SELECT count(*) FROM inquiries;` (must equal the earlier count); `SELECT count(*) FROM inquiries WHERE phone_norm <> '';` (should match rows that have a phone); `SELECT name FROM sqlite_master WHERE name IN ('audit_log','idx_inquiries_phone_norm');` (both present).
Rollback (only if needed): `worker/migrations/rollback/0003_down.sql`.

## Order for later migrations
Each later migration file (0004+) must be applied **before** the push that deploys code depending on it. Claude will hand over exactly one coordinated bundle (migration files, SQL to paste, verification queries, acceptance checklist) and will not push it until Cowork says the migrations are applied.

## What is verified
Local only: unit tests and browser flows against an in-memory D1 shim. **Not** verified against real Cloudflare D1, Access/session auth, Turnstile, Workers Builds or push delivery.
