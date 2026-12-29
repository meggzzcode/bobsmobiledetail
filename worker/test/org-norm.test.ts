// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { handle } from "../src/index";
import { normalizeOrg } from "../../src/shared/normalize";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

// All data below is fictional.
const ORIGIN = "https://bobs.example";
const MIGRATION = readFileSync("worker/migrations/0005_settings_schema.sql", "utf8");
/* eslint-disable @typescript-eslint/no-explicit-any */

const FIXTURES = [
  "Acme Auto",
  "  ACME   Auto  ",
  "Acme Auto", // NBSP
  "Acme\tAuto",
  "Acme\nAuto\r\n",
  "Acme   Auto", // em space
  "　Acme Auto　", // ideographic space
  "﻿Acme Auto", // BOM
  "(Acme Auto)",
  "Acme Auto, Inc.",
  "  . Acme Auto . ",
  "'Acme Auto'",
  "“Acme Auto”",
  "Acme - Auto", // inner punctuation is kept
  "AT&T Dealers",
  "Smith's Garage",
  "Smith's Garage.",
  "ÉCOLE Détail", // non-ASCII is not case-folded (same in SQL and TS)
  "***",
  "   ",
  "",
  "A",
  "a  b   c    d     e      f       g        h",
  "Tab\t\tTab  NBSP",
];

function seeded(orgs: string[]) {
  const db = makeDb("0004");
  orgs.forEach((org, i) => {
    db.raw
      .prepare(
        `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, created_at, updated_at, org_norm)
         VALUES (?, ?, 'partnership', 'new', 'Pat', '(770) 555-0100', 'pat@example.com', 'GA', ?, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', ?)`,
      )
      .run(
        `P-FIX${String(i).padStart(5, "0")}`,
        `sub-${i}`,
        JSON.stringify({ org }),
        org.toLowerCase(),
      );
  });
  return db;
}
const orgNorms = (db: ReturnType<typeof makeDb>) =>
  (db.raw.prepare("SELECT submission_id s, org_norm o FROM inquiries").all() as any[])
    .sort((a, b) => Number(a.s.slice(4)) - Number(b.s.slice(4)))
    .map((r) => r.o as string);

describe("normalizeOrg (TypeScript)", () => {
  it("treats case, every kind of whitespace and surrounding punctuation as insignificant", () => {
    const same = FIXTURES.slice(0, 13).filter((f) => !f.includes("-") && !f.includes("Inc"));
    for (const f of same) expect(normalizeOrg(f), JSON.stringify(f)).toBe("acme auto");
  });
  it("keeps inner punctuation and distinguishes different names", () => {
    expect(normalizeOrg("Acme - Auto")).toBe("acme - auto");
    expect(normalizeOrg("AT&T Dealers")).toBe("at&t dealers");
    expect(normalizeOrg("Acme Auto")).not.toBe(normalizeOrg("Acme Autos"));
  });
  it("empty and punctuation-only names normalize to empty", () => {
    for (const f of ["", "   ", "***", "(.)"]) expect(normalizeOrg(f)).toBe("");
  });
});

describe("migration 0005 org_norm backfill = TypeScript normalizeOrg (parity)", () => {
  it("agrees on every fixture, including NBSP, tabs, newlines and Unicode spaces", () => {
    const db = seeded(FIXTURES);
    db.raw.exec(MIGRATION);
    const got = orgNorms(db);
    FIXTURES.forEach((f, i) => expect(got[i], JSON.stringify(f)).toBe(normalizeOrg(f)));
  });

  it("is idempotent", () => {
    const db = seeded(FIXTURES);
    db.raw.exec(MIGRATION);
    const once = orgNorms(db);
    db.raw.exec(
      MIGRATION.slice(
        MIGRATION.indexOf("UPDATE inquiries SET org_norm"),
        MIGRATION.indexOf("-- audit_log:"),
      ),
    );
    expect(orgNorms(db)).toEqual(once);
  });

  it("tolerates rows without an org, corrupt details and manual quote rows with an org", () => {
    const db = makeDb("0004");
    const ins = db.raw.prepare(
      `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, created_at, updated_at, org_norm)
       VALUES (?, ?, ?, 'new', 'Pat', '(770) 555-0100', 'pat@example.com', 'GA', ?, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', 'stale')`,
    );
    ins.run("Q-NOORG001", "a", "quote", "{}");
    ins.run("Q-CORRUPT1", "b", "quote", "{not json");
    ins.run("QM-ORG0001", "c", "quote", JSON.stringify({ org: "  Fleet Co. " }));
    db.raw.exec(MIGRATION);
    const by = Object.fromEntries(
      (db.raw.prepare("SELECT id, org_norm o FROM inquiries").all() as any[]).map((r) => [
        r.id,
        r.o,
      ]),
    );
    expect(by).toEqual({ "Q-NOORG001": "", "Q-CORRUPT1": "", "QM-ORG0001": "fleet co" });
  });
});

