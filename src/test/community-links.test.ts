// @vitest-environment node
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { redirectLines } from "../../scripts/lib/redirects.mjs";
import {
  parseRedirects,
  resolvePagesRequest,
  ruleRegExp,
} from "../../scripts/lib/pages-emulator.mjs";
import { PREVIEW_LINK_NOTE, resolvePromoOrigin } from "@/features/toolkit/promo/links";
import {
  communityUrl,
  referralUrl,
  visitUrl,
  communityPath,
  visitPath,
} from "@/features/toolkit/promo/links";
import {
  communityPath as sharedCommunityPath,
  parseCommunityPath,
  quotePath,
  statusPath,
  visitPath as sharedVisitPath,
} from "@/shared/community-paths";
import { communityHref, statusHref, visitHref } from "@/components/community/lib";
import { cleanPartnerRef } from "@/features/inquiry/submit";

const FINAL = resolvePromoOrigin("https://bobsdetail.example", "production");
// Shapes the Worker mints: community ids `c` + 10 lowercase, visit public ids `v` + 10 lowercase.
const COMMUNITY = "cabcdefghjk";
const VISIT = "vmnpqrstuvw";
const CODE = "ABCDEFGHJK"; // 10 chars of PARTNER_CODE_RE's alphabet

describe("community link shapes: what the Growth builders emit is what the shell parses", () => {
  it("the promo builders ARE the shared builders (one source of truth)", () => {
    expect(communityPath).toBe(sharedCommunityPath);
    expect(visitPath).toBe(sharedVisitPath);
  });

  it("permanent and event links round-trip, with and without a trailing slash", () => {
    for (const id of [COMMUNITY, "fixture-oak-ridge", "a", "A_b-9", "x".repeat(64)]) {
      expect(parseCommunityPath(communityPath(id))).toEqual({ kind: "community", communityId: id });
      expect(parseCommunityPath(communityPath(id).slice(0, -1))).toEqual({
        kind: "community",
        communityId: id,
      });
      expect(parseCommunityPath(visitPath(id, VISIT))).toEqual({
        kind: "visit",
        communityId: id,
        visitId: VISIT,
      });
      expect(parseCommunityPath(visitPath(id, VISIT).slice(0, -1))).toEqual({
        kind: "visit",
        communityId: id,
        visitId: VISIT,
      });
      // the shell's own (slash-less) link builders agree with the printed ones
      expect(parseCommunityPath(communityHref(id))).toEqual(parseCommunityPath(communityPath(id)));
      expect(parseCommunityPath(visitHref(id, VISIT))).toEqual(
        parseCommunityPath(visitPath(id, VISIT)),
      );
    }
  });

  it("absolute QR / print URLs have exactly the documented shape", () => {
    expect(FINAL.final).toBe(true);
    expect(communityUrl(FINAL, COMMUNITY)).toBe(
      `https://bobsdetail.example/community/${COMMUNITY}/`,
    );
    expect(visitUrl(FINAL, COMMUNITY, VISIT)).toBe(
      `https://bobsdetail.example/community/${COMMUNITY}/visit/${VISIT}/`,
    );
    expect(referralUrl(FINAL, CODE)).toBe(`https://bobsdetail.example/request-quote/?ref=${CODE}`);
    for (const u of [communityUrl(FINAL, COMMUNITY), visitUrl(FINAL, COMMUNITY, VISIT)])
      expect(parseCommunityPath(new URL(u).pathname).kind).toMatch(/^(community|visit)$/);
  });

  it("the referral link's ref is accepted by the quote page's own validator", () => {
    const u = new URL(referralUrl(FINAL, CODE));
    expect(u.pathname).toBe("/request-quote/");
    expect(cleanPartnerRef(u.searchParams.get("ref"))).toBe(CODE);
    expect(quotePath("not-a-code")).toBe("/request-quote/"); // never a ?ref= the form would drop
  });

  it("the private status link keeps the token in the fragment only", () => {
    const token = "Tok3n_abcDEF-123456";
    const u = new URL(statusHref(token, "https://bobsdetail.example"));
    expect(statusPath(token)).toBe(`/community/status/#${token}`);
    expect(u.pathname).toBe("/community/status/");
    expect(u.search).toBe("");
    expect(u.hash).toBe(`#${token}`);
    expect(parseCommunityPath(u.pathname)).toEqual({ kind: "status" });
    expect(parseCommunityPath("/community/status/" + token)).toEqual({ kind: "not-found" });
  });

  it("a preview/staging origin is never printed as a final link", () => {
    expect(resolvePromoOrigin("https://x.workers.dev", "production").final).toBe(false);
    expect(resolvePromoOrigin("https://bobsdetail.example", "staging").final).toBe(false);
    expect(PREVIEW_LINK_NOTE).toMatch(/not final/);
  });

  it("rejects ids that could not have been minted", () => {
    for (const p of [
      "/community/a%2Fb/",
      "/community/..%2Fx/",
      `/community/${"x".repeat(65)}/`,
      "/community/ok/visit/",
      "/community/ok/visit/a/b/",
      "/community/ok/other/x/",
      "/community/status/extra/",
    ])
      expect(parseCommunityPath(p).kind, p).toBe("not-found");
  });
});

/* ---------------------------------------------------------------- Pages `_redirects` emulation */
const redirects = redirectLines(["/community/"]).join("\n") + "\n";
const SYNTH = new Set([
  "/community/index.html",
  "/request-quote/index.html",
  "/index.html",
  "/404.html",
  "/assets/app.js",
]);
const synth = { hasFile: (p: string) => SYNTH.has(p), redirects };

