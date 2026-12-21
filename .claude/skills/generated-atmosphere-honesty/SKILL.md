---
name: generated-atmosphere-honesty
description: Rules for any AI-generated image or loop used purely for atmosphere (never as proof of work): approvals, labelling, manifest, licences, and where it may never appear. Use before generating, accepting or publishing any AI media.
---

# generated-atmosphere-honesty

Default: do not generate. Real footage is stronger proof. This skill exists so that if the owner wants atmosphere, it is clearly labelled, licensed and kept apart from the evidence.

## Owner approvals needed first (record the answers)

Whether any AI atmosphere is wanted; spend cap (a GPU is needed and this container has none); allowed tools; weights download; the disclosure line; and that no Higgsfield subscription is bought.

## Allowed (research, licences to be re-read at use)

FLUX.1 [schnell] (Apache-2.0) for stills; Wan2.2 TI2V-5B (Apache-2.0) for short ambient loops; run locally (ComfyUI is a local-only GPL tool). Do not use FLUX dev (non-commercial), Hunyuan, SVD, SD3.5 or LTX-2 until their licences are read and approved. Do not adopt the Higgsfield skills (paid credits, vendor may train on uploads).

## Never

Before/after, gallery, reviews, team or customer pictures, "our work", any image implying a result Bob produced, any fake person, any real brand or plate. No presenting AI output as human-made. Do not remove provenance marks. (Legal: FTC 2024 rule on fake AI reviews; EU AI Act Art. 50 on synthetic media.)

## Labelling convention

- Decorative atmosphere: `alt=""`. Meaningful: alt starts "AI-generated illustration:".
- A visible credit line near the footer ("Some background imagery is AI-generated for atmosphere. Photos of Bob's work are real.").
- Files live in `public/atmosphere/`, never in `uploads/`.
- `src/content/media-ai.json` manifest per file: model, version, licence, date, prompt hash, approver. Mirror in `.pages.yml` if editable.
- Run `ai-slop-removal` and `creative-quality` on every asset: generated images carry tells (melted text, odd reflections, symmetrical glow, plastic gloss).

## Verify

No AI file referenced by `gallery.json`, `reviews`, or `BeforeAfter`; manifest has a row per file; the credit line renders; `footage-honesty-and-captions` audit passes.
