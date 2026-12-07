# Evidence (kept outside the repository)

Screenshots, recordings and Lighthouse reports are NOT stored in git (they were ~70 MB). They are delivered as
one downloadable bundle with an `INDEX.md` that labels every item **local demo** or **hosted**. As of this
release candidate there is **no hosted evidence**; hosted acceptance is `docs/HOSTED-ACCEPTANCE.md`.

Findings documents (`AUDIT-*.md`, `DESIGN-REPORT*.md`, `PERFORMANCE.md`) refer to image paths under
`docs/audit-evidence/` and `docs/design-refinement/`: those paths now live inside the bundle under the folders
named in its index. `docs/performance-reports/summary.json` stays in the repository.
