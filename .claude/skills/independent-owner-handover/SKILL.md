---
name: independent-owner-handover
description: Check that a non-technical owner can maintain the product: website editing, prices, photos, publishing, recovery, phone install, help. Use for any Website, Help or editor-related change.
---

# independent-owner-handover

**Purpose.** Independent ownership without Git, builds, schemas, cents or IDs.

## Method
1. Walk the owner task end to end (open editor, find service, change price, save, verify the public page). Note every technical concept exposed.
2. Remove or hide each one where the architecture allows; otherwise document it for Cowork's hosted acceptance with an exact scenario.
3. Distinguish unsaved, saved, processing, published, failed only where it can be established; never fake progress; give a way to view the public result.

## Standards
No new CMS. Existing media workflow (HEIC, orientation, compression, variants, metadata removal) preserved. Hosted behaviour is never claimed from local runs.

## Common mistakes
Buttons implying deep links the editor does not support; claiming publication from a saved screenshot.

## Verification
Local editor-config inspection plus a written hosted acceptance scenario.

## Done when
Ordinary edits need no developer knowledge locally, and hosted verification needs are listed.

## References
docs/OWNER-GUIDE.md, .pages.yml.
