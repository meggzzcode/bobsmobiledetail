# Final creative direction: evidence

All images and recordings here are from a **local, synthetic demo build** (fictional customers, sample imagery,
demo notice visible). Nothing was deployed, submitted or sent. They are Playwright (Chromium) renders, not a real
iPhone and not the hosted site.

- `before/` baseline build (commit `d7d6976`, ivory-dominant palette, stepped layouts), same screens and widths as
  `after/`. Full-page JPEGs, max 800 px wide (1440 and 1920 shots are downscaled).
- `after/` the same screens after the refinement.
- `before-home-sections/` Cowork's original section-by-section baseline captures (home only, 390 and 1440).

File name pattern: `<screen>_<width>.jpg`.

| Screen key           | What it is                                             | Widths                                    |
| -------------------- | ------------------------------------------------------ | ----------------------------------------- |
| `home`               | Home                                                   | 320, 375, 390, 430, 768, 1024, 1440, 1920 |
| `services`           | Services                                               | same                                      |
| `our-work`           | Our Work                                               | same                                      |
| `about`              | About & Areas                                          | same                                      |
| `partnerships`       | Partnerships                                           | same                                      |
| `quote-1`            | Request a quote, step 1 (vehicle)                      | same                                      |
| `quote-2`, `quote-3` | Request a quote, steps 2 (detail) and 3 (your details) | 390, 1440                                 |
| `quote-success`      | Quote confirmation (demo, nothing sent)                | 390, 1440                                 |
| `community-page`     | Community page (fixture community)                     | 390, 1440                                 |
| `community-visit`    | Community visit page with times and request            | 390, 1440                                 |
| `mgr-home`           | Manager Home                                           | 390, 1440                                 |
| `mgr-schedule`       | Manager Schedule                                       | 390, 1440                                 |
| `mgr-inquiries`      | Manager Inquiries list                                 | 390, 1440                                 |
| `mgr-inquiry-detail` | Manager inquiry detail                                 | 390, 1440                                 |
| `mgr-prepare-quote`  | Manager Prepare quote sheet                            | 390, 1440                                 |
| `mgr-more`           | Manager More                                           | 390, 1440                                 |
| `mgr-growth`         | Manager Growth                                         | 390, 1440                                 |
| `mgr-website`        | Manager Website                                        | 390, 1440                                 |

Note: in full-page captures of the phone Manager the fixed bottom tab bar appears once part-way down the page (an
artefact of full-page stitching, not a layout fault).

`videos/` short screen recordings (webm, synthetic demo build): `desktop-home-scroll`, `mobile-home-scroll`,
`reduced-motion-home` (`prefers-reduced-motion: reduce`), `owner-daily-workflow` (Home, inquiry, Schedule, 390 px),
`customer-quote-mobile` (three steps and confirmation, 390 px).
