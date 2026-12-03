# Owner app (PWA) and device acceptance test

Manifest scope `/manager/`; installable from the browser. Verified locally: manifest/icons served, service worker registers, offline page, no `/api` caching (Chromium, headless). **No physical phone was tested.** iOS: Web Push needs Home Screen install on a recent iOS; exact minimum UNCONFIRMED.

Owner acceptance test (on Bob's phone, after Access is set up): 1) open `<domain>/manager/` and sign in; 2) install/Add to Home Screen; 3) enable notifications; 4) submit a test quote from another device; 5) confirm a generic notification arrives and the inquiry shows as New; 6) change status, add a note, reload; 7) turn on airplane mode and confirm the offline page, no customer data shown; 8) sign out.

Branding: install name is "Business Manager" (manifest name "Bob's Mobile Detail — Business Manager"). Home-screen icons and the app header show the mascot logo only once it is approved; see "Business Manager branding" in `docs/asset-register.md` for the approve-and-regenerate steps (`scripts/make-manager-icons.py`).
