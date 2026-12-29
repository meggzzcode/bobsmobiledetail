import type { HelpCategory } from "./help-types";

/**
 * Help & Support wording for Bob's Manager. Every step below describes a button or screen that exists in the app;
 * a test checks the quoted button names against the source. The app never sends a message to anyone by itself, and
 * Help says so wherever it matters. There is no support phone, email or promised response time: for set-up problems
 * the app already says "ask your website helper", and Help uses the same words.
 */
export const HELP_CATEGORIES: HelpCategory[] = [
  {
    id: "customers",
    title: "Customers & prices",
    blurb: "New inquiries, your price, follow-ups",
    icon: "users",
    topics: [
      {
        id: "find-new",
        q: "Where do I see new inquiries?",
        body: [
          "On Home, the “New requests” number says how many are waiting. Tap it to see them. You can also open Inquiries at the bottom of the screen and choose “New”.",
        ],
        links: [{ label: "Open new inquiries", to: "inquiries" }],
        keywords: "request website lead",
      },
      {
        id: "contact",
        q: "How do I contact a customer?",
        body: [
          "Open the customer and tap Text, Call or Email. The one they prefer is highlighted. These buttons only open your phone’s Phone, Messages or Mail app. The app never sends anything itself, so you write and send the message yourself.",
        ],
        keywords: "phone text email message call",
      },
      {
        id: "estimate-vs-price",
        q: "What is the website estimate, and is it my price?",
        body: [
          "The “Website estimate” is what the customer saw on the website. It never changes. Your own price is separate, and it is the one you tell the customer.",
        ],
        keywords: "quote estimate final price booking",
      },
      {
        id: "prepare-quote",
        q: "How do I set my price and send it?",
        steps: [
          "Open the customer and tap “Prepare price”.",
          "Type “Your total price, in dollars”. You can break it down if you like, but you do not have to.",
          "Tap “Save price”. A message for the customer appears below.",
          "Change the words if you want, then tap “Open text message” or “Open email”. “Copy message” also works.",
          "After you really have sent it, come back and tap “I gave the customer this price”.",
        ],
        note: "Opening your messages does not record anything. The app only knows you gave a price once you tap “I gave the customer this price”.",
        keywords: "price message template copy",
      },
      {
        id: "status",
        q: "How do I mark that I contacted someone?",
        body: [
          "Contacted is never set automatically. Open the customer, tap “Change status” and choose it. “Price given” is set for you after you tap “I gave the customer this price”.",
        ],
        keywords: "status contacted closed reopen",
      },
      {
        id: "follow-up",
        q: "How do I set a follow-up reminder?",
        steps: [
          "Open the customer and open “Notes and more”.",
          "Under “Follow-up”, tap “Add follow-up” and pick a date. It saves right away.",
        ],
        body: [
          "On that day it is counted on Home under “Follow up”. It is only a reminder for you. Nothing is sent to anyone.",
          "While a customer’s status is “Appointment agreed”, their reminder is hidden. The date is kept.",
        ],
        links: [{ label: "Open Home", to: "home" }],
        keywords: "reminder due later call back",
      },
      {
        id: "past-info",
        q: "How do I find a past customer or what I wrote about them?",
        body: [
          "On Home, use “Find a customer”. In Inquiries, use “Search customers”. On a customer’s page, “Possible returning customer” shows earlier records that may be the same person, and your private notes are kept under “Notes and more”.",
        ],
        links: [{ label: "Open Inquiries", to: "inquiries" }],
        keywords: "search history returning repeat notes",
      },
      {
        id: "add-customer",
        q: "A customer called me. How do I add them?",
        body: [
          "On Home tap “Add”, then “Customer” (or tap “Add” in Inquiries), fill in the details and tap “Save customer”.",
        ],
        links: [{ label: "Add a customer", to: "inquiries-new" }],
        keywords: "phone in person walk-in new",
      },
    ],
  },
  {
    id: "appointments",
    title: "Appointments & scheduling",
    blurb: "Book, change, cancel and finish jobs",
    icon: "calendar",
    topics: [
      {
        id: "arrange",
        q: "How do I book an appointment for an inquiry?",
        steps: [
          "Open the customer and tap “Arrange appointment”.",
          "The date they asked for is already filled in. If you change it, tap “Use this date” to put it back.",
          "Check the time, service and place, then tap “Save appointment”.",
        ],
        note: "The date a customer asks for is only a request. It becomes an appointment once you save it. The app does not tell the customer, so call or text them.",
        keywords: "book schedule confirm",
      },
      {
        id: "add-direct",
        q: "How do I add work from a phone call or in person?",
        steps: [
          "On Schedule tap “Add appointment” (on Home tap “Add”, then “Appointment”).",
          "Choose who it is for, or choose “New customer” and enter a name and phone.",
          "Fill in the vehicle and service, the date and time, and where. If the time overlaps another job, the form names it and offers the next free time. Then tap “Save appointment”.",
        ],
        links: [{ label: "Open Schedule", to: "schedule" }],
        keywords: "walk-in manual text",
      },
      {
        id: "view",
        q: "How do I see what is coming up?",
        body: [
          "Schedule shows Today or the whole week. Use the arrows to move between weeks, and tap “Back to today” to return. Tap “View appointment” on a card for the details. Home also lists today’s work.",
        ],
        links: [{ label: "Open Schedule", to: "schedule" }],
        keywords: "calendar week today day",
      },
      {
        id: "change",
        q: "How do I change or move an appointment?",
        steps: [
          "Tap “View appointment”, then “Change or reschedule”.",
          "Update the details and tap “Save changes”.",
        ],
        note: "The customer is not told. Call or text them about the change.",
        keywords: "reschedule edit time date",
      },
      {
        id: "cancel",
        q: "How do I cancel an appointment?",
        steps: [
          "Tap “View appointment”, then “Cancel appointment”.",
          "Tap “Yes, cancel it”. If you tapped by mistake, use “Undo: put it back” right afterwards.",
        ],
        note: "The customer’s record stays. They are not told, so let them know yourself.",
        keywords: "delete remove undo",
      },
      {
        id: "complete",
        q: "How do I finish a job and record what I was paid?",
        steps: [
          "After the job starts, tap “Complete job” on the appointment.",
          "Enter “Amount charged, in dollars”. Leave it empty if you do not know yet. Empty never means zero dollars.",
          "Tap “Save job”.",
        ],
        note: "An agreed price is not counted as money earned until you complete the job and record what you charged.",
        keywords: "paid revenue charged done finish",
      },
      {
        id: "again",
        q: "A past customer wants another appointment. What do I do?",
        body: [
          "Find them (Home “Find a customer” or Inquiries), open their record and tap “Arrange another appointment”.",
        ],
        keywords: "returning repeat rebook",
      },
      {
        id: "conflict",
        q: "What happens if two times overlap?",
        body: [
          "The app will not save a time that overlaps other work on your schedule, including community visits you have proposed or confirmed. It tells you what is in the way and suggests the next free time beside the time fields: tap that suggestion, or choose a different time yourself. If a save is refused for a clash, tap “Pick another time” to go back to the time. Back-to-back jobs, where one ends exactly when the next starts, are fine.",
        ],
        keywords: "double book overlap taken busy",
      },
      {
        id: "calendar",
        q: "Can I put an appointment in my phone’s calendar?",
        body: [
          "Yes. Tap “View appointment”, then “Add to my calendar”. It does not stay linked: if you change the appointment, add it again.",
        ],
        keywords: "ics reminder export",
      },
    ],
  },
  {
    id: "website",
    title: "Updating your website",
    blurb: "Prices, photos and business details",
    icon: "globe",
    topics: [
      {
        id: "open-editor",
        q: "How do I open the website editor?",
        steps: [
          "Tap “Website” at the bottom of the screen.",
          "Tap “Open my website editor”. It opens in a new tab.",
          "Sign in if asked, then choose the entry you want to change.",
        ],
        note: "If it says the editor link has not been set up, ask your website helper to finish setup.",
        links: [{ label: "Open My website", to: "website" }],
        keywords: "cms edit change pages",
      },
      {
        id: "prices",
        q: "How do I change service prices?",
        steps: [
          "In the editor, open “Services & Prices”.",
          "Open the service. Under “Prices by vehicle”, set the price for Car / Sedan, SUV / Crossover, Truck / Van and Large SUV / 3-row.",
          "Tick “I have confirmed these prices” when they are right, then save.",
        ],
        note: "Until “I have confirmed these prices” is ticked, customers see “Ask for a price” instead of any price. A price you leave empty is never shown as zero dollars.",
        links: [{ label: "See the website’s prices", to: "website" }],
        keywords: "cost vehicle sedan suv truck confirm",
      },
      {
        id: "starting-at",
        q: "Where does “Starting at” come from?",
        body: [
          "It is worked out for you: the lowest price among the vehicles you priced for that service. You never type it. Vehicles you left unpriced or marked “Not offered” are skipped. “My website” has a list where you can check each one.",
        ],
        links: [{ label: "Open My website", to: "website" }],
        keywords: "lowest from price display",
      },
      {
        id: "extras-travel",
        q: "How do I handle extras and travel charges?",
        body: [
          "Extras are in “Optional Extras”. Turn on “Offer this extra”, set its price, and under “Offered with these services” type the service names exactly as they are written in “Services & Prices”. If you rename a service later, check the extras that mention it.",
          "Travel is in “Travel Charges”. Choose one under “Travel policy (choose ONE)”: confirm with each customer, included, one flat fee, a fee by ZIP code, or a fee by mileage.",
        ],
        keywords: "add-on upgrade fee mileage zip",
      },
      {
        id: "business-offers",
        q: "How do I change my phone number, hours or a special offer?",
        body: [
          "Phone, email, hours and service areas are in “Business Information”. Offers are in “Special Offers”: add an announcement, tick “Show on website”, and set “Hide after” if it should end on a date.",
        ],
        keywords: "hours announcement promo discount contact",
      },
      {
        id: "photos",
        q: "How do I upload or replace a photo?",
        body: [
          "Your logo and the big pictures on the website are under “Photos & Logo”. Work photos are under “Gallery photos”, and pairs are under “Before & after photos”. Choose a new image in the same spot to replace the old one. iPhone photos are fine.",
        ],
        links: [{ label: "Open My website", to: "website" }],
        keywords: "picture logo upload heic image replace",
      },
      {
        id: "gallery-limits",
        q: "How many photos can I show?",
        body: [
          "Up to 12 in the gallery. Each before and after pair counts as 2. Up to 3 can lead the homepage row and up to 2 can have a short video. Extra photos are not deleted, they just do not show. “My website” tells you how many of the 12 you are using.",
        ],
        keywords: "limit twelve video homepage",
      },
      {
        id: "photo-problem",
        q: "A photo will not show. What now?",
        body: [
          "Open “My website”. If something needs your attention, a box called “Photos that need attention” explains it, for example that a photo is too small for a large spot. Choose a different photo and save again. A new photo can take a little while before it appears. A photo that is too small never replaces the one already showing.",
        ],
        links: [{ label: "Open My website", to: "website" }],
        keywords: "too small missing wrong rejected video",
      },
      {
        id: "check-live",
        q: "How do I check my change reached the website?",
        steps: [
          "After you save in the editor, your website is rebuilt before the public page shows the change. The app cannot tell you when that has finished.",
          "On “My website” tap “View my website” (it opens in a new tab) and look for your change. Refresh the page if it still shows the old version.",
        ],
        note: "The app does not show when a change has gone live, so looking at the website is the check. If it is still missing after an hour, ask your website helper.",
        links: [{ label: "Open My website", to: "website" }],
        keywords: "published live not showing updated",
      },
      {
        id: "stale-draft",
        q: "How do I avoid editing an old copy?",
        body: [
          "Use one editor tab at a time. Reload the editor before you start changing things, and close it when you finish rather than leaving it open for days. A tab left open can hold an old copy that overwrites newer changes when you save.",
          "If a page in the editor will not open, “My website” has a short list of steps called “If a page in the editor will not open”. It removes only your unsaved draft in that browser. Everything already saved stays.",
        ],
        links: [{ label: "Open My website", to: "website" }],
        keywords: "old draft reload tab overwritten",
      },
    ],
  },
  {
    id: "growth",
    title: "Growing your business",
    blurb: "Partners, community visits, flyers and reviews",
    icon: "growth",
    topics: [
      {
        id: "growth-manual",
        q: "What does the app do for me, and what do I do myself?",
        body: [
          "Everything in Grow My Business is prepared by the app and sent by you. Nothing is sent to partners, residents or customers automatically. You copy a message, then send it from your own phone.",
        ],
        links: [{ label: "Open Grow My Business", to: "growth" }],
        keywords: "automatic manual send",
      },
      {
        id: "opportunities",
        q: "What are customer opportunities?",
        body: [
          "Open Grow My Business, then “Customer opportunities”. It lists people and businesses that already know you, each with one plain reason to get in touch, such as a past customer who has not booked in a while or a price you gave that is still waiting. The app only suggests; nothing is sent to anyone.",
          "Use the buttons under the list, such as “Prices given” or “Maintenance”, to look at one kind at a time.",
        ],
        links: [{ label: "Open Grow My Business", to: "growth" }],
        keywords: "past customer returning follow up quote maintenance suggestion",
      },
      {
        id: "opportunity-actions",
        q: "What do I do with a customer opportunity?",
        steps: [
          "Tap “Text” or “Call”, or “View customer” to read the reason and your own notes first. These only open your phone’s own apps. They do not record anything.",
          "After you really have been in touch, open the customer and tap “Mark as reached out”, then confirm.",
          "Not now? Tap “Remind me later” and choose a day. Not interested? Tap “Dismiss”.",
          "To book them, tap “Arrange appointment”. It opens the usual appointment form with the customer and vehicle filled in. Nothing is booked until you save it, and no old price is carried over.",
        ],
        note: "A customer who asks not to hear from you can be set with “Do not suggest promotional contact”. They stop appearing in this list only. Their record, schedule and history stay as they are.",
        links: [{ label: "Open Grow My Business", to: "growth" }],
        keywords: "reached out snooze dismiss remind restriction",
      },
      {
        id: "opportunity-settings",
        q: "How do I change when opportunities appear?",
        steps: [
          "Open “Customer opportunities”, then tap “Change when opportunities appear”.",
          "Pick how many days to wait for each kind, or turn a kind off.",
          "Tap “Restore defaults” to go back to the usual choices.",
        ],
        note: "These choices only decide when something shows up on your list. They never send anything.",
        links: [{ label: "Open Grow My Business", to: "growth" }],
        keywords: "days settings turn off defaults",
      },
      {
        id: "find-partners",
        q: "How do I find places to partner with?",
        steps: [
          "Open Grow My Business, then “Find new partners”.",
          "Open a researched place and its “Details, message and save”. They were found from public information. Nobody there has been contacted.",
          "Tap “Save to My partnerships” to keep it. Use “Add partner” for one you found yourself.",
        ],
        links: [{ label: "Find new partners", to: "growth-find" }],
        keywords: "prospect apartment hoa business research",
      },
      {
        id: "manage-partner",
        q: "How do I keep track of a partnership?",
        body: [
          "Open it from “My partnerships”. “What to do next” suggests the next step. Under “Private notes and settings” you can set the stage, add notes and set a follow-up date.",
        ],
        links: [{ label: "My partnerships", to: "growth-partnerships" }],
        keywords: "stage notes conversation follow up",
      },
      {
        id: "community-page",
        q: "How do I set up a page for a community?",
        steps: [
          "Open the partnership, then “Use community visits with this partner”.",
          "Enter the name residents will see and tap “Turn on community visits”.",
          "Fill in “Community details” and “Your community service”, and save each.",
        ],
        note: "Never put gate codes under “Arrival and parking (public)”. Everyone can see that.",
        links: [{ label: "My partnerships", to: "growth-partnerships" }],
        keywords: "resident public page parking",
      },
      {
        id: "propose-visit",
        q: "How do I propose a visit?",
        steps: [
          "On the partnership, tap “Arrange a visit”.",
          "Choose the date, hours, service, price and the “Decide by” deadline.",
          "Check the Review box, then tap “Publish proposed visit”.",
        ],
        note: "Publishing does not confirm the visit. Residents can then ask for times, and you decide later.",
        keywords: "service day schedule publish",
      },
      {
        id: "provisional",
        q: "What does “provisional” mean to a resident?",
        body: [
          "A time they request is held for them but is not booked yet. It is confirmed only when you confirm the visit. They see the “Decision by” time you chose.",
        ],
        keywords: "request held waiting",
      },
      {
        id: "confirm-visit",
        q: "How do I confirm or call off a visit?",
        steps: [
          "Open the visit. Under “Your decision”, tap “Confirm visit” or “Close without confirming”.",
          "To confirm, at least one time must have been requested.",
        ],
        note: "Confirming accepts every request. You cannot turn down one person and keep the rest. If you do nothing, the visit closes itself at the deadline. After either choice, use “Tell people” to copy a message and call or text each person yourself. Nobody is told automatically.",
        keywords: "decline deadline cancel residents",
      },
      {
        id: "promote",
        q: "How do I make flyers, QR codes and links?",
        body: [
          "Open Grow My Business, then “Promote your business”. The tools are grouped by purpose. For a community visit, link, QR code or flyer, choose the partnership first: everything shown then comes from that partnership. “Request a review” and “Encourage referrals” need no partnership. Copy or share them yourself.",
          "While your public website address is not final, the app shows a preview link. QR codes, printing and downloading stay off until the real address is in place, so a printed code can never point to a link that does not work.",
        ],
        links: [{ label: "Promote your business", to: "growth-promote" }],
        keywords: "qr flyer print share link",
      },
      {
        id: "reviews",
        q: "How do I ask for a review or a referral?",
        body: [
          "“Text receipt” after a job sends the customer their visit page. It has a Google review button once your review link is set up.",
          "“Request a review” has a short message with blanks for the customer’s name and your review link, marked “Fill in before you send”. Add them, then send it yourself. Ask once, a day or two after the job, and never offer anything in return.",
          "The referral message is a thank-you you can send to any happy customer.",
        ],
        links: [{ label: "Reviews and referrals", to: "growth-promote" }],
        keywords: "google review referral thank you",
      },
      {
        id: "due-for-text",
        q: "Who should I text to come back, and what is the friend discount?",
        body: [
          "“Due for a text” on Home lists past customers with nothing booked: once at 90 days and a last time at 180. Tapping “Text” opens your messages and counts it. If you did not send it, tap “Undo”. “Don't text” removes someone, for example when they reply STOP.",
          "When a friend discount is waiting, a box appears on the customer and when you complete the job. You choose whether to take it off the price.",
        ],
        keywords: "follow up return discount friend stop",
      },
    ],
  },
  {
    id: "phone",
    title: "Using the app on your phone",
    blurb: "Install, notifications, sign out",
    icon: "phone",
    topics: [
      {
        id: "install",
        q: "How do I put the app on my iPhone?",
        steps: [
          "Open this page in Safari.",
          "Tap the Share button, then “Add to Home Screen”.",
          "Next time, open it from the icon on your Home Screen.",
        ],
        note: "On Android, open it in Chrome, tap the menu, then “Install app”.",
        links: [{ label: "Phone and sign-in", to: "more-settings" }],
        keywords: "iphone android home screen icon app",
      },
      {
        id: "notifications",
        q: "How do I turn notifications on or off?",
        body: [
          "Tap the gear at the top, then Notifications. Tap “Turn on notifications” or “Turn off on this phone”. On an iPhone, add the app to your Home Screen first and open it from there.",
          "Notifications only work once they have been set up for your business. If the page says it cannot turn them on, they are not set up yet. Your inquiries are still saved and waiting under New.",
        ],
        links: [{ label: "Notifications", to: "more-notifications" }],
        keywords: "alerts push bell",
      },
      {
        id: "notification-meaning",
        q: "What does a notification mean?",
        body: [
          "When they are set up, there is one kind: a new customer inquiry from the website. It says “A new customer inquiry is waiting.” Tap it to open your New inquiries. It never shows a customer’s name or number on the lock screen. It does not alert you about visits, appointments or follow-ups, so check Home each day.",
        ],
        keywords: "alert new request lock screen",
      },
      {
        id: "sign-out",
        q: "How do I sign out?",
        body: ["Tap the gear at the top, then “Phone and sign-in”, and tap “Sign out”."],
        links: [{ label: "Phone and sign-in", to: "more-settings" }],
        keywords: "log out leave shared phone",
      },
      {
        id: "phone-actions",
        q: "What do the Call, Text, calendar and directions buttons do?",
        body: [
          "They open your phone’s own apps: Phone, Messages, Mail, Calendar (as a file you add) and Apple Maps for directions. The business app only hands the details over. You finish the call or message there.",
        ],
        keywords: "call text map directions",
      },
    ],
  },
  {
    id: "trouble",
    title: "Something isn’t working",
    blurb: "What to try first",
    icon: "fix",
    topics: [
      {
        id: "not-saved",
        q: "It says my change was not saved",
        body: [
          "Check that you are online, then try again. The app only shows it as done after it has been saved. Nothing is created twice by trying again. If it keeps happening, reload the page and sign in again.",
        ],
        keywords: "save error connection unavailable failed",
      },
      {
        id: "cannot-load",
        q: "A list or page will not load",
        body: [
          "Check your connection and tap “Try again”. Your inquiries are stored safely online, so nothing is lost. If you see the offline message, wait until you have a signal.",
        ],
        links: [{ label: "Check System health", to: "more-health" }],
        keywords: "offline loading error slow",
      },
      {
        id: "signed-out",
        q: "I can’t sign in, or it says my sign-in has ended",
        body: [
          "Tap “Sign in again”, or reload the page. If asked for an access key, check it and try again. After too many wrong tries you need to wait 15 minutes. If it still fails, ask your website helper.",
        ],
        links: [{ label: "Check System health", to: "more-health" }],
        keywords: "login password key expired",
      },
      {
        id: "website-not-changed",
        q: "My website changes are not appearing",
        steps: [
          "Make sure you tapped save in the editor.",
          "Open “View my website” (it opens in a new tab) and refresh the page.",
          "Check it is the right entry: prices need “I have confirmed these prices” ticked first.",
          "If it is still the old version after an hour, ask your website helper.",
        ],
        links: [{ label: "Open My website", to: "website" }],
        keywords: "update live old version stuck",
      },
      {
        id: "editor-wont-open",
        q: "The editor page will not open",
        body: [
          "An old unsaved draft in your browser can stop a page from opening. Open “My website” and use “If a page in the editor will not open”. Following those steps removes only the unsaved draft. If it still will not open, ask your website helper.",
        ],
        links: [{ label: "Open My website", to: "website" }],
        keywords: "blank stuck draft discard reset",
      },
      {
        id: "photo-not-publishing",
        q: "My photo is not publishing",
        body: [
          "Open “My website” and look for the box “Photos that need attention”. It says what is wrong and what to choose instead. If it says a new photo is still being prepared, give it a few minutes.",
        ],
        links: [{ label: "Open My website", to: "website" }],
        keywords: "image upload picture missing",
      },
      {
        id: "no-notification",
        q: "A notification did not arrive",
        body: [
          "Notifications are one extra, not the only way to find inquiries. Every inquiry is saved first and shows as New on Home and in Inquiries, so open the app to see it. To check the setup, see More, then Notifications, and “System health”, which shows “Phone notifications” as set up or not.",
        ],
        links: [
          { label: "Notifications", to: "more-notifications" },
          { label: "System health", to: "more-health" },
        ],
        keywords: "alert missing push",
      },
      {
        id: "health",
        q: "How do I check that everything is working?",
        body: [
          "Tap the gear at the top, then “System health” and tap “Check again”. It shows whether your inquiry system is working and says what to do about anything marked as needing attention. It never shows passwords or keys.",
        ],
        links: [{ label: "Open System health", to: "more-health" }],
        keywords: "status check problem",
      },
      {
        id: "no-requests",
        q: "Customers say they sent a request, but I don't see it",
        steps: [
          "Tap the gear at the top, then “System health”, and tap “Check again”.",
          "If anything says it needs attention, follow what it says.",
          "Search Inquiries for the reference the customer was shown (it starts with Q-).",
        ],
        body: [
          "If the reference is not there, nothing was received. Call or text the customer back and add them with “Add”.",
        ],
        note: "If System health says online requests are off or the system is not working, ask your website helper. Until it is fixed, customers can still call or text you.",
        links: [{ label: "Open System health", to: "more-health" }],
        keywords: "missing lost not received form broken",
      },
      {
        id: "cant-sign-in",
        q: "I can't open the Manager or I'm signed out",
        body: [
          "Sign in again with the same email you used before, and make sure the phone has a connection. Customer details are never saved on the phone, so they show again after you sign in.",
        ],
        note: "If it still refuses you, ask your website helper to check that your email is the one allowed to sign in.",
        keywords: "login locked out access signed out",
      },
      {
        id: "who-to-ask",
        q: "Who do I ask when something stays broken?",
        body: [
          "Your website helper. Keep your domain and accounts in your own name, with auto-renew on, so nothing lapses. Customers can always call or text you directly from the website.",
        ],
        keywords: "support help contact developer",
      },
    ],
  },
];
