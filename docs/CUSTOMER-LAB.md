# Customer lab (synthetic)

A repeatable way to test Bob's site and Manager with pretend people before real ones. It reuses agents we already have; there is no "lab agent" and no "owner agent".

## Rules (read first)

- Everything the lab produces is **synthetic, hypothesis-grade evidence**. It never counts as real demand, satisfaction, conversion or "users liked it". Keep it separate from real feedback in every report and count.
- Read-only on the product. The lab finds problems; fixes are separate, reviewed changes.
- Runs only against the demo/staging build with fictional data. Never real customers, never real contact, no sending, no spend.
- Findings are rated Blocker, Major or Minor with the exact screen and text. Each persona states goal, first click, hesitation, whether they finished, and taps.
- Real people (the five-person test in `docs/FIVE-PERSON-TEST.md`, then Bob himself) outrank the lab every time.

## Who plays whom (no new agents)

| Side                  | Persona set                                                                                                                       | Played by (existing agent)                                                                             |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Customer, public site | Dana (parent, phone), Marcus (price-shopper), Ruth (71, cautious), Priya (property manager, desktop), Luis (referral link, photo) | `independent-ux-accessibility-reviewer`, with `marketing-psychology-reviewer` for trust and persuasion |
| Owner, Manager        | Bob in the van (90 seconds), Bob planning Sunday, Bob on day one, Bob weighing a partnership                                      | `senior-mobile-product-designer` (read-only)                                                           |
| Growth and repeat     | Partner prospects, rebooking, review and referral asks                                                                            | `growth-lead-strategist`                                                                               |
| Judge                 | Does the whole thing hold together and are claims honest                                                                          | `final-product-quality-reviewer`                                                                       |

## How to run it

1. Build the demo (`npm run build:static`) and serve `.output/public` on a local port. One build at a time.
2. Launch the persona agents in parallel, each read-only, each writing evidence to the scratchpad.
3. Collect reports. Verify each finding in the code or a screenshot before acting on it; agents are sometimes wrong.
4. Fix verified items in small commits, rerun unit tests and the e2e suite.
5. Write what changed and what is still only hypothesis. Add real-person results separately when they exist.

## Persona cards

Customer: goal and worry in one line each, phone or desktop, patience (taps and seconds), what would make them leave.
Owner: where Bob is (van, kitchen table, first day), how much time, one thumb or two, what he must finish.

## What the lab cannot tell us

Real phones and networks, real feelings, whether anyone converts, hosted behaviour, accessibility with real assistive tech. Say so in every report.
