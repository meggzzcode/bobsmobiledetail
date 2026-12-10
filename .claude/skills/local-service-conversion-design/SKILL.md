---
name: local-service-conversion-design
description: Review or change anything that moves a visitor toward a quote request: hero, service cards, quote steps, estimate display, acknowledgment, trust content, partnerships page. Use for any pricing, form or call-to-action change.
---

# local-service-conversion-design

**Purpose.** Turn legitimate visitors into qualified inquiries honestly, with useful information before personal details.

## Method
1. Walk the page as the customer and answer the seven questions: Is this for me? Can I trust this person? What will it do? Roughly what will it cost? Does it work at my location? What happens if I proceed? Is this easier than a competitor?
2. Mark each unanswered question with the exact spot it should be answered, close to the decision.
3. Order the quote journey so a meaningful vehicle-specific price appears before contact details.
4. One recommendation at a time; a declined upgrade is not shown again; nothing blocks progression.
5. After submit, the first message says what actually happened (received, not booked), the reference, the summary, how Bob will contact them, what is next.

## Standards
- One principal action ("Get a quote"). Call/text is a quiet alternative.
- Estimate hierarchy: service, vehicle, amount, extras, travel status, subtotal vs total. Unknown travel reads "To be confirmed", never zero. Server-side pricing only.
- Paid extras never preselected, show their real amount, update the estimate immediately. An upgrade keeps the original scope.
- No urgency, scarcity, invented reviews, guarantees, response-time promises.

## Common mistakes
- Long form first, price last. Repeating a disclaimer in consecutive components.
- Upselling exterior customers into interior-only work.
- Success text before durable persistence.

## Verification
Complete the journey from the homepage and from a service card; change vehicle and service after the estimate; trigger an error and recover; read the acknowledgment cold. Pricing regression tests green.

## Done when
A first-time customer reaches a received inquiry understanding the service, price status and next step.

## References
Bob-specific services/prices live in src/content and shared pricing config.
