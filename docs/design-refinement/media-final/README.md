# Media screenshots (LOCAL TESTS, synthetic fixtures)

These are local test captures, not real work photos and not a deployed site. Each was taken with headless Chromium
against a throwaway build of a scratch copy of the repository, outside the committed tree, using generated coloured
test images with their pixel size printed on them (portrait 3:4, landscape 4:3, square, 4:1 panorama, a 225x300 tiny
photo, and more). Nothing here shows Bob's vehicles or customers.

| File                                           | What it shows                                                                                                                                                                                                                                                     |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `our-work-full-gallery-390.jpg`, `-1440.jpg`   | Our Work with 14 gallery entries: 12 shown, the 13th withheld by the cap, one more left out because it is still being prepared. Portrait and landscape tiles keep their shape; the panorama and the tiny photo sit in a plain stone frame (tiny is not enlarged). |
| `our-work-10-photos-390.jpg`, `-1440.jpg`      | Ten photos, under the cap.                                                                                                                                                                                                                                        |
| `home-gallery-390.jpg`, `-1440.jpg`            | The homepage workmanship strip (three featured fixtures).                                                                                                                                                                                                         |
| `manager-website-clean-390.jpg`, `-1440.jpg`   | Manager > My website with nothing to act on: only the "10 of 12 photos" line.                                                                                                                                                                                     |
| `manager-website-notices-390.jpg`, `-1440.jpg` | Same page with fixtures that trigger the actionable lines (rejected video and photo, too-small homepage and About photos, gallery over 12, a photo still being prepared).                                                                                         |

Notes: the real repository's early work photos are 225 to 372 px wide, so the real demo shows a "too small" line for the
About photo; the clean capture swaps in a large fixture for that spot. Mobile captures are full-page, so the fixed
bottom bars appear mid-image. Video behaviour was checked separately with `e2e/video-no-preload.cjs`.