describe("Pages-style _redirects emulation (synthetic output)", () => {
  const shell = (p: string) => resolvePagesRequest(p, synth);

  it("serves the one shell, status 200 at the ORIGINAL url, for every generated resident link", () => {
    for (const p of [
      `/community/${COMMUNITY}/`,
      `/community/${COMMUNITY}/visit/${VISIT}/`,
      "/community/status/",
      "/community/status",
    ])
      expect(shell(p), p).toEqual({ status: 200, file: "/community/index.html" });
    expect(shell("/community/")).toEqual({ status: 200, file: "/community/index.html" });
    expect(shell("/community")).toEqual({ status: 308, location: "/community/" });
  });

  it("hand-trimmed id paths (no trailing slash) are NOT rewritten on Pages: a file can never be mistaken for a page", () => {
    for (const p of [`/community/${COMMUNITY}`, `/community/${COMMUNITY}/visit/${VISIT}`])
      expect(shell(p), p).toEqual({ status: 404, file: "/404.html" });
  });

  it("never rewrites /api/*, other pages, or real assets", () => {
    expect(shell("/api/public/community/x").status).toBe(404);
    expect(shell("/api/anything").file).toBe("/404.html");
    expect(shell("/communityx/").status).toBe(404);
    expect(shell("/assets/app.js")).toEqual({ status: 200, file: "/assets/app.js" });
    expect(shell("/assets/missing.js").status).toBe(404);
    expect(shell("/request-quote/")).toEqual({ status: 200, file: "/request-quote/index.html" });
    expect(shell("/manager/partner/").status).toBe(404); // manager has its own prerendered pages
  });

  it("a missing or typo'd FILE under /community/ is a real 404, never the HTML shell", () => {
    for (const p of [
      "/community/typo.png",
      "/community/missing.webp",
      "/community/flyer.pdf",
      "/community/a/b.png",
      "/community/a/visit/b.png",
      "/community/img/a.js",
      "/community/assets/x.css",
      "/community/not/a/known/shape/",
      "/community/ok/other/x/",
      "/community/status/extra/",
    ])
      expect(shell(p), p).toEqual({ status: 404, file: "/404.html" });
  });

  it("no rule is a splat and every rule needs a trailing slash (or the literal status word)", () => {
    for (const r of parseRedirects(redirects)) {
      expect(r.from.includes("*"), r.from).toBe(false);
      expect(r.status).toBe(200);
      expect(r.from.endsWith("/") || r.from === "/community/status", r.from).toBe(true);
    }
  });
});

/* ---------------------------------------------------------------- real build output, when present */
const OUT = ".output/public";
const built = existsSync(join(OUT, "community/index.html"));
describe.runIf(built)("Pages emulation over the real build output", () => {
  const files = new Set<string>();
  (function walk(dir: string) {
    if (!built) return; // describe.runIf still runs this body while collecting; only walk a real build
    for (const e of readdirSync(dir)) {
      const p = join(dir, e);
      if (statSync(p).isDirectory()) walk(p);
      else files.add("/" + p.slice(OUT.length + 1));
    }
  })(OUT);
  const text = existsSync(join(OUT, "_redirects"))
    ? readFileSync(join(OUT, "_redirects"), "utf8")
    : "";
  const site = { hasFile: (p: string) => files.has(p), redirects: text };

  it("the build ships the community rule and the shell is noindex + no-referrer", () => {
    expect(text).toContain("/community/:cid/ /community/index.html 200");
    expect(text).not.toContain("*");
    const html = readFileSync(join(OUT, "community/index.html"), "utf8");
    expect(html).toMatch(/<meta[^>]+name="robots"[^>]+noindex/);
    expect(html).toMatch(/<meta[^>]+name="referrer"[^>]+no-referrer/);
  });

  it("every resident link resolves to the shell; the shell's assets are absolute", () => {
    for (const p of [communityPath(COMMUNITY), visitPath(COMMUNITY, VISIT), "/community/status/"])
      expect(resolvePagesRequest(p, site), p).toEqual({
        status: 200,
        file: "/community/index.html",
      });
    const html = readFileSync(join(OUT, "community/index.html"), "utf8");
    expect(html).not.toMatch(/(?:src|href)="(?!\/|https?:|data:|#|mailto:|tel:|sms:)[^"]/);
  });

  it("no rule matches ANY real file of the build, so the answer never depends on Cloudflare's asset-vs-rule precedence", () => {
    const rules = parseRedirects(text).map((r) => ruleRegExp(r.from));
    expect(rules.length).toBeGreaterThan(0);
    for (const f of files) {
      // a file can be addressed as itself or, for index.html, as its directory URL
      const urls = [f, ...(f.endsWith("/index.html") ? [f.slice(0, -"index.html".length)] : [])];
      for (const u of urls)
        for (const re of rules)
          if (re.test(u)) expect.fail(`a _redirects rule matches the real file ${u}`);
    }
  });

  it("missing files under /community/ and unknown shapes are real 404s in the build", () => {
    for (const p of ["/community/typo.png", "/community/a/b.webp", "/community/zzz/unknown/shape/"])
      expect(resolvePagesRequest(p, site), p).toEqual({ status: 404, file: "/404.html" });
  });

  it("the promo QR destinations are distinct pages that exist", () => {
    expect(resolvePagesRequest("/request-quote/", site).file).toBe("/request-quote/index.html");
  });
});
