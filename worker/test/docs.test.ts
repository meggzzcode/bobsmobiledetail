// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { makeDb } from "./d1-shim";

const doc = (n: string) => readFileSync(`docs/${n}`, "utf8");
const sqlBlocks = (md: string) => [...md.matchAll(/```sql\n([\s\S]*?)```/g)].map((m) => m[1]!);
/* eslint-disable @typescript-eslint/no-explicit-any */

describe("docs/MIGRATION-HANDOFF.md", () => {
  const md = doc("MIGRATION-HANDOFF.md");

  it("embeds the REAL migration files verbatim (cannot drift)", () => {
    const blocks = sqlBlocks(md).map((b) => b.trimEnd());
    for (const f of [
      "0003_customer_history.sql",
      "0004_outbound_leads.sql",
      "0005_settings_schema.sql",
      "0006_scheduling.sql",
      "0007_quote_pricing.sql",
      "0008_opportunities.sql",
      "0009_memberships.sql",
      "0010_request_photos.sql",
      "0011_intake.sql",
      "0012_receipts_followups.sql",
    ])
      expect(blocks, f).toContain(readFileSync(`worker/migrations/${f}`, "utf8").trimEnd());
  });

  it("lists the migrations in number order", () => {
    const at = (s: string) => md.indexOf(`## Migration ${s}`);
    expect(at("0003")).toBeGreaterThan(0);
    expect(at("0003")).toBeLessThan(at("0004"));
    expect(at("0004")).toBeLessThan(at("0005"));
    expect(at("0005")).toBeLessThan(at("0006"));
    expect(at("0006")).toBeLessThan(at("0007"));
    expect(at("0007")).toBeLessThan(at("0008"));
    expect(at("0008")).toBeLessThan(at("0009"));
    expect(at("0009")).toBeLessThan(at("0010"));
    expect(at("0010")).toBeLessThan(at("0011"));
    expect(at("0011")).toBeLessThan(at("0012"));
    const files = readdirSync("worker/migrations").filter((f) => f.endsWith(".sql"));
    expect(files.at(-1)).toBe("0012_receipts_followups.sql"); // add a section here when a new migration lands
  });

  it("its 'where am I' and verification queries run, and give the documented answers", () => {
    const db = makeDb();
    db.raw.exec(
      "INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, created_at, updated_at) VALUES ('P-AAAAAAAA','s1','partnership','new','Pat','(770) 555-0100','p@example.com','GA','{\"org\":\"Acme\"}','2026-01-01','2026-01-01')",
    );
    const queries = sqlBlocks(md)
      .filter((b) => /^\s*SELECT/i.test(b))
      .flatMap((b) =>
        b
          .split(/;\s*(?:--[^\n]*)?\n/)
          .map((s) => s.trim())
          .filter(Boolean),
      );
    expect(queries.length).toBeGreaterThanOrEqual(10);
    const rows: any[] = [];
    for (const q of queries) rows.push(db.raw.prepare(q.replace(/;\s*(--.*)?$/, "")).all());
    // where-am-i on a fully migrated database
    expect(rows[0]).toEqual([
      {
        has_0003: 1,
        has_0004: 1,
        has_0005: 1,
        has_0006: 1,
        has_0007: 1,
        has_0008: 1,
        has_0009: 1,
        has_0010: 1,
        has_0011: 1,
        has_0012: 1,
        inquiry_rows: 1,
      },
    ]);
    const flat = JSON.stringify(rows);
    expect(flat).toContain('"version":12');
    expect(flat).toContain('"snapshot_cols":2');
    expect(flat).toContain('"audit7_ok":1');
    expect(flat).toContain('"community_cols":10');
    expect(flat).toContain('"audit6_ok":1');
    expect(flat).toContain('"odd":0');
    expect(flat).toContain('"audit_ok":1');
  });
});

describe("docs/NOTIFICATIONS.md", () => {
  const md = doc("NOTIFICATIONS.md");
  it("names the secrets and variables exactly as the Worker reads them", () => {
    const types = readFileSync("worker/src/types.ts", "utf8");
    const push = readFileSync("worker/src/push.ts", "utf8");
    for (const n of ["PUSH_ENABLED", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_JWK", "VAPID_SUBJECT"]) {
      expect(md).toContain(n);
      expect(types).toContain(n);
    }
    expect(push).toContain("VAPID_PRIVATE_JWK");
    expect(push).not.toContain("VAPID_PRIVATE_KEY");
    // the only mention of the wrong name is the warning that it is wrong
    expect(md.match(/VAPID_PRIVATE_KEY/g)?.length).toBe(1);
    expect(md).toMatch(/`VAPID_PRIVATE_KEY` are wrong/);
  });
  it("the service worker keeps generic lock-screen wording and never reads a payload", () => {
    const sw = readFileSync("public/manager/sw.js", "utf8");
    const push = sw.slice(
      sw.indexOf('addEventListener("push"'),
      sw.indexOf('addEventListener("notificationclick"'),
    );
    expect(push).toContain("New booking request");
    expect(push).toContain("A new customer inquiry is waiting. Tap to review the details.");
    expect(push).not.toMatch(/event\.data|\.json\(\)|\.text\(\)/); // no payload is ever shown
    expect(md).toContain("New booking request");
  });
});

describe("docs/STAGING.md", () => {
  it("no longer says Workers Builds is not connected", () => {
    for (const f of ["STAGING.md", "MOBILE-REFINEMENT.md", "MIGRATION-HANDOFF.md", "HANDOVER.md"])
      expect(doc(f), f).not.toMatch(/Workers Builds[^.\n]{0,40}not connected|not connected yet/i);
  });
});

describe("handover and readiness docs exist and stay documentation-only", () => {
  it.each(["HANDOVER.md", "PRIVATE-REPO-READINESS.md"])("%s", (f) => {
    const md = doc(f);
    expect(md.length).toBeGreaterThan(2000);
    expect(md).not.toMatch(/(?:ghp_|github_pat_|-----BEGIN)/);
  });
});
