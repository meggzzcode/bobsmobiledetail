---
name: ai-slop-removal
description: Find and remove "AI slop" from a client website: generic template layouts, stock-looking imagery, filler marketing copy, default-AI visual habits and careless code. Use on every page before it is called premium, and whenever copy, imagery or layout was generated or heavily assisted.
---

# ai-slop-removal

Purpose: a client pays for a site that looks and reads like it was made for _them_, by someone who cared. Slop is anything generic, padded, inflated or unearned. Removing it is subtraction plus specificity, not decoration.

Method adapted from reading Anthropic's `frontend-design` skill and Impeccable's anti-pattern list (Apache-2.0; ideas, not copied files). Detection helper: `node scripts/slop-scan.mjs` (report-only; heuristics, not proof).

## 1. Look first

Render the real page (phone 390, desktop 1280) and LOOK. Then run `node scripts/slop-scan.mjs` for copy and markup tells. A scan hit is a prompt to read, never an automatic fix. If you could not look, write "not visually inspected".

## 2. Tells to remove

**Layout and visual**

- Every section the same shape: centred eyebrow, centred heading, three equal cards with an icon tile. Vary rhythm; let one section be asymmetric or photo-led.
- Nested cards, cards inside cards, borders plus shadows plus radius on everything.
- An uppercase eyebrow above every heading (keep it where it names something real).
- Gradient text, purple-to-blue gradients, glassmorphism everywhere, glow shadows, neon accents.
- Oversized headings with weak body copy; grey text on a coloured background; low-contrast "subtle" text.
- Decorative icons that carry no meaning; emoji as bullets; random blobs and sparkles.
- Heavy motion everywhere (fade-up on every block, hover lift on every card).

**Copy** (read it aloud; if any business could say it, cut or replace it)

- Filler openers and closers: "Welcome to", "In today's fast-paced world", "We pride ourselves", "Your trusted partner", "look no further", "take it to the next level", "elevate", "seamless", "unlock", "unparalleled", "state-of-the-art", "cutting-edge", "world-class", "tailored solutions", "second to none", "satisfaction guaranteed" (unless true and defined).
- The rule-of-three reflex ("fast, reliable, and affordable") and "not just X, but Y".
- Em-dash chains, exclamation marks, rhetorical questions as headings.
- Vague benefits with no number, place, name or example. Replace with the specific thing Bob actually does (his area, his hours, what is included, what he brings).
- Invented claims: never add ratings, years, counts, awards, testimonials or guarantees the owner has not supplied (see `creative-quality`, `small-business-ux-writing`).

**Imagery**

- Generic stock or obviously generated "perfect" photos, shiny hands, impossible reflections, garbled text, uncanny faces.
- Any generated image used as proof of real work, a real customer or a real result. Generated imagery is atmosphere only, labelled, and never in before/after, gallery or review contexts.
- Inconsistent photo grade, crops that cut off the subject, upscaled soft photos presented large (use small, honest sizes; ask for better originals).

**Motion**

- Motion that exists to look impressive: remove one accessory. See `motion-direction`.

**Code and craft**

- Template leftovers (lorem ipsum, "Your Company", unused demo sections), dead links, "Learn more" buttons with no destination, placeholder alt text, duplicated sections, console errors, unused dependencies pulled in for one effect.

### Template tells (added from the pattern research)

Three equal feature cards repeated down the page; centred hero with gradient headline and two buttons; purple/indigo gradients; emoji as icons; glassmorphism everywhere; "Trusted by" logo walls with no real logos; stock handshake or smiling-headset photos; identical section padding top to bottom; every heading followed by a one-line subhead; testimonials with no names, dates or source; stat counters (10,000+) with no source; fake urgency. Replace each with something only Bob has (his photo, his words, his service area, his real review).

## 3. Replace with specificity

For each removal write down the specific replacement: a real photo, a real number from `src/content/*.json`, a local place name, the owner's own words (with permission), a concrete process step. If no real material exists, leave the space simpler and add the missing input to the business-inputs list rather than inventing it.

## 4. Do not over-correct

Plain, short, warm language is good. Do not swap slop for quirkiness, sarcasm or edgy minimalism. Keep contrast, readable sizes, 44 px targets and the brand tokens. Restraint is the goal, not a different gimmick.

## 5. Process and stop rule

Render, scan, list findings with severity (Should fix / Minor), fix, re-render, re-scan. At most two cycles per page, then report what remains. Report each fix as before/after text or screenshot paths; never claim "slop-free", only "scan clean and viewed".
