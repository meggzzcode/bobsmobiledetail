# Editing the website (Pages CMS)

1. Go to https://app.pagescms.org and sign in with the GitHub account that owns the site.
2. Open the site's repository. You'll see four main areas:
   - **Photos & Logo** — logo, homepage/about/partnership photos, gallery photos, before & after pairs.
   - **Services & Prices** — add, edit, hide or reorder services; choose "Request a quote", "Starting at…" or "Fixed price".
   - **Business Information** — phone, email, introduction, hours, service areas, social links, rating, FAQ.
   - **Special Offers** — an announcement bar with an optional end date.
3. Click **Save**. The live site updates in about a minute.

Tips

- Uploaded photos go to the Media library automatically; no code changes are needed.
- Landscape or portrait photos both work — the site crops them neatly.
- Before & after: only shown when both photos are present. Use the same vehicle and angle.
- Hiding a service removes it everywhere, including the quote form.
- Turn off "Sample photo" only for your own real work photos.

## Quote form wording

**Quote Form & Appointment Wording** edits the text under the contact fields, the preferred time windows (customer preferences only — not opening hours or available slots), the appointment notice and the confirmation messages. Quote requests go to the email set in **Business Information**.

## Safety switches

- **Prices confirmed** (Services): prices stay hidden everywhere until you turn this on, even if prices are typed in.
- **Approved photos** (`media.json`): an uploaded photo shows on the live site only after its path is listed as approved. Don't approve photos with license plates, house numbers or people you haven't asked.
- **Permanent ID** (Services) is created automatically, read-only, and never changes when you rename a service.
- **Phone:** one field, any US format; the site formats it and uses it for Call/Text.
- **Adding a photo:** 1) upload it where it's used (gallery, logo, homepage); 2) add it under _Approved photos_ only if you have permission and no plate/house number/face is visible. The private demo ignores step 2; the live site needs it.
- Quote requests are saved in the private Business Manager inbox (not emailed) once launched.
- **Partnerships page:** the "Call or email Bob" block (Pages CMS: Partnerships > Direct contact) and the "form is optional" note are editable text. The Call and Email buttons use the business phone and email from Business details; do not add claims you cannot back up.
