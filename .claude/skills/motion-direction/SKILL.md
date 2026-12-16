---
name: motion-direction
description: Choose and direct motion for a premium public page (hero entrance, reveals, parallax, pinned storytelling) without hurting warmth, honesty, speed or accessibility. Use before adding any animation, and when deciding which technique fits.
---

# motion-direction

Purpose: make a small-business site feel cinematic and premium with restraint. Cinematic means one well-staged moment and a calm page around it, not movement everywhere.

## Choose the technique (cheapest first)

1. **CSS only**: transitions, `@keyframes`, and `animation-timeline: view()` / `scroll()` inside `@supports (animation-timeline: view())`. Off the main thread, no JavaScript, content visible by default. Use for reveals, parallax depth, a hero entrance, a soft glint.
2. **Motion (MIT, `motion`)**: staged hero sequences, text reveals, layout transitions that CSS cannot sequence. Import only the small functions needed.
3. **GSAP + ScrollTrigger (free "no charge" licence, NOT open source)**: only when a pinned sequence or scrubbed timeline cannot be done by 1 or 2, and only with the owner's knowledge of the licence. Never pin on phones; stack or shorten sections instead.
4. **Lenis / smooth scroll**: optional, see `smooth-scroll-a11y`. Skip when CSS can do the job.
5. **Scroll-scrubbed media**: see `scroll-scrubbed-media`. Real footage or photos only.

## Direction rules

- One signature moment per page (for example the home hero entrance or one scrubbed wash sequence). Everything else stays quiet: no fade-up on every section, no hover effect on every card.
- Motion explains or delights once, then gets out of the way. Play once; never loop attention-grabbing motion near forms or the quote flow.
- Warm and honest for families: soft easing, 300-600 ms, no flashing, no sudden full-screen takeovers, no motion that hides or delays a call, text or quote button.
- Content is complete and readable with no JavaScript, with reduced motion, and on slow connections. Inactive story text is animated, never hidden with `hidden`, `inert` or `display:none`.
- The page works as a static composition first: one `h1`, working links, real photos. Motion is an enhancement layered on top.
- Phones get fewer layers and lighter motion (the project already disables `hero-settle` under 640px). Hover effects only behind `(hover: hover) and (pointer: fine)`.
- Reuse the existing system (`src/styles.css` motion section, `src/components/site/motion.tsx`: `Reveal`, `HeroSettle`, `--motion-*`, `--ease-out`, reduced-motion block). Do not add a second motion system.
- Imagery: no AI-generated footage or stills presented as Bob's work (see `creative-quality`). Decorative only, labelled.

## Before building

State the one moment, the technique, the reduced-motion result, the no-JS result, and the weight added. After building run `motion-performance-budget` and `premium-polish-review`.
