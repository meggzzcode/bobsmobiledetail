import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import yaml from "js-yaml";
import { partnerships } from "@/content";

type Field = { name: string; fields?: Field[] };
const config = yaml.load(readFileSync(".pages.yml", "utf8")) as {
  content: { name: string; fields: Field[] }[];
};
const entry = config.content.find((c) => c.name === "partnerships")!;
const names = (fs: Field[] | undefined) => (fs ?? []).map((f) => f.name).sort();

describe("partnerships page content (call-first resource)", () => {
  it("has the direct call / email copy and the optional-form note", () => {
    expect(partnerships.direct.heading).toMatch(/call or email/i);
    expect(partnerships.direct.noForm).toMatch(/no form required/i);
    expect(partnerships.direct.eyebrow).toMatch(/prefer to talk first/i);
    expect(partnerships.inquiry.optionalNote).toMatch(/optional/i);
  });
  it("every new content key is editable in Pages CMS and nothing editable is dead", () => {
    const direct = entry.fields.find((f) => f.name === "direct")!;
    expect(names(direct.fields)).toEqual(Object.keys(partnerships.direct).sort());
    const inquiry = entry.fields.find((f) => f.name === "inquiry")!;
    expect(names(inquiry.fields)).toEqual(Object.keys(partnerships.inquiry).sort());
    const hero = entry.fields.find((f) => f.name === "hero")!;
    expect(names(hero.fields)).toEqual(Object.keys(partnerships.hero).sort());
  });
  it("the page offers Call and Email through ContactAction at the top and in the final section", () => {
    const src = readFileSync("src/routes/partnerships.tsx", "utf8");
    expect(src.match(/<ContactAction\s+kind="call"/g)?.length).toBe(2);
    expect(src.match(/<ContactAction\s+kind="email"/g)?.length).toBe(2);
    expect(src).not.toMatch(/href=\{?["']tel:/);
    expect(src).not.toMatch(/href=\{?["']mailto:/);
    expect(src).toContain("partnerships.inquiry.optionalNote");
  });
});