describe("migration 0005 on a database at schema 0004", () => {
  const env = (db: ReturnType<typeof makeDb>): Env => ({
    DB: db,
    ALLOWED_ORIGIN: ORIGIN,
    ENVIRONMENT: "local",
    DEV_OWNER_EMAIL: "owner@example.com",
  });
  const get = async (e: Env, p: string): Promise<any> =>
    (await handle(new Request(`${ORIGIN}${p}`), e)).json();

  it("preserves every row and column, and existing records stay searchable and linked", async () => {
    const db = seeded(["Acme Auto", "Acme Auto", "Other Dealer"]);
    // a customer row with phone/email/name
    db.raw.exec(
      `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, created_at, updated_at, phone_norm, email_norm)
       VALUES ('Q-OLD00001','s-q','quote','new','Jordan Rivers','(770) 555-0142','jordan@example.com','Dallas, GA','{}','2026-01-02T00:00:00Z','2026-01-02T00:00:00Z','7705550142','jordan@example.com')`,
    );
    const before = db.raw.prepare("SELECT * FROM inquiries ORDER BY id").all() as any[];
    const e = env(db);
    // BEFORE: the schema guard blocks owner reads with a clear 503 (Worker ahead of its migration)
    expect((await handle(new Request(`${ORIGIN}/api/owner/inquiries`), e)).status).toBe(503);

    db.raw.exec(MIGRATION);

    const after = db.raw.prepare("SELECT * FROM inquiries ORDER BY id").all() as any[];
    expect(after.length).toBe(before.length);
    const strip = ({ org_norm: _o, ...rest }: any) => rest;
    expect(after.map(strip)).toEqual(before.map(strip));
    // the Worker now needs schema 6: apply 0006 (additive) before exercising the API
    db.raw.exec(readFileSync("worker/migrations/0006_scheduling.sql", "utf8"));
    db.raw.exec(readFileSync("worker/migrations/0007_quote_pricing.sql", "utf8"));
    db.raw.exec(readFileSync("worker/migrations/0008_opportunities.sql", "utf8"));
    db.raw.exec(readFileSync("worker/migrations/0009_memberships.sql", "utf8"));
    db.raw.exec(readFileSync("worker/migrations/0010_request_photos.sql", "utf8"));
    db.raw.exec(readFileSync("worker/migrations/0011_intake.sql", "utf8"));
    db.raw.exec(readFileSync("worker/migrations/0012_receipts_followups.sql", "utf8"));

    // search finds old records by name, org, email, phone
    const ids = async (q: string) =>
      (
        (await get(e, `/api/owner/inquiries?q=${encodeURIComponent(q)}&limit=25`))
          .inquiries as any[]
      )
        .map((i) => i.id)
        .sort();
    expect(await ids("jordan")).toEqual(["Q-OLD00001"]);
    expect(await ids("jordan@example.com")).toEqual(["Q-OLD00001"]);
    expect(await ids("770.555.0142")).toEqual(["Q-OLD00001"]);
    expect((await ids("acme")).length).toBe(2);
    expect((await ids("other dealer")).length).toBe(1);

    // the NBSP spelling now matches the plain one as the SAME organization
    const hist = await get(e, "/api/owner/inquiries/P-FIX00000/history");
    expect((hist.matches as any[]).map((m) => m.inquiry.id)).toEqual(["P-FIX00001"]);
    expect(hist.matches[0].matchedBy).toEqual(["organization"]);
  });

  it("adds settings + schema_meta (version 5) and allows the update_settings audit action", () => {
    const db = seeded(["Acme"]);
    db.raw.exec(
      "INSERT INTO audit_log (at, action, ref, detail) VALUES ('t','export_csv','','1 rows')",
    );
    db.raw.exec(MIGRATION);
    expect((db.raw.prepare("SELECT version v FROM schema_meta WHERE id = 1").get() as any).v).toBe(
      5,
    );
    expect(() => db.raw.exec("INSERT INTO schema_meta (id, version) VALUES (2, 9)")).toThrow();
    db.raw.exec("INSERT INTO settings (key, value) VALUES ('k','v')");
    db.raw.exec("INSERT INTO audit_log (at, action) VALUES ('t','update_settings')");
    expect(db.raw.prepare("SELECT action FROM audit_log ORDER BY id").all()).toEqual([
      { action: "export_csv" },
      { action: "update_settings" },
    ]);
    expect(() =>
      db.raw.exec("INSERT INTO audit_log (at, action) VALUES ('t','not_an_action')"),
    ).toThrow();
  });

  it("rollback removes the new tables and keeps inquiries", () => {
    const db = seeded(["Acme"]);
    db.raw.exec(MIGRATION);
    db.raw.exec("INSERT INTO audit_log (at, action) VALUES ('t','update_settings')");
    db.raw.exec(readFileSync("worker/migrations/rollback/0005_down.sql", "utf8"));
    expect(() => db.raw.prepare("SELECT * FROM settings").all()).toThrow();
    expect(() => db.raw.prepare("SELECT * FROM schema_meta").all()).toThrow();
    expect((db.raw.prepare("SELECT COUNT(*) n FROM inquiries").get() as any).n).toBe(1);
    expect((db.raw.prepare("SELECT COUNT(*) n FROM audit_log").get() as any).n).toBe(0);
    // and the migration can be applied again
    db.raw.exec(MIGRATION);
    expect((db.raw.prepare("SELECT version v FROM schema_meta").get() as any).v).toBe(5);
  });
});
