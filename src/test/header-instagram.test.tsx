import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("header Instagram button", () => {
  const shell = readFileSync("src/components/site/Shell.tsx", "utf8");
  const link = shell.slice(
    shell.indexOf("{/* Bob's photos live"),
    shell.indexOf('to="/returning-customer"\n'),
  );
  it("links to the business Instagram in a new tab, named even when only the icon shows", () => {
    expect(link).toContain("href={business.instagram}");
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
    expect(link).toContain('aria-label="Instagram (opens in a new tab)"');
  });
  it("is icon-only and fixed at 44px on narrow phones, so it cannot push the menu off screen", () => {
    expect(link).toContain("size-11 shrink-0");
    expect(link).toContain('<span className="hidden md:inline');
  });
});
