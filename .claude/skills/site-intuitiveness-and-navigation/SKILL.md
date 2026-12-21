---
name: site-intuitiveness-and-navigation
description: Check that a visitor can predict where things are and what will happen: navigation labels, page order, information scent, first-click, mobile thumb reach, forms and expectations set before each click. Use for any change to navigation, page structure, headings, links, buttons or the quote journey.
---

# site-intuitiveness-and-navigation

Sources are public heuristics (Nielsen's 10 usability heuristics, Jakob's law, information scent from NN/g, thumb-zone and mobile form guidance from Baymard/NN/g), applied by judgement. Nothing here is installed or measured by a tool; verify on the rendered page with `task-based-usability-testing`.

## Expectations a mobile-detailing visitor brings

They expect, within one or two taps: what services exist, what it costs roughly, where Bob works, how it works (does he come to me?), reviews/photos, a phone number, and a way to ask. They expect the logo to go Home, the phone to dial, the top-right to hold the menu on a phone, and a quote form to be short. Match those expectations; do not make them learn a new pattern.

## Rules

- **Labels say what is behind them.** Use the visitor's words ("Services", "Our work", "About & areas", "Get a quote"), not brand-speak. One label, one meaning, the same everywhere.
- **Information scent.** A link's text must predict its destination ("Compare all services", not "Learn more"). Headings summarise what follows. Avoid "Click here" and bare "Details" (add a visually hidden service name).
- **One primary action per screen,** visually dominant, repeated at natural decision points (hero, after services, after proof, end). Secondary actions are quieter.
- **First-click test.** For each key task ("find the price of an interior detail", "see if Bob covers Dallas, GA", "ask for a quote"), the first tap from Home must be correct for most visitors. Check with the rendered page, not the code.
- **Predictable structure.** Header, content, footer in the usual places; the same call to action style site-wide; a visible current-page state; no surprise new tabs without saying so (as the Google link does now).
- **No dead ends.** Every page ends with a next step. Error and empty states say what to do next.
- **Set expectations before the click and after it.** Buttons that start a form say so; the quote form says it is not a confirmed appointment; the acknowledgement says what Bob does next and when.
- **Mobile first.** Primary actions reachable by thumb (the call/text/quote bar does this), touch targets at least 44 px, no hover-only information, no horizontal scroll, readable at 200% text.
- **Forms:** only needed fields, visible labels, inline errors that say how to fix, correct input types (`tel`, `email`), preserved input on error, no CAPTCHAs that block, a progress cue if more than one step.
- **Consistency and standards:** the same word for the same thing (quote vs estimate vs request), prices shown only when confirmed, status vocabulary consistent.
- **Page length is a cost.** Long pages are fine when each section answers the next question; cut sections that repeat an answer.

## Quick tests (run on the rendered build, phone and desktop)

1. **5-second test:** screenshot Home for 5 seconds equivalent: can an unfamiliar reader say what it is, where, and the next step? Note what they would miss.
2. **First-click:** list 5 tasks, state the correct first click, check the page offers exactly that, labelled clearly.
3. **Trunk test (any page):** where am I, what is this site, what can I do here, where can I go next?
4. **Keyboard and screen-reader order** matches visual order (`web-accessibility-review`).
5. **Expectation audit:** for each button or link, write what the visitor expects to happen, then follow it and note mismatches.

## Report format

Per finding: page, viewport, task or expectation, what happens, why it may confuse, severity, suggested fix. Say plainly that agent walkthroughs are not user testing and that real-visitor evidence (a few people trying the tasks, later real analytics the owner chooses) is stronger.

## Sources and credit

The ten usability heuristics are by Jakob Nielsen (Nielsen Norman Group), https://www.nngroup.com/articles/ten-usability-heuristics/, used here with credit as that page asks; articles are not copied. Jakob's law and information scent are used as general design heuristics, paraphrased. Laws of UX is CC BY-NC-ND 4.0: reference only. These are design heuristics, not quantitative laws: the evidence is professional consensus and usability testing, not controlled replication, so findings are hypotheses until a few real people try the tasks.
