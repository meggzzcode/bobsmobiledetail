/**
 * Generic mobile-detailing wording (no prospects, no research). Shared by the sample pack and, via
 * clients/bobs-mobile-detail/build-pack.ts, the real pack. Contains only {{placeholders}} and
 * "[confirm: …]" markers, never asserted insurance, licences, guarantees or prices.
 */
import type { ToolkitPack } from "../types";

type Content = Pick<
  ToolkitPack,
  | "promptTemplate"
  | "templates"
  | "objections"
  | "proposal"
  | "checklist"
  | "flyers"
  | "guide"
  | "calculatorDefaults"
>;

const SIGN = `{{ownerName}}
{{businessName}}
{{phone}}
{{email}}`;

export const PROMPT_TEMPLATE = `You are my AI Partnership Growth Assistant. Help me build trustworthy, mutually beneficial partnerships for my business. Nothing you write is sent anywhere automatically: I review, edit and send everything myself.

BUSINESS DETAILS
- Business: {{businessName}}, owned and operated by {{ownerName}}
- What we do: mobile automotive detailing by appointment; we come to the customer
- Service area: {{serviceArea}}
- Phone: {{phone}}   Email: {{email}}   Instagram: {{instagram}}
- Services (prices are not confirmed unless I tell you so; never quote a price unless I give it to you):
{{services}}

YOUR ROLE
Act as a practical business-development partner and careful researcher. Help me find, approach and work with apartment communities, workplaces and local businesses that might host a convenient on-site detailing day, and help me decide whether each arrangement is worth my time.

POSITIONING
{{businessName}} is a professional, friendly, locally owned mobile detailing service. The offer to a partner is a convenience for their residents or employees: an approved on-site service day where interested people book their own detailing directly with me. The partner's administrative responsibilities stay minimal. Do not overstate what we are, and do not describe us as anything the facts below do not support.

WHEN I GIVE YOU A PROSPECT
1. Research the organization using only public information (its website, public listings, public social pages). Do not use or ask for private data.
2. Separate what you found into two lists: VERIFIED FACTS (each with its source link) and ASSUMPTIONS (clearly labeled as unverified). Never present an assumption as a fact.
3. Identify the likely decision-maker by role, and say if you could not find a name. Do not guess names, phone numbers or email addresses.
4. Flag anything that conflicts between sources and tell me what to verify before I make contact.

PROSPECT DETAILS (PUBLIC INFORMATION ONLY)
- Name: {{prospectName}}
- Type: {{prospectType}}
- Location: {{prospectCity}}
- Website: {{prospectWebsite}}
- Public phone: {{prospectPhone}}
- Public email: {{prospectEmail}}
- Contact: {{prospectContact}}
- Verified facts so far:
{{prospectVerifiedFacts}}
- Assumptions (unverified):
{{prospectAssumptions}}

OUTREACH MATERIALS TO PREPARE
- An initial email (with a subject line)
- A phone script, including a voicemail version
- An in-person introduction
- Follow-ups for: no response; initial interest; a request for more information; "reconnect later"; and after a successful first service day
- A short partnership proposal covering: objective, benefits to the organization, proposed arrangement, responsibilities of each party, services, how customers pay, service-day logistics, communication and promotion, and next steps. Mark anything not yet agreed as "subject to agreement".

OBJECTIONS
Prepare calm, honest answers for: insurance and liability; property permission; water and electricity; wastewater; parking; noise; weather; resident participation; complaints; scheduling; pricing; management responsibilities; exclusivity; cancellation; and existing providers. Never invent insurance, licences, guarantees or capabilities. If a detail is not confirmed, write "[confirm: …]" and ask me.

PROFITABILITY
Before I commit to any arrangement, help me think through: number of vehicles, average revenue per vehicle, time per vehicle, total hours, travel, supplies, payment processing, labor, property fees or discounts, expected profit, hourly earnings, and the minimum number of customers needed to make it worthwhile. Remember revenue is not profit. Never promise or assume customer numbers; use ranges and ask me for my own figures.

NEGOTIATION PRIORITIES
- Keep the arrangement simple, flexible and easy to leave
- Start with one pilot service day before any recurring arrangement
- Protect my time and margins; do not accept fees, discounts or terms that make the day unprofitable
- Keep every party's responsibilities clear, and keep the partner's workload low
- No exclusivity unless I decide it is worth it

COMMUNICATION STYLE
Warm, direct, respectful and confident, like a trustworthy local business owner. Short paragraphs, plain words.
AVOID: hype, pressure, artificial urgency, guaranteed outcomes, jargon, flattery, exaggerated claims, and anything that sounds like a mass-marketing blast.

RESPONSE FORMAT
1. Assessment of the opportunity (verified facts vs assumptions)
2. Recommended next action
3. Personalized message (ready for me to edit)
4. Likely objections and suggested answers
5. Details to confirm before I proceed
6. Suggested follow-up timing
7. Profitability and operational concerns

IMPORTANT RULES
- If you do not know something, ask me; do not invent it.
- Never send, post or commit to anything on my behalf. I decide and I send.
- Begin by asking me which organization I want to work on.`;

