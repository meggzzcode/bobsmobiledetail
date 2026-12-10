---
name: small-business-product-ux
description: Design or change an OWNER-facing workflow or screen (Manager Home, inquiries, quoting, schedule, history, growth, website). Use before changing any Manager screen, status rule, action set or navigation.
---

# small-business-product-ux

**Purpose.** Software for an owner who does the work and runs the business: it must remove more work than it adds.

## Method
1. Answer in writing for the screen: who, task, what they need immediately, the next action, what is secondary, what already exists elsewhere, what the system can decide, what truly needs the owner.
2. List every field/section currently shown and tag it Essential / Supporting / Remove. Design from tasks, not database columns.
3. Make the principal action obvious; alternatives are visually secondary. Different statuses get different primary actions.
4. Derive state from saved actions where the architecture allows (agreed appointment => inquiry state). Keep saved, sent, provided, arranged, completed distinct.
5. Disclose progressively: supporting detail behind a compact control, never permanently expanded empty sections.
6. Count the interactions for the ordinary task before and after.

## Standards
- Four primary destinations only: Home, Schedule, Inquiries, More.
- No known information is asked twice. Common tasks reachable from their context (record -> arrange appointment).
- No confirmation dialogs except destructive, consequential or ambiguous actions.
- Counts match their destinations and use accurate words.

## Common mistakes
- Showing a field because it exists. Mirroring the data model in the layout.
- A second workflow for something an existing one already does.
- Permanent zero-count tiles. Several equal primary buttons.
- Fixing a server rule by hiding a control.

## Verification
Task walk-through before/after with interaction counts (task-based-usability-testing); server-side rule still enforced (business-workflow-integrity).

## Done when
The ordinary task is achievable with fewer decisions and no re-entry, and each screen has one identifiable next action.

## References
Official Design plugin (design-critique, design-system-management) reviewed; methodology adapted.
