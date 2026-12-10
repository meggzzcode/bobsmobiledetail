import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Help tells the owner what to tap. A step that names a button that no longer exists erodes trust, so every
 * button or link named in Help ("Tap “X”", "then “X”", "Choose “X”") must exist in the app source as visible
 * text or a string literal. Deliberately simple: it reads source files, not the rendered app.
 */
const HELP = "src/features/manager/help-content.ts";

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "test") continue;
      sourceFiles(p, out);
    } else if (/\.(tsx?)$/.test(e.name) && p !== HELP) out.push(p);
  }
  return out;
}

const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Labels the help text tells the owner to press. */
export function quotedLabels(text: string): string[] {
  const out = new Set<string>();
  const re =
    /\b(?:[Tt]ap|[Tt]hen|[Cc]hoose|[Uu]se) (?:the )?“([^”]+)”(?:,? (?:or|then) “([^”]+)”)?/g;
  for (const m of text.matchAll(re)) {
    out.add(m[1]!);
    if (m[2]) out.add(m[2]);
  }
  return [...out];
}

describe("Help names only buttons that exist", () => {
  const help = readFileSync(HELP, "utf8");
  const source = sourceFiles("src").map((f) => readFileSync(f, "utf8"));
  const all = source.join("\n");
  // Website-editor screens and the phone browser menu are not part of this app.
  const OUTSIDE_THE_APP = new Set<string>([
    "Services & Prices",
    "Optional Extras",
    "Travel Charges",
    "Business Information",
    "Special Offers",
    "Photos & Logo",
    "Gallery photos",
    "Before & after photos",
    "I have confirmed these prices",
    "Offer this extra",
    "Show on website",
    "Prices by vehicle",
    "Add to Home Screen",
    "Install app",
  ]);

  it("finds the labels it is meant to check", () => {
    const labels = quotedLabels(help);
    expect(labels.length).toBeGreaterThan(40);
    expect(labels).toEqual(expect.arrayContaining(["Use this date", "Back to today"]));
  });

  it("every quoted label is visible text or a string in the app source", () => {
    const missing = quotedLabels(help)
      .filter((l) => !OUTSIDE_THE_APP.has(l))
      .filter((l) => !new RegExp(`[>"'\`]\\s*${esc(l)}\\s*[<"'\`{]`).test(all));
    expect(missing).toEqual([]);
  });

  it("no longer sends the owner to a Home tile that is not there", () => {
    expect(help).not.toMatch(/“New” tile/);
  });
});
