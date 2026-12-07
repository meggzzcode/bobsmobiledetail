// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loginHtml } from "../../worker/src/staging-entry";

const LOGO = "/uploads/bobs-mobile-detail-logo.webp";
const read = (p: string) => readFileSync(p, "utf8");
const manifest = JSON.parse(read("public/manager/manifest.webmanifest"));
const approved: string[] = JSON.parse(read("src/content/media.json")).approvedUploads;

function pngSize(p: string) {
  const b = readFileSync(p);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

describe("manager branding", () => {
  it("manifest names, scope and display", () => {
    expect(manifest.name).toBe("Bob's Mobile Detail — Business Manager");
    expect(manifest.short_name).toBe("Business Manager");
    expect(manifest.scope).toBe("/manager/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.theme_color).toBe("#172125");
    expect(read("src/routes/manager.tsx")).toContain("apple-mobile-web-app-title");
    expect(read("public/manager/offline.html")).toContain("BOB'S MOBILE DETAIL");
  });

  it.skipIf(!approved.includes(LOGO))(
    "manifest icon files exist at the declared sizes (only once the logo is approved)",
    () => {
      for (const i of manifest.icons) {
        const f = "public" + i.src;
        expect(existsSync(f), f).toBe(true);
        expect(pngSize(f).join("x")).toBe(i.sizes);
      }
      expect(pngSize("public/manager/icons/apple-touch-icon.png")).toEqual([180, 180]);
    },
  );

  it("sign-in page: wordmark only when no logo is baked in", () => {
    const h = loginHtml("", "/", null);
    expect(h).not.toContain("<img");
    expect(h).toContain("Bob's Mobile Detail");
  });

  it("sign-in page: logo has alt text, same origin, no external hosts, escaped", () => {
    const h = loginHtml('<b>"x"</b>', "/", "/manager/icons/brand-logo.webp");
    expect(h).toMatch(/<img[^>]+src="\/manager\/icons\/brand-logo\.webp"[^>]+alt="[^"]+"/);
    expect(h).not.toMatch(/https?:\/\//);
    expect(h).not.toContain("<b>");
  });

  it("header uses the logo only when approved (same rule as the public site: held files show only in private demo/staging), with the aria-label and text fallback", () => {
    const s = read("src/routes/manager.tsx");
    expect(s).toContain("isApprovedImage(business.logo)");
    expect(s).toContain("alt={business.logoAlt}");
    expect(s).toContain('aria-label="Bob\'s Business Manager home"');
    // Brand strings come from one config object, not from the component.
    expect(s).toContain("managerBrand.wordmark");
    expect(read("src/config/brand.ts")).toContain("BUSINESS MANAGER");
    expect(s).not.toContain("BOB'S");
  });

  it("generated brand module is fail-closed unless approved", () => {
    const g = read("worker/src/brand.generated.ts");
    expect(g.includes("= null;") || approved.includes(LOGO)).toBe(true);
  });
});
