---
name: visitor-decision-psychology
description: How a family visiting a local mobile-detailing site actually decides (scan, judge trust, pick one service, ask for a quote), and which well-supported behavioural principles to apply honestly to hero, services, proof, pricing and calls to action. Use when planning or reviewing page order, copy, proof or the quote path.
---

# visitor-decision-psychology

Written from widely documented principles (Fogg Behavior Model, Cialdini's influence principles, NN/g and Baymard research, Laws of UX as a reference list). No third-party skill pack is installed. Effect sizes in the field are modest and context-dependent: treat each item as a hypothesis to check against the rendered page and, later, real behaviour, never as a guarantee. Always apply `honest-persuasion-guardrails`.

## How the visit really goes

1. **Glance (first 5 seconds):** "Is this what I came for, is it for people like me, can I trust it?" Visitors scan, they do not read. Answer: what it is, where, for whom, what to do next.
2. **Proof check:** a phone number, real photos, real reviews, an area they live in, a human behind it. Small local services are judged on "is this a real, reachable person?"
3. **Choose one thing:** which service fits my vehicle and mess. Anxiety is about wasting money and about a stranger at the home.
4. **Make it easy to ask:** the quote request should feel small, safe and reversible ("it is not a confirmed appointment").
5. **Afterwards:** a clear acknowledgement and what happens next. The end of the experience colours how it is remembered.

## Principles to apply (strongest evidence first)

- **Reduce friction and effort (Fogg: motivation, ability, prompt).** Most conversion is lost to effort, not lack of desire. Fewer fields, tap-to-call/text, a call to action wherever a decision is made. Keep forms short; ask only what Bob needs to quote.
- **Convention and clarity beat novelty (Jakob's law).** See `site-intuitiveness-and-navigation`.
- **Social proof, kept real.** Verbatim, sourced, dated reviews next to the decision point; specifics beat adjectives ("got the dog hair out" beats "great service"). Rating count and source stated. Never invented, never inflated.
- **Authority and legitimacy cues:** who Bob is (face, voice, area), what is confirmed (licensed/insured only if the owner confirms), how he works. Real photos of the actual van and work.
- **Risk reduction (loss aversion, applied honestly).** Remove real risks: "estimate, Bob confirms before the work", "you are not charged by requesting a quote", clear service area, what the visit involves. Only promises the owner can keep.
- **Clear defaults and a recommended path.** Mark the most common choice if the owner agrees ("Most popular" only if true). One primary action per screen.
- **Anchoring with honest price context.** Show real starting prices with "varies by vehicle" and what moves the price. Never invent a "was" price.
- **Commitment ladder.** Offer a small first step (text a photo, ask a question) alongside the quote form, for visitors who are not ready.
- **Peak-end and goal gradient.** Make one moment memorable (the scroll story, the before/after) and the ending clear (acknowledgement, next step). Show progress in multi-step forms.
- **Reciprocity (light touch):** useful guidance ("what to expect", "how to prepare your car") before asking for anything.

## Use with caution (weak or contested evidence)

- **Choice overload:** large replication efforts and meta-analyses show the effect is small and inconsistent. Do not rely on it; still prefer a short, well-labelled set of services, because clarity (not a magic number) is the point.
- **"Rule of 3 pricing tiers", decoy pricing, urgency timers:** not proven for this audience and the last two risk dishonesty. Do not use decoys or timers.
- Anything described as "psychological hack" without a source: treat as unproven.

## Process

1. State the visitor, their goal and their top worry for the page.
2. Walk the 5-step visit above on a rendered phone viewport (390 px), then desktop (1280 px).
3. For each step note: what answers the question, what is missing, what adds effort.
4. Propose changes as hypotheses with the evidence quality (strong / modest / weak) and how you would check them (`task-based-usability-testing`, first-click test).
5. Run `honest-persuasion-guardrails` and `ai-slop-removal` on the result.

## Boundaries

No lead scoring, no revenue predictions, no automated campaigns, no AI chat or AI-written customer messages, no online payments (fixed boundaries in `.claude/skills/README.md`). Do not claim a conversion lift without measured data.

## 7-point page audit (adapted from the `cro` skill in coreyhaines31/marketingskills, MIT, Copyright 2025 Corey Haines; read, not installed)

Check each on the rendered page: value proposition, headline, call to action, visual hierarchy, trust and proof, objections answered, friction. Phone-first check: in the first phone screen, the promise, one proof point and a primary action (call, text or quote) are visible without scrolling. Output: quick wins, higher-impact changes, things to test.

## More evidence caveats (from the research read for this skill)

- Ego depletion / "decision fatigue as a depleting willpower resource" failed large replications (Hagger et al. 2016 reported an effect near zero). Do not justify short forms with it; justify them with usability (less effort, fewer errors).
- "Losses hurt about twice as much as gains" is repeated without a source in many marketing packs; treat it as a hypothesis.
- Do not port: scarcity or limited-time claims, opt-out defaults that cost money, decoy tiers, showing a higher price first to anchor, waitlist exclusivity, abandoned-progress nudges, habit-forming engagement loops.
- Safe to apply (with real content): social proof, reciprocity (useful free guidance), authority and legitimacy cues, similarity, peak-end, the pratfall effect (honest limits build trust), small honest commitments, Fogg's B=MAP.

## Sources and licences

Fogg Behavior Model (cited: B. J. Fogg, "A Behavior Model for Persuasive Design", 2009; paraphrased). Cialdini's principles (paraphrased). Laws of UX (lawsofux.com) is CC BY-NC-ND 4.0: used as a read-only reference, wording here is our own. No third-party pack is installed (marketingskills, wondelai/skills and others were reviewed and rejected for install: many install routes, AI email/SMS/popup tooling that conflicts with our boundaries, unsourced effect claims).
