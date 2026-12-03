import { describe, expect, it } from "vitest";
import { hrefFor, safeMailto, safePhoneHref } from "@/components/site/contact";
import { toE164 } from "@/lib/phone";
import { telHref } from "@/features/toolkit/ui/clipboard";
import { business } from "@/content";

describe("E.164 phone links (no real calls: only hrefs are built)", () => {
  it("normalizes common US formats to +1XXXXXXXXXX", () => {
    for (const v of [
      "(770) 555-0123",
      "770-555-0123",
      "770.555.0123",
      "7705550123",
      "1 770 555 0123",
      "+1 (770) 555-0123",
    ])
      expect(toE164(v)).toBe("+17705550123");
  });
  it("rejects what cannot be dialled", () => {
    for (const v of [
      "",
      "555-0123",
      "12345",
      "abc",
      "(070) 555-0123",
      "tel:evil",
      "770555012345678901",
    ])
      expect(toE164(v)).toBeNull();
  });
  it("keeps valid international E.164 numbers", () => {
    expect(toE164("+44 20 7946 0958")).toBe("+442079460958");
  });
  it("owner call/text links use E.164 and never raw text", () => {
    expect(safePhoneHref("tel", "(770) 555-0123")).toBe("tel:+17705550123");
    expect(safePhoneHref("sms", "770-555-0123")).toBe("sms:+17705550123");
    expect(safePhoneHref("tel", "770-555-0123; rm")).toBeNull();
    expect(safePhoneHref("tel", "")).toBeNull();
    expect(safeMailto("a@example.com")).toBe("mailto:a@example.com");
    expect(safeMailto("a@example.com?bcc=x@y.z")).toBeNull();
  });
  it("public links use the business number in E.164, display text unchanged", () => {
    expect(hrefFor("call")).toBe(`tel:${business.phoneE164}`);
    expect(hrefFor("call")).toMatch(/^tel:\+1\d{10}$/);
    expect(hrefFor("text", "Hi there")).toMatch(/^sms:\+1\d{10}\?&body=Hi%20there$/);
    expect(business.phoneDisplay).toMatch(/^\(\d{3}\) \d{3}-\d{4}$/);
  });
  it("toolkit prospect phone link is E.164", () => {
    expect(telHref("(770) 555-0123")).toBe("tel:+17705550123");
  });
});
