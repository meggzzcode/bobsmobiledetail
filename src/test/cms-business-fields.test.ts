import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Pages CMS rewrites the whole JSON file on save, so any key without a CMS field is silently deleted.
describe("Pages CMS Business Information", () => {
  it("has a field for every top-level key in business.json", () => {
    const yml = readFileSync(".pages.yml", "utf8");
    const rest = yml.slice(yml.indexOf("name: business-info"));
    const end = rest.search(/\n {2}- name: /);
    const block = end < 0 ? rest : rest.slice(0, end);
    const keys = Object.keys(JSON.parse(readFileSync("src/content/business.json", "utf8")));
    const missing = keys.filter((k) => !new RegExp(`name: ${k}\\b`).test(block));
    expect(missing).toEqual([]);
  });
});
