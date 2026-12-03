import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import yaml from "js-yaml";
import { validateCmsConfig } from "../../scripts/check-cms-config.mjs";

const text = readFileSync(".pages.yml", "utf8");
const readJson = (p: string) => JSON.parse(readFileSync(p, "utf8"));

describe(".pages.yml (Pages CMS configuration)", () => {
  const r = validateCmsConfig(text, readJson);
  it("parses and every configured field exists in its content file", () => {
    expect(r.errors).toEqual([]);
  });
  it("no two entries edit the same file, so one form can never overwrite another", () => {
    const paths = (r.config.content as { path?: string }[]).map((e) => e.path).filter(Boolean);
    expect(new Set(paths).size).toBe(paths.length);
  });
  it("photos.json is fully editable from Photos & Logo and shares no key with business.json", () => {
    const photoKeys = Object.keys(readJson("src/content/photos.json"));
    const entry = r.config.content.find(
      (e: { path?: string }) => e.path === "src/content/photos.json",
    );
    expect(entry.fields.map((f: { name: string }) => f.name).sort()).toEqual([...photoKeys].sort());
    const biz = readJson("src/content/business.json");
    expect(photoKeys.filter((k) => k in biz)).toEqual([]);
    expect(entry.fields.some((f: { name: string }) => f.name === "meetBob")).toBe(false);
  });
  it("meetBob text lives only in Business Information, its photo only in Photos & Logo", () => {
    const biz = r.config.content.find(
      (e: { path?: string }) => e.path === "src/content/business.json",
    );
    const meet = biz.fields.find((f: { name: string }) => f.name === "meetBob");
    expect(meet.fields.map((f: { name: string }) => f.name)).toEqual(["show", "heading", "body"]);
    expect(JSON.stringify(r.config.content).match(/name: ?"?meetBob"?/g) ?? []).toHaveLength(0);
    expect(JSON.stringify(r.config).split('"name":"meetBob"').length - 1).toBe(1);
  });
  it("service Permanent ID is an optional hidden slug string (not uuid); every existing service has a unique ID", () => {
    const svc = r.config.content.find(
      (e: { path?: string }) => e.path === "src/content/services.json",
    );
    const list = svc.fields.find((f: { name: string }) => f.name === "services");
    const id = list.fields.find((f: { name: string }) => f.name === "id");
    expect(id).toMatchObject({ type: "string", required: false, hidden: true });
    expect(id.type).not.toBe("uuid");
    const ids = readJson("src/content/services.json").services.map((s: { id: string }) => s.id);
    expect(ids.every((i: string) => typeof i === "string" && i.length > 0)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("one phone field, no second international-format field", () => {
    const biz = r.config.content.find(
      (e: { path?: string }) => e.path === "src/content/business.json",
    );
    const names = biz.fields.map((f: { name: string }) => f.name);
    expect(names).toContain("phone");
    expect(names).not.toContain("phoneE164");
    expect(names).not.toContain("phoneDisplay");
  });
});

describe("configuration validator catches mistakes", () => {
  it("rejects the exact indentation error Pages CMS reported", () => {
    const broken = text.replace(
      '      - { name: meetBobImage, label: "Meet Bob photo (optional)", type: image }\n',
      '      - { name: meetBobImage, label: "Meet Bob photo (optional)", type: image }\n\n  - name: meetBob\n        label: "Meet Bob"\n        type: object\n',
    );
    expect(() => yaml.load(broken)).toThrow();
    expect(validateCmsConfig(broken, readJson).errors[0]).toMatch(/not valid YAML/);
  });
  it("rejects a field that is not in the content file, a duplicate field and a shared file", () => {
    const ghost = text.replace("name: heroImageAlt,", "name: heroImageAltt,");
    expect(validateCmsConfig(ghost, readJson).errors.join()).toMatch(
      /heroImageAltt does not exist/,
    );
    const dup = text.replace("name: aboutImage,", "name: heroImage,");
    expect(validateCmsConfig(dup, readJson).errors.join()).toMatch(/duplicate field/);
    const shared = text.replace("path: src/content/photos.json", "path: src/content/business.json");
    expect(validateCmsConfig(shared, readJson).errors.join()).toMatch(/both edit/);
  });
});
