---
name: smooth-scroll-a11y
description: Decide whether to use smooth-scroll (Lenis) on a public page and, if so, keep keyboard, anchors, focus and reduced-motion users safe. Use before adding any scroll smoothing or scroll-linked JavaScript.
---

# smooth-scroll-a11y

Default answer: **do not add smooth scroll.** Native scrolling is fast, accessible and what phones expect. CSS scroll-driven animation gives most of the premium feel with no scroll-jacking. Add Lenis (MIT, a few KB, wraps native scroll) only for a clear, owner-visible gain on desktop.

## If used

- `respectReducedMotion: true`; disable entirely when `prefers-reduced-motion: reduce`.
- Touch devices: keep native scroll unless tested better; never smooth-jack phone scrolling.
- `anchors: true` so in-page links and the skip link work; test `#hash` navigation and the browser Back/Forward restore (this site uses `scrollRestoration` logic in `src/router.tsx`: do not break the quote-flow step history).
- Keyboard: Tab to an off-screen element scrolls it into view and the focus ring stays visible; Space, PageUp/Down, Home/End work; nothing traps scroll.
- Sticky bars and `scroll-padding-bottom` still keep focused fields visible (site sets `scroll-padding-bottom: 5rem`).
- Call `lenis.reset()` after client-side navigation; destroy on unmount; no work in SSR/prerender (guard `window`).
- Nested scroll areas (menus, lightbox, sheets) need `data-lenis-prevent` or equivalent; test the mobile menu and gallery lightbox.
- No scroll-jacking: never override wheel speed so far it feels broken, never block native scroll on forms or the quote flow.

## Verify

Keyboard-only pass, anchor links, lightbox and menu open (scroll inside them), reduced-motion emulation (no smoothing), axe, Playwright at 390 and 1280, Safari-specific limits noted as "not tested" if WebKit is unavailable.
