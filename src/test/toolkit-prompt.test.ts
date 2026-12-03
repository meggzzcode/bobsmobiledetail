import { describe, expect, it } from "vitest";
import {
  fillFor,
  fillTemplate,
  listPlaceholders,
  toPartnershipSeed,
  detailsToVerify,
} from "@/features/toolkit/fill";
import { buildPrompt } from "@/features/toolkit/prompt";
import { SAMPLE_PACK } from "@/features/toolkit/sample-pack";
import type { Prospect } from "@/features/toolkit/types";

const first = SAMPLE_PACK.prospects[0] as Prospect;
const second = SAMPLE_PACK.prospects[1] as Prospect;

describe("fillTemplate", () => {
  it("fills known and leaves unknown or empty placeholders visible", () => {
    expect(
      fillTemplate("Hi {{a}} and {{ b }} and {{c}} and {{d}}", { a: "A", b: "B", c: "", d: null }),
    ).toBe("Hi A and B and {{c}} and {{d}}");
  });
  it("lists distinct placeholders", () => {
    expect(listPlaceholders("{{x}} {{y}} {{x}}")).toEqual(["x", "y"]);
  });
  it("does not use inherited object keys", () => {
    expect(fillTemplate("{{toString}}", {})).toBe("{{toString}}");
  });
});

describe("buildPrompt", () => {
  it("keeps the owner's required sections", () => {
    const p = buildPrompt(SAMPLE_PACK);
    for (const s of [
      "BUSINESS DETAILS",
      "YOUR ROLE",
      "POSITIONING",
      "WHEN I GIVE YOU A PROSPECT",
      "VERIFIED FACTS",
      "ASSUMPTIONS",
      "OUTREACH MATERIALS",
      "voicemail",
      "OBJECTIONS",
      "PROFITABILITY",
      "revenue is not profit",
      "NEGOTIATION PRIORITIES",
      "COMMUNICATION STYLE",
      "RESPONSE FORMAT",
      "Never send, post or commit",
      "Begin by asking me which organization",
    ])
      expect(p).toContain(s);
    for (const o of [
      "insurance",
      "water and electricity",
      "wastewater",
      "exclusivity",
      "existing providers",
    ])
      expect(p.toLowerCase()).toContain(o);
  });

  it("fills business facts and leaves prospect placeholders without a prospect", () => {
    const p = buildPrompt(SAMPLE_PACK);
    expect(p).toContain("(770) 546-4494");
    expect(p).toContain("{{prospectName}}");
    expect(p).not.toContain("{{businessName}}");
  });

  it("fills only public prospect fields", () => {
    const p = buildPrompt(SAMPLE_PACK, first);
    expect(p).toContain("Example Apartments");
    expect(p).toContain("https://example.com/example-apartments");
    expect(p).toContain("Fictional sample fact");
    expect(p).not.toContain("{{prospect");
  });

  it("never includes private notes, follow-up notes or customer data", () => {
    const secret = {
      ...first,
      notes: "SECRET-NOTE-123",
      followUpNotes: "SECRET-FOLLOWUP-456",
      customerName: "SECRET-CUSTOMER",
      customer: { phone: "SECRET-PHONE" },
    } as unknown as Prospect;
    const p = buildPrompt(SAMPLE_PACK, secret);
    expect(p).not.toMatch(/SECRET/);
    // also not via messages, proposal or the convert seed
    expect(fillFor("{{managerName}}{{propertyName}}", SAMPLE_PACK, secret)).not.toMatch(/SECRET/);
    expect(JSON.stringify(toPartnershipSeed(secret))).not.toMatch(/SECRET/);
  });

  it("is pure", () => {
    expect(buildPrompt(SAMPLE_PACK, first)).toBe(buildPrompt(SAMPLE_PACK, first));
  });

  it("says when no phone is confirmed", () => {
    expect(buildPrompt(SAMPLE_PACK, second)).toContain("No reliable public phone confirmed");
  });

  it("never asserts prices without a confirm marker", () => {
    expect(buildPrompt(SAMPLE_PACK)).toMatch(/\$75 \[confirm price/);
  });
});

describe("partnership seed", () => {
  it("uses public facts and the required defaults", () => {
    const s = toPartnershipSeed(first);
    expect(s).toMatchObject({
      organization: "Example Apartments",
      contactPerson: "",
      phone: "(555) 010-0100",
      email: "",
      source: "Outbound research",
      stage: "prospect_identified",
    });
    expect(s.notes).toContain("Not a customer or partner");
  });
  it("leaves phone empty when sources conflict", () => {
    const s = toPartnershipSeed(second);
    expect(s.phone).toBe("");
    expect(detailsToVerify(second)[0]).toMatch(/^Phone: /);
  });
});

describe("pack content", () => {
  it("includes all template groups and objections", () => {
    const ids = SAMPLE_PACK.templates.map((t) => t.id);
    for (const id of [
      "email-apartment",
      "email-apartment-short",
      "email-office",
      "email-local-business",
      "phone-script",
      "voicemail",
      "in-person",
      "fu-no-response",
      "fu-interest",
      "fu-info-request",
      "fu-reconnect",
      "fu-after-first-day",
      "cust-confirm",
      "cust-reminder",
      "cust-review-sms",
      "cust-review-email",
    ])
      expect(ids).toContain(id);
    expect(SAMPLE_PACK.objections).toHaveLength(15);
    for (const o of SAMPLE_PACK.objections) expect(o.confirm.length).toBeGreaterThan(0);
  });

  it("filled owner email keeps the owner's draft wording and visible gaps", () => {
    const t = SAMPLE_PACK.templates.find((x) => x.id === "email-apartment")!;
    const body = fillFor(t.body, SAMPLE_PACK, first);
    expect(body).toContain("I'm Bob, the owner of Bob's Mobile Detail Service");
    expect(body).toContain("Example Apartments");
    expect(body).toContain("{{managerName}}");
    expect(body).toContain("{{partnershipsUrl}}");
  });

  it("review requests offer no incentive", () => {
    for (const id of ["cust-review-sms", "cust-review-email"]) {
      const b = SAMPLE_PACK.templates.find((x) => x.id === id)!.body.toLowerCase();
      expect(b).not.toMatch(/discount|free |gift|reward|in exchange/);
    }
  });

  it("avoids guarantees and urgency language everywhere", () => {
    const all = JSON.stringify({ ...SAMPLE_PACK, prospects: [] }).toLowerCase();
    expect(all).not.toMatch(
      /guarantee[ds]? (results|satisfaction)|limited time|act now|don't miss|last chance/,
    );
  });
});