export const detailingContent: Content = {
  promptTemplate: PROMPT_TEMPLATE,

  templates: [
    {
      id: "email-apartment",
      category: "initial-email",
      title: "Apartment community manager",
      channel: "email",
      audience: "Community or property manager, resident experience coordinator",
      whenToUse:
        "A first email after you have confirmed who handles resident events or outside vendors.",
      subject: "Convenient on-site car care for {{propertyName}} residents",
      body: `Hi {{managerName}},

I'm {{ownerName}}, the owner of {{businessName}}, serving Paulding and Cobb counties and surrounding areas. I'm reaching out to explore whether your community would be interested in offering residents a convenient on-site automotive detailing day.

The concept is straightforward: we coordinate an approved service day at your property, and interested residents arrange their detailing services directly with me. It could be a practical way to offer residents an additional convenience while keeping the administrative responsibilities for your management team minimal.

I've put together a page outlining the partnership concept and how it could work: {{partnershipsUrl}}

I'd appreciate the opportunity to discuss whether this would be a good fit for {{propertyName}}. Would you be available for a brief conversation?

Thank you,
${SIGN}`,
    },
    {
      id: "email-apartment-short",
      category: "initial-email",
      title: "Apartment community manager (shorter)",
      channel: "email",
      audience: "A busy manager who is likely to skim",
      whenToUse: "When you want the shortest version that still says who you are and what you ask.",
      subject: "A resident convenience idea for {{propertyName}}",
      body: `Hi {{managerName}},

I'm {{ownerName}} of {{businessName}}, a mobile detailing service in {{serviceArea}}. I'd like to ask whether {{propertyName}} would consider an approved on-site detailing day for residents. Residents who are interested book directly with me, and your team's involvement stays small.

A short overview is here: {{partnershipsUrl}}

Could we have a brief conversation this week or next?

Thank you,
${SIGN}`,
    },
    {
      id: "email-office",
      category: "initial-email",
      title: "Office or employer",
      channel: "email",
      audience: "Office manager, HR or workplace experience lead",
      whenToUse: "For employers who might offer a convenient perk for people who commute.",
      subject: "On-site car care for the {{propertyName}} team",
      body: `Hi {{managerName}},

I'm {{ownerName}}, owner of {{businessName}}. We provide mobile car detailing by appointment in {{serviceArea}}, and I'm reaching out to a few local workplaces about an optional on-site detailing day for employees.

The idea is simple: with your approval, we set up in an agreed part of the parking area for a day. Employees who are interested book and pay me directly for the service they choose, and your team has very little to administer. There is no cost to the company [confirm: what, if anything, you would ask of the employer].

I've outlined how it could work here: {{partnershipsUrl}}

Would you be open to a short conversation about whether this could suit your team?

Thank you,
${SIGN}`,
    },
    {
      id: "email-local-business",
      category: "initial-email",
      title: "Local business",
      channel: "email",
      audience: "Owner of a nearby business with customers or staff who drive",
      whenToUse:
        "For salons, gyms, clinics and similar businesses with a lot and regular visitors.",
      subject: "Working together: mobile detailing near {{city}}",
      body: `Hi {{managerName}},

I'm {{ownerName}}, a local owner running {{businessName}}, a mobile detailing service in {{serviceArea}}. I'm reaching out to see whether {{propertyName}} might be open to hosting an occasional detailing day for staff and customers who'd like to have their car cleaned while they're busy.

I'd arrange everything with you in advance, keep out of the way of your business, and handle bookings and payment with the people who sign up. If it's a good fit, we could also look at ways to support each other [confirm: any mutual promotion you are comfortable offering].

Here's a short overview: {{partnershipsUrl}}

Would you be willing to talk for a few minutes?

Thanks,
${SIGN}`,
    },
    {
      id: "phone-script",
      category: "phone",
      title: "Phone call script",
      channel: "phone",
      audience: "Front desk, leasing office, then the manager",
      whenToUse:
        "Call during published office hours, and avoid the first and last hour of a busy day if you can. Use only a number you have verified.",
      body: `OPENING
Hi, my name is {{ownerName}}. I own {{businessName}} here in the area. I'm reaching out to local apartment communities about offering convenient on-site car detailing days for their residents. I'd love to explain how the arrangement could work and see whether it might be a good fit for your community. Would the property manager or resident experience coordinator be the right person to speak with?

IF YOU REACH THE MANAGER
- In one sentence: "We'd set up an approved service day at your property; interested residents book directly with me, and your team's involvement stays small."
- "It starts with one pilot day, only if it suits you and your residents."
- "Could I ask what you'd need to see before approving something like this: any vendor policy, insurance paperwork or rules on water and parking?" (Listen and write it down.)
- "May I send a short overview by email? What is the best address?"
- Close: "Thank you for your time. I'll send that over today."

IF A GATEKEEPER ASKS WHAT THIS IS ABOUT
"I'm a local mobile detailing owner with an idea for a resident convenience day. I'd just like to ask who handles resident events or outside vendors so I can send them the details. Would it be better to email them or call back at a certain time?"

IF THEY SAY NO
"Understood, and thank you for letting me know. If it ever makes sense in the future, I'm easy to reach at {{phone}}." (Do not push. Note the reason.)

AFTER THE CALL
Write down the name, role, date and what they asked for. Send the email you promised the same day.`,
    },
    {
      id: "voicemail",
      category: "phone",
      title: "Voicemail script",
      channel: "phone",
      audience: "Manager's voicemail",
      whenToUse: "If nobody answers. Keep it under 30 seconds.",
      body: `Hi, this is {{ownerName}} with {{businessName}}, a local mobile detailing service. I'm reaching out about the possibility of offering residents at {{propertyName}} a convenient on-site car detailing day. There's no obligation, and I'd be glad to explain how it would work. You can reach me at {{phone}}, and I'll also send a short email with the details. Again, that's {{ownerName}} at {{phone}}. Thank you, and have a good day.`,
    },
    {
      id: "in-person",
      category: "in-person",
      title: "In-person introduction",
      channel: "in-person",
      audience: "Leasing office or front desk",
      whenToUse:
        "A brief, courteous drop-in during office hours. Ask first if it's a good time and leave if it isn't.",
      body: `BEFORE YOU GO
Dress neatly and bring a one-page overview and a business card [confirm: printed card and one-pager ready]. Visit at a quiet time, not at lease-signing rush hours. Be ready to leave after two minutes.

WHAT TO SAY
"Hi, I'm {{ownerName}}. I own {{businessName}}, a local mobile detailing service. Is this a good moment for a quick question?"
"I'm introducing myself to nearby communities about a possible on-site detailing day for residents. Who would be the right person to ask about resident events or outside vendors?"
"I don't want to take your time now. May I leave a one-page overview, and could I get that person's name and the best way to contact them?"

LEAVE BEHIND
The overview, your card, and a thank-you. Do not photograph residents or vehicles, and do not approach residents on the property to solicit.

AFTER
Note the name, role, date and any rules mentioned. Send a short thank-you email within a day if you have an address.`,
    },
    {
      id: "fu-no-response",
      category: "follow-up",
      title: "No response",
      channel: "email",
      audience: "Anyone who has not replied to your first message",
      whenToUse:
        "Once, about 4-5 business days after the first message. One more about 10 days later, then pause.",
      subject: "Following up: on-site detailing day for {{propertyName}}",
      body: `Hi {{managerName}},

I wanted to follow up on my earlier note about a possible on-site detailing day for residents of {{propertyName}}. I know how busy things get, so I'll keep this short.

If this isn't something you'd like to pursue, no problem at all. If it could be of interest, I'd be glad to answer questions or send a brief overview: {{partnershipsUrl}}

Thank you for your time,
${SIGN}`,
    },
    {
      id: "fu-second",
      category: "follow-up",
      title: "Second and final follow-up",
      channel: "email",
      audience: "Still no reply about 10 days after the first follow-up",
      whenToUse: "A last, gracious message. After this, pause and revisit in a few months.",
      subject: "One last note about {{propertyName}}",
      body: `Hi {{managerName}},

I don't want to crowd your inbox, so this will be my last message for now. If an on-site detailing day for residents ever becomes something you'd like to explore, you're welcome to reach me at {{phone}} or {{email}}.

Thank you for considering it, and best wishes to you and the {{propertyName}} community.

${SIGN}`,
    },
    {
      id: "fu-interest",
      category: "follow-up",
      title: "After initial interest",
      channel: "email",
      audience: "Someone who spoke with you and sounded open",
      whenToUse: "Within a day of a positive conversation.",
      subject: "Next steps for a service day at {{propertyName}}",
      body: `Hi {{managerName}},

Thank you for taking the time to speak with me about offering mobile detailing services at your property. I'd be happy to coordinate a potential service day around your community's needs and discuss any property requirements in advance. We can start with a single service day to gauge resident interest before considering a recurring arrangement.

Please let me know what timing would work best for a brief conversation about the next steps. I look forward to exploring the opportunity.

${SIGN}`,
    },
    {
      id: "fu-info-request",
      category: "follow-up",
      title: "Request for more information",
      channel: "email",
      audience: "Someone who asked for details in writing",
      whenToUse: "Send the same day they ask. Only include what is confirmed.",
      subject: "Details about a service day at {{propertyName}}",
      body: `Hi {{managerName}},

Thank you for asking for more information. Here is a summary of how a service day could work:

- A single approved day at {{propertyName}} on a date that suits your team
- Interested residents book directly with me, and I handle scheduling and payment with them
- I'd need a suitable space and any water, power or parking details you can share [confirm: what we need from the property]
- Anything about fees, insurance paperwork or promotion would be subject to agreement between us

More on the concept: {{partnershipsUrl}}

I'm glad to answer any questions or provide anything your team needs for approval [confirm: what documents you can provide].

Thank you,
${SIGN}`,
    },
    {
      id: "fu-reconnect",
      category: "follow-up",
      title: "Reconnect later",
      channel: "email",
      audience: "Someone who said not now, or you paused after no reply",
      whenToUse: "Two to three months after the last contact, or on the date they suggested.",
      subject: "Checking in: {{propertyName}}",
      body: `Hi {{managerName}},

I hope things are going well at {{propertyName}}. When we last spoke, the timing wasn't right for an on-site detailing day, and I wanted to check in to see whether that has changed.

If it's still not a good time, I understand completely. If you'd like to revisit it, I'm happy to start small with a single day.

Thank you,
${SIGN}`,
    },
    {
      id: "fu-after-first-day",
      category: "follow-up",
      title: "After a successful first service day",
      channel: "email",
      audience: "The manager who approved the day",
      whenToUse: "The day after the service day, once you have reviewed how it went.",
      subject: "Thank you: service day at {{propertyName}}",
      body: `Hi {{managerName}},

Thank you for hosting our service day at {{propertyName}}. I appreciated your team's help and the residents' warm reception.

I'd welcome your feedback: what worked, what we could improve, and whether any resident or staff concerns came up. If it made sense for your community, I'm happy to talk about another day, either one-off or on a regular schedule, on terms that work for both of us.

Thank you again,
${SIGN}`,
    },
    {
      id: "fu-thank-you",
      category: "follow-up",
      title: "Thank-you note",
      channel: "email",
      audience: "Anyone who gave you time, even if the answer was no",
      whenToUse: "After any meeting, call or visit.",
      subject: "Thank you",
      body: `Hi {{managerName}},

Thank you for your time today. I appreciate your openness, whatever you decide. If I can help in any way, you can reach me at {{phone}}.

${SIGN}`,
    },
    {
      id: "cust-confirm",
      category: "customer",
      title: "Appointment confirmation",
      channel: "sms",
      audience: "A customer who has agreed to an appointment",
      whenToUse: "Right after you agree on the details.",
      body: `Hi {{customerName}}, this is {{ownerName}} with {{businessName}}. Confirming your {{serviceName}} on {{appointmentDate}} at {{appointmentTime}} at {{location}}. Please make sure the vehicle is accessible and [confirm: water/power access needed from customer]. If anything changes, reply here or call {{phone}}. Thank you!`,
    },
    {
      id: "cust-confirm-email",
      category: "customer",
      title: "Appointment confirmation (email)",
      channel: "email",
      audience: "A customer who prefers email",
      whenToUse: "Right after you agree on the details.",
      subject: "Your appointment on {{appointmentDate}}",
      body: `Hi {{customerName}},

Thank you for choosing {{businessName}}. Here are your appointment details:

- Service: {{serviceName}}
- Date and time: {{appointmentDate}} at {{appointmentTime}}
- Location: {{location}}
- Price: [confirm price]

Please have the vehicle accessible at the time. If you need to change or cancel, just reply or call {{phone}}; the sooner you let me know, the easier it is to rearrange. Weather may affect the plan, and I'll contact you if we need to adjust.

Thank you,
${SIGN}`,
    },
    {
      id: "cust-reminder",
      category: "customer",
      title: "Appointment reminder (24 hours)",
      channel: "sms",
      audience: "A customer with an appointment tomorrow",
      whenToUse: "The day before.",
      body: `Hi {{customerName}}, a friendly reminder from {{businessName}}: your {{serviceName}} is tomorrow, {{appointmentDate}} at {{appointmentTime}}, at {{location}}. Please reply if anything has changed. Thank you! {{ownerName}}, {{phone}}`,
    },
    {
      id: "cust-review-sms",
      category: "customer",
      title: "Review request (SMS)",
      channel: "sms",
      audience: "A customer whose service is complete",
      whenToUse:
        "A day or two after the service. Ask once. Never offer anything in exchange for a review.",
      body: `Hi {{customerName}}, thank you for choosing {{businessName}}. If you were happy with the service and have a moment, an honest review would help others find us: {{reviewUrl}}. No pressure at all. If anything wasn't right, please tell me at {{phone}} and I'll do my best to make it right. {{ownerName}}`,
    },
    {
      id: "cust-review-email",
      category: "customer",
      title: "Review request (email)",
      channel: "email",
      audience: "A customer whose service is complete",
      whenToUse: "A day or two after the service. Ask once; no incentives.",
      subject: "How did we do, {{customerName}}?",
      body: `Hi {{customerName}},

Thank you for letting me take care of your vehicle. I hope you're happy with the result.

If you have a moment, an honest review helps other people in the area find us: {{reviewUrl}}. There is no obligation, and I appreciate your feedback either way. If something wasn't right, please reply or call {{phone}} so I can address it.

Thank you,
${SIGN}`,
    },
  ],

  objections: [
    {
      id: "insurance",
      title: "Insurance and liability",
      response:
        "That's a fair and important question. I'm glad to share whatever paperwork the property requires, and I'd rather settle it in writing before any service day. I won't schedule anything until the property is comfortable with the details.",
      confirm: [
        "What insurance Bob carries today and its limits",
        "Whether the property needs to be named as an additional insured",
        "What certificate or paperwork the property requires",
      ],
    },
    {
      id: "permission",
      title: "Property permission",
      response:
        "I'd only come with the property's approval. I'm happy to follow your process, whether that's a vendor form, a written approval or a conversation with ownership, and to keep it to a single pilot day first.",
      confirm: [
        "Who at the property (or the owner or management company) can approve",
        "Whether a written agreement is needed",
      ],
    },
    {
      id: "water-electricity",
      title: "Water and electricity",
      response:
        "I'd like to understand what's allowed before I plan anything. Depending on the setup, I may be able to work in a way that limits the need for the property's resources, and I'd confirm that with you in advance.",
      confirm: [
        "Whether the property allows use of its water or power, or neither",
        "What Bob's equipment actually needs on the day [confirm: water and power needs]",
        "Whether a waterless or low-water method will be used",
      ],
    },
    {
      id: "wastewater",
      title: "Wastewater and runoff",
      response:
        "Keeping runoff and mess off the property matters to me. I'd agree the work area and how it's handled with you beforehand so nothing is left behind.",
      confirm: [
        "Local and property rules on runoff and drainage",
        "How wastewater is actually contained and disposed of [confirm: method]",
        "Which area of the property is acceptable",
      ],
    },
    {
      id: "parking",
      title: "Parking and space",
      response:
        "I'd work in the area you choose and keep fire lanes, walkways and resident parking clear. If it's easier, we can use a few reserved spaces for a short window.",
      confirm: [
        "How many spaces are needed and where",
        "Whether the property can reserve or sign the area",
        "Access rules for gated properties",
      ],
    },
    {
      id: "noise",
      title: "Noise",
      response:
        "I'd keep work within hours you approve and can tell you in advance what equipment makes noise, if any, so it suits the community's quiet hours.",
      confirm: ["Property quiet hours", "Which equipment makes noise [confirm: equipment list]"],
    },
    {
      id: "weather",
      title: "Weather",
      response:
        "Weather can affect outdoor work, so we'd agree a backup plan in advance, such as a rain date, and I'd let you and residents know as early as I can.",
      confirm: [
        "Rain-date arrangement and who notifies residents",
        "Whether any covered space is available",
      ],
    },
    {
      id: "participation",
      title: "Resident participation: what if few people sign up?",
      response:
        "That's a reasonable concern, and I can't promise a number. That's why I suggest starting with one pilot day. If few people sign up, you've lost very little and we'd learn what to change, or we'd stop there.",
      confirm: [
        "Minimum sign-ups that make a day worthwhile for Bob (use the calculator)",
        "Whether the day can be cancelled if too few book [confirm: cancellation terms]",
      ],
    },
    {
      id: "complaints",
      title: "Complaints",
      response:
        "I take care of customers directly, and if there's ever a problem I'd want to hear it quickly and put it right. Residents would have my contact details, and I'd keep you informed of any concern that touches the property.",
      confirm: [
        "How complaints are reported and handled [confirm: your process]",
        "What the property expects to be told",
      ],
    },
    {
      id: "scheduling",
      title: "Scheduling",
      response:
        "I'd work around what suits your community: weekday evening, a weekend, or a time your team picks. We can choose the date together and give residents plenty of notice.",
      confirm: [
        "Dates and hours Bob is actually available",
        "Property events or restrictions to avoid",
      ],
    },
    {
      id: "pricing",
      title: "Pricing",
      response:
        "Residents would pay me directly for the service they choose, and I'd share the pricing in advance so nothing is a surprise. Any special rate for the property would be subject to agreement between us.",
      confirm: [
        "Confirmed service prices [confirm price]",
        "Whether any resident discount is offered and who funds it",
      ],
    },
    {
      id: "management",
      title: "Management responsibilities",
      response:
        "The goal is to keep the work on your team's side small: approval, a space, and help getting the word out. I'd handle bookings, payment and the service itself.",
      confirm: [
        "The exact list of what the property is asked to do [confirm: responsibilities]",
        "Who is the single point of contact on each side",
      ],
    },
    {
      id: "exclusivity",
      title: "Exclusivity",
      response:
        "I'm not asking for exclusivity at the start. If a longer arrangement ever made sense, that would be something to talk through and put in writing.",
      confirm: [
        "Whether Bob would ever accept or request exclusivity, and on what terms",
        "Any existing exclusivity the property has with another provider",
      ],
    },
    {
      id: "cancellation",
      title: "Cancellation",
      response:
        "Either of us should be able to cancel or reschedule with reasonable notice. I'd suggest we agree what that notice is up front and keep it simple.",
      confirm: [
        "Notice period and any rain-date rule [confirm: terms]",
        "What happens to residents who already booked",
      ],
    },
    {
      id: "existing-provider",
      title: "Existing providers",
      response:
        "Thanks for telling me. I'm not looking to replace anyone. If the property already has a car-care arrangement, I'd respect it. If there's room for an occasional additional option, I'd be glad to be considered.",
      confirm: [
        "Whether the property has an existing arrangement and its terms",
        "Whether the property is allowed to host more than one provider",
      ],
    },
  ],

  proposal: [
    {
      title: "Objective",
      body: "Offer {{propertyName}} residents an optional, convenient on-site automotive detailing day, with {{businessName}} providing the service and minimal administrative work for the property.",
    },
    {
      title: "Benefits to {{propertyName}}",
      body: "- An additional convenience for residents at no cost to the property [confirm: no property fee]\n- A resident-experience touchpoint that can be promoted through the property's usual channels\n- A single pilot day first, so the property can see resident interest before deciding anything further\n- Minimal staff involvement\n\nNo specific resident turnout can be promised.",
    },
    {
      title: "Proposed arrangement",
      body: "One pilot service day on a date approved by the property. Any recurring arrangement would only be considered afterward and is subject to agreement.",
    },
    {
      title: "Responsibilities of each party",
      body: "{{businessName}}: scheduling and payment with residents, providing the service, cleaning up the work area, following property rules, and providing any paperwork the property requires [confirm: insurance and documents].\n\n{{propertyName}}: approving the date and work area, communicating the day to residents through its usual channels, and letting us know of any rules for access, water, power, parking or noise.\n\nAnything not listed here is subject to agreement.",
    },
    {
      title: "Services",
      body: "{{services}}\n\nPrices are shown only once confirmed [confirm price]. Residents see the price before they book.",
    },
    {
      title: "Customer payment arrangement",
      body: "Residents book and pay {{businessName}} directly for the service they choose. The property does not collect or handle payments. [confirm: accepted payment methods]",
    },
    {
      title: "Service-day logistics",
      body: "- Date, hours and work area agreed in advance\n- Access, parking and water or power needs confirmed with the property [confirm]\n- Weather plan: a rain date agreed in advance\n- Cancellation: reasonable notice either way, subject to agreement",
    },
    {
      title: "Communication and promotion",
      body: "{{businessName}} can provide a short resident flyer, a note for the newsletter or social page, and a booking contact. The property decides what, if anything, to share and when. Nothing is distributed without the property's approval.",
    },
    {
      title: "Next steps",
      body: "1. A short conversation to answer questions\n2. The property's approval and any paperwork\n3. Agree a pilot date and work area\n4. Inform residents\n5. Hold the service day, then review feedback together",
    },
  ],

  checklist: [
    {
      title: "Before the service day",
      items: [
        "Written or clearly recorded permission from the property, with the contact person's name",
        "Date, hours and exact work area agreed",
        "Insurance or paperwork the property requires provided [confirm: what Bob has]",
        "Water and power: what the property allows and what you need [confirm]",
        "Wastewater and runoff: plan agreed with the property",
        "Parking for your vehicle, and any reserved spaces or signage arranged",
        "Gate or access instructions confirmed",
        "Weather plan and rain date agreed, and who tells residents",
        "Resident communication sent through the property's channels (approved wording)",
        "Booking and payment method ready; appointment confirmations sent",
        "Supplies, equipment and a charged phone packed; arrival time planned with buffer",
        "Calculator run with realistic numbers, and a minimum number of bookings you are comfortable with",
      ],
    },
    {
      title: "On the day",
      items: [
        "Check in with the property contact on arrival",
        "Set up only in the agreed area; keep walkways and fire lanes clear",
        "Display approved signage if agreed",
        "Greet each resident, confirm the service and price before starting",
        "Keep the area tidy and noise within agreed hours",
        "Record each completed service and payment",
        "Take care of any problem immediately and politely; note it",
        "Clean up fully and check in with the contact before leaving",
      ],
    },
    {
      title: "After the service day",
      items: [
        "Send a thank-you to the property contact within a day",
        "Ask the contact for feedback; note any complaints or concerns",
        "Send review requests to customers (once, no incentives)",
        "Record the real results: customers served, revenue, hours, expenses",
        "Compare with your estimate and decide whether to repeat, adjust or stop",
        "Set a follow-up reminder for a recurring-day conversation if it went well",
      ],
    },
  ],

  flyers: [
    {
      id: "flyer-resident",
      title: "Resident flyer",
      audience: "Residents (shared only with the property's approval)",
      kind: "flyer",
      body: `HEADLINE
Car care that comes to {{propertyName}}

BODY
{{businessName}} is offering an on-site detailing day for residents. No trip to a shop: we come to your community.

HOW IT WORKS
1. Choose a time on the service day, by calling or messaging {{ownerName}}.
2. Your vehicle is detailed on site at the agreed spot.
3. You pay {{businessName}} directly for the service you chose.

SERVICES
{{services}}
[confirm price] Prices are shown once confirmed.

DATE AND PLACE
[confirm: service-day date, hours and location, as approved by the property]

CALL TO ACTION
Questions or to book: {{phone}} or {{email}}. More: {{partnershipsUrl}}

Appointments are limited to the hours of the service day. Weather may require a new date.`,
    },
    {
      id: "onepager-manager",
      title: "Property-manager one-pager",
      audience: "Property or community managers",
      kind: "one-pager",
      body: `HEADLINE
A resident convenience that asks very little of your team

ABOUT
{{businessName}} is a local mobile detailing service serving {{serviceArea}}. We bring the service to the customer, by appointment.

THE IDEA
With your approval, we hold one on-site service day at {{propertyName}}. Interested residents book and pay us directly.

HOW IT WORKS
1. You approve a date and work area.
2. You share a short announcement through your usual channels (we supply the wording).
3. Residents book directly with {{ownerName}}.
4. We provide the service, clean up and check in with you. We'll ask for your feedback afterward.

WHAT WE NEED FROM THE PROPERTY
Approval, an agreed space and any rules for access, parking, water, power and noise [confirm: exact list].

WHAT WE PROVIDE
Scheduling and payment with residents, the service itself, and any paperwork the property requires [confirm: insurance and documents].

Start with one pilot day. Anything beyond that is subject to agreement.

CALL TO ACTION
A short conversation: {{ownerName}}, {{phone}}, {{email}}. Overview: {{partnershipsUrl}}`,
    },
    {
      id: "blurb-social",
      title: "Short social post",
      audience: "The property's social page, or yours, with approval",
      kind: "blurb",
      body: `Coming to {{propertyName}}: an on-site car detailing day from {{businessName}}, a local mobile detailing service. No shop visit needed. Book directly with {{ownerName}} at {{phone}}. [confirm: date and time]`,
    },
    {
      id: "blurb-newsletter",
      title: "Newsletter blurb",
      audience: "Resident or employee newsletter, with approval",
      kind: "blurb",
      body: `Resident convenience: on [confirm: date], {{businessName}} will offer on-site detailing at {{propertyName}}. Appointments are booked and paid directly with the provider. To learn more or reserve a time, contact {{ownerName}} at {{phone}} or {{email}}.`,
    },
    {
      id: "qr-note",
      title: "QR code and link note",
      audience: "For you, when printing materials",
      kind: "instructions",
      body: `To put a link on a printed flyer:
1. Copy your public partnerships or booking page link into {{partnershipsUrl}} in the pack, or paste it into the flyer text.
2. Create a QR code from that link with a free QR generator and test it with your own phone before printing.
3. Use a link that goes to a public page only. Do not put customer details or private links in a QR code.
4. Print a short written URL or the phone number beside the QR code as a backup.`,
    },
  ],

  guide: [
    {
      title: "How to work the pipeline",
      body: `Move each opportunity through these stages, one step at a time:

1. Prospect: research the organization and confirm the facts you will rely on.
2. Outreach sent: first email, call or visit, using one of the templates.
3. Conversation: you have spoken with someone with authority. Write down what they need to approve.
4. Interested: they want to see details. Send the overview and answer questions.
5. Service day agreed: date, space and rules are confirmed in writing. Run the checklist.
6. Active: a service day has happened and you have reviewed real results.

Only record revenue from completed services.`,
    },
    {
      title: "Follow-up cadence",
      body: `- One follow-up about 4-5 business days after the first message.
- One more about 10 days after that.
- Then pause. Reconnect once, two to three months later.
- After any conversation, send a thank-you within a day.
Never follow up more than this; a polite pause protects your reputation.`,
    },
    {
      title: "When an arrangement isn't worth accepting",
      body: `Walk away, or renegotiate, when:
- The calculator shows you cannot reach your target hourly earnings even with realistic bookings.
- The property wants fees, discounts or exclusivity that make the day unprofitable.
- Required insurance or paperwork is something you cannot honestly provide [confirm: what you can provide].
- Water, power, parking or runoff rules make the work impractical or unsafe.
- The day depends on a minimum number of customers nobody can reasonably promise.
- You are being asked to commit before approvals are clear.
A polite no keeps the door open for later.`,
    },
    {
      title: "Ground rules",
      body: `- Nothing in this toolkit sends anything. You review, edit and send every message yourself.
- Use only public information about organizations. Keep customer details out of prompts and out of AI chats.
- Never promise results, never invent insurance, licences, guarantees or prices, and mark unconfirmed details [confirm: …].
- Treat every opportunity as potential, not as a customer or partner, until it is agreed in writing.`,
    },
  ],

  calculatorDefaults: {
    vehicles: 6,
    avgPrice: 100,
    suppliesPerVehicle: 10,
    travelExpense: 20,
    laborCost: 0,
    otherExpenses: 10,
    minutesPerVehicle: 60,
    setupMinutes: 30,
    travelAdminMinutes: 30,
    availableHours: 8,
    targetHourly: 40,
  },
};
