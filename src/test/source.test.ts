import { describe, expect, it } from "vitest";
import { sourceFrom } from "@/shared/source";

describe("where an enquiry came from", () => {
  const own = "bobs.example";
  it("prefers the link's utm tags", () => {
    expect(
      sourceFrom("?utm_source=Google&utm_medium=organic", "https://www.google.com/", own),
    ).toBe("google / organic");
  });
  it("else the referring site, else direct", () => {
    expect(sourceFrom("", "https://www.facebook.com/x?id=1", own)).toBe("facebook.com");
    expect(sourceFrom("", "https://www.bobs.example/services/", own)).toBe("direct");
    expect(sourceFrom("", "", own)).toBe("direct");
  });
  it("never carries personal data from a tag", () => {
    expect(sourceFrom("?utm_source=a@b.com&utm_campaign=770-555-0100", "", own)).toBe("direct");
  });
});
