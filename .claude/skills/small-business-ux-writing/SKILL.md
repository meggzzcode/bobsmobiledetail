---
name: small-business-ux-writing
description: Write or edit any customer-facing or owner-facing words: buttons, labels, errors, empty states, status, help, acknowledgments, service copy. Use for every copy change.
---

# small-business-ux-writing

**Purpose.** Plain, short, accurate language for tradespeople and their customers.

## Method
1. For each string ask: what does the reader need to do or know here, and is it already obvious from nearby controls? If so, delete it.
2. Name things by what people understand, not how the system works.
3. Buttons say the outcome (Get a quote, Save price, Arrange appointment, Complete job, Request a time, Book a time). The same action keeps its name through the flow, including its confirmation.
4. Errors say what is wrong and how to fix it; no apology, no blame. Empty states point to the next action.
5. Keep the essential distinctions in words: estimate vs final, saved vs sent, requested vs confirmed, unknown vs zero, proposed vs approved, demo vs real, possible match vs same person.

## Standards
Sentence case, active voice, short sentences, no jargon, no filler, no repeated optional labels, no invented promises (response times, guarantees, support).

## Common mistakes
- Introductory paragraphs under every heading. Technical words (token, snapshot, endpoint).
- A label that claims something happened when it did not. Marketing adjectives with no fact.

## Verification
Read every changed string in its rendered context at phone width; grep for banned words; `$digit` rule on prerendered pages while prices unconfirmed.

## Done when
Each string does one job and no claim exceeds what the software actually does.

## References
Official Design plugin ux-copy and Anthropic frontend-design writing section reviewed.
