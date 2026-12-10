---
name: local-service-frontend-design
description: Design or change a PUBLIC page for an independent local service business (homepage, services, our work, about, partnerships, quote entry). Use before touching layout, hierarchy, imagery or section order on any customer-facing route.
---

# local-service-frontend-design

**Purpose.** Make an ordinary customer trust and choose an independent local provider. Adapts the official Anthropic frontend-design method (plan, review against brief, build, critique) to a pinned brand; the brief and approved brand always win over 'distinctiveness'.

## Method
1. Write the brief in six lines before any code: the customer, the service bought, their three practical worries, the one differentiator, the evidence that earns trust (only what is verified), the single principal action.
2. Rank the page's information (what must be seen in the first mobile viewport; what can wait). Mobile hierarchy first; desktop adapts it.
3. Draft a layout plan as ASCII wireframes for 390 px and 1440 px. List section order and say what customer question each section answers. Delete any section that answers none.
4. Reuse the project's tokens and components (src/styles, btn(), Photo, existing section patterns). Add a component only for a repeated need.
5. Build, then LOOK: render at 320/360/390/430/768/1440 plus a short 390x560 viewport with Playwright and read the screenshots. Fix what you see before moving on.
6. Run the critique skill (independent-design-critique) on the rendered result.

## Standards
- Pinned brand: #F7F8F6 base, #F6F3EC selective ivory, #172125 charcoal, #085A63 action teal, mascot teal/magenta, Barlow Condensed for selective public headings, Inter for text. Do not add a palette, face or ornament family.
- First mobile viewport states: what the business is, that Bob comes to you, the area, the quote action, a call/text alternative. One primary button per view.
- Photography: equal frames, natural proportions, no sharpening or generated imagery presented as real work, no unapproved media. Fewer, better images.
- Body text about 16 px; headings sized so they never push the action below the first screen.
- Only verified trust facts. Dated reviews stay dated.

## Common mistakes
- Hero that spends the viewport on a photograph before saying what is sold.
- Same rounded card on everything; an eyebrow label above every heading; ALL-CAPS labels as decoration; a single accented word in a headline; arrows on every link.
- Repeating the same reassurance in four sections.
- Designing the screenshot instead of the tap.

## Verification
- Playwright screenshots at the six widths + short height, inspected by you.
- No horizontal overflow; sticky bars never cover a field or final action.
- `$digit` rule for prerendered pages while prices are unconfirmed (build:static production).

## Done when
A first-time visitor can say what the business does, where, roughly what it costs, and how to proceed, from the first screen and one scroll.

## References
Official: anthropics/skills frontend-design (reviewed 2026-12-10, adapted, not vendored). Bob specifics live in docs/ and src/content, not here.
