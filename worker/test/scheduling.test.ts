// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { handle } from "../src/index";
import { purgeExpired } from "../src/inquiries";
import { bookSlot, createPrivate, getVisitRow } from "../src/scheduling";
import { stagingFetch } from "../src/staging-entry";
import { hmacHex } from "../src/staging-auth";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

// All people, phones and addresses below are fictional.
const ORIGIN = "https://bobs.example";
type Raw = {
  exec(s: string): void;
  prepare(s: string): { all(...a: unknown[]): any[]; get(...a: unknown[]): any };
};
let env: Env;
const raw = () => (env.DB as unknown as { raw: Raw }).raw;
const one = (sql: string, ...a: unknown[]) =>
  raw()
    .prepare(sql)
    .get(...a);
const rows = (sql: string, ...a: unknown[]) =>
  raw()
    .prepare(sql)
    .all(...a);
const count = (t: string, where = "1") =>
  one(`SELECT COUNT(*) n FROM ${t} WHERE ${where}`).n as number;

const fetcher = (async (u: string | URL | Request) =>
  String(u).includes("turnstile")
    ? new Response(JSON.stringify({ success: true }))
    : new Response("", { status: 201 })) as typeof fetch;

/** The test clock (injected through Deps.now). */
let NOW = new Date("2026-12-07T15:00:00.000Z");
const deps = () => ({ fetcher, now: () => NOW });

beforeEach(() => {
  NOW = new Date("2026-12-07T15:00:00.000Z");
  env = {
    DB: makeDb(),
    ALLOWED_ORIGIN: ORIGIN,
    ENVIRONMENT: "local",
    DEV_OWNER_EMAIL: "owner@example.com",
    SUBMISSIONS_ENABLED: "true",
    TURNSTILE_SECRET: "t",
  };
  seq = 0;
});

let seq = 0;
const uid = () => `idem-${++seq}-${Math.random().toString(36).slice(2, 10)}`;

async function owner(method: string, path: string, body?: unknown, e: Env = env) {
  const headers: Record<string, string> = {};
  if (method !== "GET")
    Object.assign(headers, {
      origin: ORIGIN,
      "x-requested-with": "manager",
      "content-type": "application/json",
    });
  const res = await handle(
    new Request(`${ORIGIN}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }),
    e,
    deps(),
  );
  return { status: res.status, headers: res.headers, json: (await res.json()) as any };
}

let ip = 0;
async function pub(method: string, path: string, body?: unknown, e: Env = env) {
  const headers: Record<string, string> = { "cf-connecting-ip": `10.0.0.${++ip % 250}` };
  if (method !== "GET")
    Object.assign(headers, { origin: ORIGIN, "content-type": "application/json" });
  const res = await handle(
    new Request(`${ORIGIN}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }),
    e,
    deps(),
  );
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, json: JSON.parse(text) as any };
}

/* ------------------------------------------------------------------ fixtures */

const PARTNER = "PM-AAAAAAAA";
function addPartner(id = PARTNER, org = "Maple Court Apartments") {
  raw().exec(
    `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, created_at, updated_at, phone_norm, org_norm, origin, partner_stage)
     VALUES ('${id}','s-${id}','partnership','agreed','Pat Manager','(770) 555-0100','pat@example.com','Dallas, GA','{"org":"${org}"}','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z','7705550100','maple court apartments','manual','active')`,
  );
}
async function activate(id = PARTNER) {
  return (await owner("POST", `/api/owner/partners/${id}/community/activate`)).json.settings;
}

const SERVICE = {
  name: "Interior refresh",
  description: "Vacuum, wipe-down, windows.",
  suitability: "Cars and small SUVs.",
  priceCents: 6500,
  durationMin: 45,
  bufferMin: 15,
  setupMin: 0,
  packMin: 0,
};
const visitBody = (over: Record<string, unknown> = {}) => ({
  partnerId: PARTNER,
  localDate: "2026-12-11",
  startTime: "12:00",
  endTime: "16:00",
  deadlineLocalDate: "2026-12-09",
  deadlineTime: "18:00",
  service: SERVICE,
  publicArrival: "Park by the clubhouse.",
  idempotencyKey: uid(),
  ...over,
});
async function mkVisit(over: Record<string, unknown> = {}) {
  const r = await owner("POST", "/api/owner/visits", visitBody(over));
  expect(r.status, JSON.stringify(r.json)).toBe(201);
  return r.json.visit;
}
async function setup() {
  addPartner();
  const s = await activate();
  const visit = await mkVisit();
  return { cid: s.communityId as string, visit };
}

let phoneN = 0;
const reqBody = (slotIndex: number, over: Record<string, unknown> = {}) => ({
  slotIndex,
  name: "Zelda Zephyr",
  phone: `(770) 555-${String(2000 + ++phoneN)}`,
  vehicle: "Honda Civic",
  notes: "Dog hair please",
  suitableConfirmed: true,
  requestId: crypto.randomUUID(),
  turnstileToken: "ok",
  ...over,
});
const requestSlot = (cid: string, vid: string, slot: number, over: Record<string, unknown> = {}) =>
  pub("POST", `/api/public/community/${cid}/visits/${vid}/requests`, reqBody(slot, over));
const priv = (over: Record<string, unknown> = {}) => ({
  newCustomer: { name: "Pat Private", phone: "(770) 555-3001" },
  localDate: "2026-12-12",
  startTime: "10:00",
  durationMin: 60,
  vehicle: "Ford F-150",
  service: "Full detail",
  idempotencyKey: uid(),
  ...over,
});

/* ------------------------------------------------------------------ migration */

describe("migration 0006", () => {
  const MIG = readFileSync("worker/migrations/0006_scheduling.sql", "utf8");
  const DOWN = readFileSync("worker/migrations/rollback/0006_down.sql", "utf8");

  function at5() {
    const db = makeDb("0005");
    db.raw.exec(
      `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, created_at, updated_at, phone_norm, completed_service, completed_amount_cents, completed_on, partner_id)
       VALUES ('Q-OLD00001','s1','quote','completed','Jordan Rivers','(770) 555-0142','j@example.com','GA','{}','2026-01-02T00:00:00Z','2026-01-02T00:00:00Z','7705550142','Detail',12000,'2026-01-02',NULL),
              ('P-OLD00002','s2','partnership','agreed','Pat','(770) 555-0100','p@example.com','GA','{"org":"Acme"}','2026-01-02T00:00:00Z','2026-01-02T00:00:00Z','7705550100',NULL,NULL,NULL,NULL)`,
    );
    db.raw.exec("INSERT INTO settings (key, value) VALUES ('retention_mode','days')");
    db.raw.exec(
      "INSERT INTO audit_log (at, action, ref, detail) VALUES ('t1','export_csv','','1 rows'),('t2','update_settings','','x')",
    );
    return db;
  }

  it("is additive: keeps 0003-0005 data, bumps the version, widens the audit CHECK", () => {
    const db = at5();
    const before = db.raw.prepare("SELECT * FROM inquiries ORDER BY id").all() as any[];
    db.raw.exec(MIG);
    const after = db.raw.prepare("SELECT * FROM inquiries ORDER BY id").all() as any[];
    expect(after.length).toBe(2);
    for (const [i, b] of before.entries())
      for (const k of Object.keys(b)) expect((after[i] as any)[k], k).toEqual((b as any)[k]);
    expect((db.raw.prepare("SELECT version v FROM schema_meta").get() as any).v).toBe(6);
    expect(db.raw.prepare("SELECT action FROM audit_log ORDER BY id").all()).toEqual([
      { action: "export_csv" },
      { action: "update_settings" },
    ]);
    db.raw.exec("INSERT INTO audit_log (at, action) VALUES ('t','visit_create')");
    expect(() => db.raw.exec("INSERT INTO audit_log (at, action) VALUES ('t','nope')")).toThrow();
    expect((db.raw.prepare("SELECT COUNT(*) n FROM settings").get() as any).n).toBe(1);
  });

  it("enforces the unique indexes: community id, public ref, token hash, idempotency keys, active slot", () => {
    const db = at5();
    db.raw.exec(MIG);
    db.raw.exec("UPDATE inquiries SET community_id = 'ABC' WHERE id = 'P-OLD00002'");
    db.raw.exec("UPDATE inquiries SET community_id = NULL"); // NULLs never collide
    db.raw.exec("UPDATE inquiries SET community_id = 'X1' WHERE id='P-OLD00002'");
    expect(() =>
      db.raw.exec("UPDATE inquiries SET community_id = 'X1' WHERE id='Q-OLD00001'"),
    ).toThrow();
    db.raw.exec(
      `INSERT INTO visits (id, public_id, partner_id, local_date, start_at, end_at, deadline_at, service_json, slots_json, created_at, updated_at)
       VALUES ('V-1','pv1','P-OLD00002','2030-01-01','2030-01-01T17:00:00.000Z','2030-01-01T21:00:00.000Z','2029-12-30T00:00:00.000Z','{}','[]','t','t')`,
    );
    const ap = (id: string, ref: string, slot: number, status: string, extra = "NULL, NULL") =>
      db.raw.exec(
        `INSERT INTO appointments (id, kind, status, inquiry_id, visit_id, slot_index, start_at, end_at, local_date, public_ref, token_hash, idempotency_key, created_at, updated_at)
         VALUES ('${id}','community','${status}','Q-OLD00001','V-1',${slot},'2030-01-01T17:00:00.000Z','2030-01-01T17:45:00.000Z','2030-01-01','${ref}',${extra},'t','t')`,
      );
    ap("A-1", "BMD-1", 0, "requested", "'h1', 'k1'");
    expect(() => ap("A-2", "BMD-2", 0, "confirmed", "'h2', 'k2'")).toThrow(/UNIQUE/); // same active slot
    ap("A-3", "BMD-3", 0, "canceled", "'h3', 'k3'"); // inactive rows may share the slot
    expect(() => ap("A-4", "BMD-1", 1, "requested", "'h4', 'k4'")).toThrow(/UNIQUE/); // public_ref
    expect(() => ap("A-5", "BMD-5", 1, "requested", "'h1', 'k5'")).toThrow(/UNIQUE/); // token hash
    expect(() => ap("A-6", "BMD-6", 1, "requested", "'h6', 'k1'")).toThrow(/UNIQUE/); // idempotency
    expect(() =>
      db.raw.exec(
        "INSERT INTO appointments (id, kind, status, inquiry_id, start_at, end_at, local_date, public_ref, created_at, updated_at) VALUES ('A-7','community','requested','Q-OLD00001','a','b','d','R7','t','t')",
      ),
    ).toThrow(); // community needs visit + slot
  });

  it("rolls back cleanly (inquiries kept) and can be re-applied", () => {
    const db = at5();
    db.raw.exec(MIG);
    db.raw.exec("INSERT INTO audit_log (at, action) VALUES ('t3','visit_create')");
    db.raw.exec(DOWN);
    expect(() => db.raw.prepare("SELECT * FROM appointments").all()).toThrow();
    expect(() => db.raw.prepare("SELECT * FROM visits").all()).toThrow();
    expect((db.raw.prepare("SELECT version v FROM schema_meta").get() as any).v).toBe(5);
    expect((db.raw.prepare("SELECT COUNT(*) n FROM inquiries").get() as any).n).toBe(2);
    expect(
      (
        db.raw
          .prepare("SELECT completed_amount_cents c FROM inquiries WHERE id='Q-OLD00001'")
          .get() as any
      ).c,
    ).toBe(12000);
    expect((db.raw.prepare("SELECT COUNT(*) n FROM audit_log").get() as any).n).toBe(2);
    expect(() => db.raw.prepare("SELECT community_id FROM inquiries").all()).toThrow();
    db.raw.exec(MIG);
    expect((db.raw.prepare("SELECT version v FROM schema_meta").get() as any).v).toBe(6);
  });

  it("answers 503 schema_outdated on scheduling routes until applied", async () => {
    env.DB = makeDb("0005");
    expect((await owner("GET", "/api/owner/schedule?from=2026-12-01&to=2026-12-07")).status).toBe(
      503,
    );
    const r = await pub("GET", "/api/public/community/ABCDEFGHJKMN");
    expect(r.status).toBe(503);
    expect(r.json.code).toBe("schema_outdated");
  });
});

/* ------------------------------------------------------------------ community settings */

describe("community settings", () => {
  it("activate generates a stable random id once, idempotently; renaming never changes it", async () => {
    addPartner();
    addPartner("PM-BBBBBBBB", "Oak Ridge HOA");
    const a = await activate();
    expect(a.communityId).toMatch(/^[A-Z2-9]{12}$/);
    expect(a.communityId.toLowerCase()).not.toContain("maple");
    expect(a.enabled).toBe(true);
    expect(a.publicName).toBe("Maple Court Apartments");
    expect((await activate()).communityId).toBe(a.communityId);
    raw().exec(`UPDATE inquiries SET details = '{"org":"Totally New Name"}' WHERE id='${PARTNER}'`);
    const patched = await owner("PATCH", `/api/owner/partners/${PARTNER}/community`, {
      publicName: "Maple Court",
      publicWorkArea: "Lot B, behind the clubhouse",
      privateAccess: "Gate code 4455",
      permissionNotes: "Manager OK'd it",
      utilities: "Water at spigot",
      address: "1 Maple Way, Dallas, GA",
    });
    expect(patched.json.settings.communityId).toBe(a.communityId);
    expect((await activate()).communityId).toBe(a.communityId);
    const b = await owner("POST", "/api/owner/partners/PM-BBBBBBBB/community/activate");
    expect(b.json.settings.communityId).not.toBe(a.communityId);
  });

  it("validates lengths, rejects the id field, and refuses to enable before activation", async () => {
    addPartner();
    const p = (b: unknown) => owner("PATCH", `/api/owner/partners/${PARTNER}/community`, b);
    expect((await p({ publicName: "x".repeat(81) })).status).toBe(422);
    expect((await p({ privateAccess: "x".repeat(501) })).status).toBe(422);
    expect((await p({ communityId: "HACKHACKHACK" })).status).toBe(422);
    const r = await p({ enabled: true });
    expect(r.status).toBe(409);
    expect(r.json.code).toBe("bad_state");
    expect((await owner("GET", "/api/owner/partners/Q-NOPE0000/community")).status).toBe(404);
  });

  it("stores the reusable community service", async () => {
    expect((await owner("GET", "/api/owner/community-service")).json.service).toBeNull();
    expect(
      (await owner("PUT", "/api/owner/community-service", { ...SERVICE, name: "" })).status,
    ).toBe(422);
    const r = await owner("PUT", "/api/owner/community-service", SERVICE);
    expect(r.json.service.name).toBe("Interior refresh");
    expect((await owner("GET", "/api/owner/community-service")).json.service).toEqual(SERVICE);
  });
});

/* ------------------------------------------------------------------ visits + time rules */

describe("visits", () => {
  it("publishes as proposed with a snapshot of the service and the generated slots", async () => {
    const { visit } = await setup();
    expect(visit.status).toBe("proposed");
    expect(visit.slots.map((s: any) => s.startAt)).toEqual([
      "2026-12-11T17:00:00.000Z",
      "2026-12-11T18:00:00.000Z",
      "2026-12-11T19:00:00.000Z",
      "2026-12-11T20:00:00.000Z",
    ]);
    expect(visit.slots.at(-1).endAt).toBe("2026-12-11T20:45:00.000Z");
    expect(visit.service.priceCents).toBe(6500);
    expect(visit.available).toBe(4);
    expect(visit.deadlineAt).toBe("2026-12-09T23:00:00.000Z");
    expect(visit.publicId).toMatch(/^[A-Z2-9]{10}$/);
  });

  it("rejects bad input: no slots, past start, bad deadline, nonexistent DST time, unknown or inactive partner", async () => {
    addPartner();
    await activate();
    const post = (o: Record<string, unknown>) => owner("POST", "/api/owner/visits", visitBody(o));
    expect((await post({ endTime: "12:30" })).json.message).toMatch(/No full appointment/);
    expect((await post({ localDate: "2026-12-01", deadlineLocalDate: "2026-11-30" })).status).toBe(
      422,
    );
    expect((await post({ deadlineLocalDate: "2026-12-11", deadlineTime: "13:00" })).status).toBe(
      422,
    );
    expect((await post({ deadlineLocalDate: "2026-12-06" })).status).toBe(422); // already past
    expect((await post({ endTime: "11:00" })).status).toBe(422);
    const dst = await post({
      localDate: "2027-03-14",
      startTime: "02:30",
      endTime: "05:00",
      deadlineLocalDate: "2027-03-10",
    });
    expect(dst.status).toBe(422);
    expect(dst.json.message).toMatch(/does not exist/);
    expect((await post({ partnerId: "PM-ZZZZZZZZ" })).status).toBe(404);
    addPartner("PM-CCCCCCCC", "Inactive Org");
    expect((await post({ partnerId: "PM-CCCCCCCC" })).json.code).toBe("bad_state");
    expect(count("visits")).toBe(0);
  });

  it("handles the DST days: 2027-03-14 (23h) and 2026-11-01 (25h), slots never beyond the window", async () => {
    addPartner();
    await activate();
    const spring = await mkVisit({
      localDate: "2027-03-14",
      startTime: "12:00",
      endTime: "15:50",
      deadlineLocalDate: "2027-03-12",
    });
    expect(spring.startAt).toBe("2027-03-14T16:00:00.000Z"); // EDT = UTC-4
    for (const s of spring.slots) {
      expect(s.startAt >= spring.startAt).toBe(true);
      expect(s.endAt <= spring.endAt).toBe(true);
    }
    NOW = new Date("2026-10-20T12:00:00.000Z");
    const fall = await mkVisit({
      localDate: "2026-11-01",
      startTime: "12:00",
      endTime: "16:00",
      deadlineLocalDate: "2026-10-30",
    });
    expect(fall.startAt).toBe("2026-11-01T17:00:00.000Z"); // EST = UTC-5
    const amb = await owner(
      "POST",
      "/api/owner/appointments",
      priv({ localDate: "2026-11-01", startTime: "01:30" }),
    );
    expect(amb.status).toBe(422);
    expect(amb.json.message).toMatch(/twice/);
    const non = await owner(
      "POST",
      "/api/owner/appointments",
      priv({ localDate: "2027-03-14", startTime: "02:30" }),
    );
    expect(non.status).toBe(422);
    expect(count("appointments")).toBe(0);
  });

  it("preview returns the server's slots and the conflicts; create is idempotent", async () => {
    const { visit } = await setup();
    const { idempotencyKey: _k, ...pv } = visitBody({ startTime: "11:00", endTime: "13:00" });
    const prev = await owner("POST", "/api/owner/visits/preview", pv);
    expect(prev.json.slots.length).toBe(2);
    expect(prev.json.conflicts.length).toBe(1);
    expect(prev.json.conflicts[0]).toMatch(/community visit/);
    const key = uid();
    const a = await owner(
      "POST",
      "/api/owner/visits",
      visitBody({ localDate: "2026-12-18", deadlineLocalDate: "2026-12-16", idempotencyKey: key }),
    );
    const b = await owner(
      "POST",
      "/api/owner/visits",
      visitBody({ localDate: "2026-12-18", deadlineLocalDate: "2026-12-16", idempotencyKey: key }),
    );
    expect(a.status).toBe(201);
    expect(b.json.visit.id).toBe(a.json.visit.id);
    expect(count("visits")).toBe(2);
    expect(visit.id).not.toBe(a.json.visit.id);
  });

  it("can be edited only while it has no active appointments", async () => {
    const { cid, visit } = await setup();
    const ok = await owner("PATCH", `/api/owner/visits/${visit.id}`, {
      endTime: "17:00",
      deadlineTime: "12:00",
    });
    expect(ok.status).toBe(200);
    expect(ok.json.visit.slots.length).toBe(5);
    expect(one("SELECT rev FROM visits").rev).toBe(1);
    const r = await requestSlot(cid, visit.publicId, 0);
    expect(r.status).toBe(201);
    const blocked = await owner("PATCH", `/api/owner/visits/${visit.id}`, { endTime: "18:00" });
    expect(blocked.status).toBe(409);
    expect(blocked.json.message).toMatch(/already has requests/);
    // once the request is gone (canceled) it can be edited again
    const appt = one("SELECT id FROM appointments").id;
    await owner("POST", `/api/owner/appointments/${appt}/cancel`);
    expect(
      (await owner("PATCH", `/api/owner/visits/${visit.id}`, { endTime: "18:00" })).status,
    ).toBe(200);
  });
});

/* ------------------------------------------------------------------ overlap protection */

describe("overlap protection", () => {
  it("private vs private: overlap refused, adjacent allowed, reschedules are checked", async () => {
    const a = await owner("POST", "/api/owner/appointments", priv());
    expect(a.status).toBe(201);
    expect(a.json.appointment.status).toBe("confirmed");
    const over = await owner(
      "POST",
      "/api/owner/appointments",
      priv({ startTime: "10:30", newCustomer: { name: "B", phone: "(770) 555-3002" } }),
    );
    expect(over.status).toBe(409);
    expect(over.json.code).toBe("conflict");
    expect(over.json.message).toMatch(/10:00 AM to 11:00 AM/);
    expect(count("inquiries")).toBe(1); // the refused request created no customer
    const adj = await owner(
      "POST",
      "/api/owner/appointments",
      priv({ startTime: "11:00", newCustomer: { name: "B", phone: "(770) 555-3002" } }),
    );
    expect(adj.status).toBe(201);
    const before = await owner(
      "POST",
      "/api/owner/appointments",
      priv({ startTime: "09:00", newCustomer: { name: "C", phone: "(770) 555-3003" } }),
    );
    expect(before.status).toBe(201); // ends exactly at 10:00
    // reschedule into a taken time
    const moved = await owner("PATCH", `/api/owner/appointments/${before.json.appointment.id}`, {
      startTime: "10:30",
    });
    expect(moved.status).toBe(409);
    const fine = await owner("PATCH", `/api/owner/appointments/${before.json.appointment.id}`, {
      startTime: "13:00",
      durationMin: 30,
    });
    expect(fine.json.appointment.startAt).toBe("2026-12-12T18:00:00.000Z");
    expect(fine.json.appointment.endAt).toBe("2026-12-12T18:30:00.000Z");
    // a time block participates too
    const blk = await owner("POST", "/api/owner/blocks", {
      localDate: "2026-12-12",
      startTime: "14:00",
      endTime: "15:00",
      notes: "Lunch",
      idempotencyKey: uid(),
    });
    expect(blk.status).toBe(201);
    expect(
      (
        await owner(
          "POST",
          "/api/owner/appointments",
          priv({ startTime: "14:30", newCustomer: { name: "D", phone: "(770) 555-3004" } }),
        )
      ).status,
    ).toBe(409);
  });

  it("private vs community visit, and visit vs visit (proposed or confirmed), adjacent allowed", async () => {
    const { visit } = await setup(); // 2026-12-11 12:00-16:00
    const day = { localDate: "2026-12-11" };
    expect(
      (await owner("POST", "/api/owner/appointments", priv({ ...day, startTime: "12:30" }))).status,
    ).toBe(409);
    expect(
      (
        await owner(
          "POST",
          "/api/owner/appointments",
          priv({
            ...day,
            startTime: "11:30",
            durationMin: 60,
            newCustomer: { name: "B", phone: "(770) 555-3002" },
          }),
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await owner(
          "POST",
          "/api/owner/appointments",
          priv({ ...day, startTime: "16:00", newCustomer: { name: "C", phone: "(770) 555-3003" } }),
        )
      ).status,
    ).toBe(201); // adjacent after
    expect(
      (
        await owner(
          "POST",
          "/api/owner/appointments",
          priv({ ...day, startTime: "11:00", newCustomer: { name: "D", phone: "(770) 555-3004" } }),
        )
      ).status,
    ).toBe(201); // ends 12:00
    // two proposed visits overlap
    const vv = await owner(
      "POST",
      "/api/owner/visits",
      visitBody({ startTime: "15:00", endTime: "17:00" }),
    );
    expect(vv.status).toBe(409);
    expect(vv.json.code).toBe("conflict");
    // a new visit adjacent to the private appointment at 16:00 is also refused only if it overlaps it
    addPartner("PM-BBBBBBBB", "Oak Ridge HOA");
    await owner("POST", "/api/owner/partners/PM-BBBBBBBB/community/activate");
    expect(
      (
        await owner(
          "POST",
          "/api/owner/visits",
          visitBody({ partnerId: "PM-BBBBBBBB", startTime: "16:30", endTime: "18:00" }),
        )
      ).status,
    ).toBe(409); // overlaps the 16:00-17:00 private job
    expect(
      (
        await owner(
          "POST",
          "/api/owner/visits",
          visitBody({ partnerId: "PM-BBBBBBBB", startTime: "17:00", endTime: "19:00" }),
        )
      ).status,
    ).toBe(201); // adjacent
    // a confirmed visit still blocks
    await owner("POST", `/api/owner/visits/${visit.id}/confirm`);
    expect(
      (
        await owner(
          "POST",
          "/api/owner/visits",
          visitBody({
            partnerId: "PM-BBBBBBBB",
            startTime: "13:00",
            endTime: "14:30",
            idempotencyKey: uid(),
          }),
        )
      ).status,
    ).toBe(409);
  });

  it("a closed or expired visit releases its window", async () => {
    const { visit } = await setup();
    const t = { localDate: "2026-12-11", startTime: "13:00" };
    expect((await owner("POST", "/api/owner/appointments", priv(t))).status).toBe(409);
    await owner("POST", `/api/owner/visits/${visit.id}/close`);
    expect((await owner("POST", "/api/owner/appointments", priv(t))).status).toBe(201);
  });

  it("an unmaterialized expired proposal does not block (before any lazy expiry ran)", async () => {
    const { visit } = await setup();
    NOW = new Date("2026-12-10T12:00:00.000Z"); // past the deadline (2026-12-09 23:00Z)
    expect(one("SELECT status FROM visits").status).toBe("proposed"); // still unmaterialized
    const a = await createPrivate(
      env,
      { ...priv({ localDate: "2026-12-11", startTime: "13:00" }), customerOnly: undefined } as any,
      NOW.toISOString(),
    );
    expect(a.status).toBe("confirmed");
    const v = await getVisitRow(env, visit.id);
    await expect(
      bookSlot(env, {
        visit: v!,
        slotIndex: 0,
        customer: { newCustomer: { name: "X", phone: "(770) 555-4000" } },
        vehicle: "Car",
        vehicleColor: "",
        notes: "",
        idempotencyKey: uid(),
        withToken: true,
        now: NOW.toISOString(),
      }),
    ).rejects.toMatchObject({ code: "deadline_passed" });
  });

  it("concurrent writes: exactly one of N overlapping private appointments wins", async () => {
    const rs = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        owner(
          "POST",
          "/api/owner/appointments",
          priv({
            startTime: `10:${String(i * 5).padStart(2, "0")}`,
            newCustomer: { name: `N${i}`, phone: `(770) 555-31${String(i).padStart(2, "0")}` },
          }),
        ),
      ),
    );
    expect(rs.filter((r) => r.status === 201).length).toBe(1);
    expect(rs.filter((r) => r.status === 409).length).toBe(7);
    expect(count("appointments")).toBe(1);
    expect(count("inquiries")).toBe(1); // no orphan customers from the losers
  });

  it("concurrent: a private appointment and a visit for the same window cannot both win", async () => {
    addPartner();
    await activate();
    const [a, b] = await Promise.all([
      owner(
        "POST",
        "/api/owner/appointments",
        priv({ localDate: "2026-12-11", startTime: "13:00" }),
      ),
      owner("POST", "/api/owner/visits", visitBody()),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
  });
});

/* ------------------------------------------------------------------ resident requests */

describe("resident requests", () => {
  it("creates a provisional request: token once, hash only, customer linked to the partnership", async () => {
    const { cid, visit } = await setup();
    const r = await requestSlot(cid, visit.publicId, 1, {
      name: "Zelda Zephyr",
      phone: "770-555-9001",
    });
    expect(r.status).toBe(201);
    expect(r.json.ok).toBe(true);
    expect(r.json.status).toBe("requested");
    expect(r.json.ref).toMatch(/^BMD-[A-Z0-9]{5}$/);
    expect(r.json.statusToken.length).toBeGreaterThanOrEqual(30);
    const a = one("SELECT * FROM appointments");
    expect(a.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.token_hash).not.toBe(r.json.statusToken);
    expect(JSON.stringify(rows("SELECT * FROM appointments"))).not.toContain(r.json.statusToken);
    expect(a.start_at).toBe("2026-12-11T18:00:00.000Z");
    expect(a.slot_index).toBe(1);
    const c = one("SELECT * FROM inquiries WHERE id = ?", a.inquiry_id);
    expect(c).toMatchObject({
      kind: "quote",
      partner_id: PARTNER,
      phone_norm: "7705559001",
      lead_source: "partner",
      status: "contacted",
    });
    // it is on the partnership's activity but counts no revenue and is not completed
    const act = await owner("GET", `/api/owner/inquiries/${PARTNER}/partner`);
    expect(act.json.activity.associatedCount).toBe(1);
    expect(act.json.activity.revenueCents).toBe(0);
    // slot shown as taken publicly
    const pv = await pub("GET", `/api/public/community/${cid}/visits/${visit.publicId}`);
    expect(pv.json.visit.slots.map((s: any) => s.available)).toEqual([true, false, true, true]);
  });

  it("only name, phone and vehicle are required; bad input is rejected without writes", async () => {
    const { cid, visit } = await setup();
    const url = `/api/public/community/${cid}/visits/${visit.publicId}/requests`;
    const min = {
      slotIndex: 0,
      name: "A",
      phone: "(770) 555-1111",
      vehicle: "Car",
      suitableConfirmed: true,
      requestId: crypto.randomUUID(),
      turnstileToken: "ok",
    };
    expect((await pub("POST", url, min)).status).toBe(201);
    for (const bad of [
      { ...min, requestId: crypto.randomUUID(), phone: "123" },
      { ...min, requestId: crypto.randomUUID(), name: "" },
      { ...min, requestId: crypto.randomUUID(), vehicle: "" },
      { ...min, requestId: "not-a-uuid" },
      { ...min, requestId: crypto.randomUUID(), slotIndex: 1, extra: 1 },
      { ...min, requestId: crypto.randomUUID(), slotIndex: 99 },
      { ...min, requestId: crypto.randomUUID(), slotIndex: 1, notes: "x".repeat(201) },
    ]) {
      const r = await pub("POST", url, bad);
      expect([400, 422], JSON.stringify(bad)).toContain(r.status);
    }
    expect(count("appointments")).toBe(1);
  });

  it("the suitability acknowledgment is enforced by the server, not only by the checkbox", async () => {
    const { cid, visit } = await setup(); // SERVICE has suitability guidance
    const url = `/api/public/community/${cid}/visits/${visit.publicId}/requests`;
    const body = (over: Record<string, unknown> = {}) => {
      const { suitableConfirmed: _drop, ...rest } = reqBody(1);
      void _drop;
      return { ...rest, ...over };
    };
    for (const over of [{}, { suitableConfirmed: false }]) {
      const r = await pub("POST", url, body(over));
      expect(r.status).toBe(422);
      expect(r.json.code).toBe("invalid");
    }
    expect(count("appointments")).toBe(0);
    expect(count("inquiries", "kind = 'quote'")).toBe(0);
    expect((await pub("POST", url, body({ suitableConfirmed: true }))).status).toBe(201);
    // a service without guidance needs no acknowledgment
    const plain = await mkVisit({
      localDate: "2026-12-14",
      deadlineLocalDate: "2026-12-12",
      service: { ...SERVICE, suitability: "" },
    });
    const url2 = `/api/public/community/${cid}/visits/${plain.publicId}/requests`;
    expect((await pub("POST", url2, body())).status).toBe(201);
  });

  it("competing requests for one slot: exactly one wins, no duplicates or partial rows", async () => {
    const { cid, visit } = await setup();
    const rs = await Promise.all(
      Array.from({ length: 10 }, () => requestSlot(cid, visit.publicId, 2)),
    );
    expect(rs.filter((r) => r.status === 201).length).toBe(1);
    const lost = rs.filter((r) => r.status !== 201);
    expect(lost.length).toBe(9);
    for (const l of lost) {
      expect(l.status).toBe(409);
      expect(l.json.code).toBe("slot_taken");
      expect(l.json.statusToken).toBeUndefined();
    }
    expect(count("appointments")).toBe(1);
    expect(count("inquiries", "kind = 'quote'")).toBe(1); // no orphan customers from the 9 losers
    expect(
      one(
        "SELECT COUNT(*) n FROM appointments a LEFT JOIN inquiries i ON i.id = a.inquiry_id WHERE i.id IS NULL",
      ).n,
    ).toBe(0);
  });

  it("different slots in parallel all succeed; the same phone never duplicates the customer", async () => {
    const { cid, visit } = await setup();
    const phone = "(770) 555-8000";
    const rs = await Promise.all(
      [0, 1, 2, 3].map((s) => requestSlot(cid, visit.publicId, s, { phone })),
    );
    expect(rs.map((r) => r.status)).toEqual([201, 201, 201, 201]);
    expect(count("inquiries", "kind = 'quote'")).toBe(1);
    expect(new Set(rows("SELECT inquiry_id FROM appointments").map((r) => r.inquiry_id)).size).toBe(
      1,
    );
  });

  it("a retry with the same requestId replays the result: no duplicate customer or appointment", async () => {
    const { cid, visit } = await setup();
    const body = reqBody(0);
    const url = `/api/public/community/${cid}/visits/${visit.publicId}/requests`;
    const a = await pub("POST", url, body);
    const b = await pub("POST", url, { ...body, turnstileToken: "" }); // a replay needs no fresh spam token
    expect(a.status).toBe(201);
    expect(b.status).toBe(200);
    expect(b.json.ref).toBe(a.json.ref);
    expect(count("appointments")).toBe(1);
    expect(count("inquiries", "kind = 'quote'")).toBe(1);
    // the replay returned a fresh token (only the hash is stored); it works, the old one is retired
    expect((await pub("POST", "/api/public/status", { token: b.json.statusToken })).status).toBe(
      200,
    );
    expect((await pub("POST", "/api/public/status", { token: a.json.statusToken })).status).toBe(
      404,
    );
    // a DIFFERENT requestId for the taken slot is slot_taken
    const c = await requestSlot(cid, visit.publicId, 0, {
      phone: body.phone,
      name: "Someone Else",
    });
    expect(c.json.code).toBe("slot_taken");
    expect(count("appointments")).toBe(1);
  });

  it("manual owner reservation and a public request race for the same slot: one wins", async () => {
    const { cid, visit } = await setup();
    const manual = () =>
      owner("POST", `/api/owner/visits/${visit.id}/reservations`, {
        slotIndex: 0,
        newCustomer: { name: "Walk Up", phone: "(770) 555-7000" },
        vehicle: "Mazda 3",
        idempotencyKey: uid(),
      });
    const [m, p] = await Promise.all([manual(), requestSlot(cid, visit.publicId, 0)]);
    expect([m.status, p.status].sort()).toEqual([201, 409]);
    expect(count("appointments")).toBe(1);
    // and the other way round, once taken
    expect((await manual()).json.code).toBe("slot_taken");
    expect((await requestSlot(cid, visit.publicId, 0)).json.code).toBe("slot_taken");
    // a manual reservation has no status token
    const ap = one("SELECT * FROM appointments");
    if (m.status === 201) expect(ap.token_hash).toBeNull();
    expect(count("inquiries", "kind = 'quote'")).toBe(1);
  });

  it("manual reservation can link an existing customer and is idempotent", async () => {
    const { visit } = await setup();
    const c = await owner(
      "POST",
      "/api/owner/appointments",
      priv({ localDate: "2026-12-20", startTime: "09:00" }),
    );
    const inquiryId = c.json.appointment.inquiryId;
    const key = uid();
    const body = { slotIndex: 3, inquiryId, vehicle: "Truck", idempotencyKey: key };
    const a = await owner("POST", `/api/owner/visits/${visit.id}/reservations`, body);
    const b = await owner("POST", `/api/owner/visits/${visit.id}/reservations`, body);
    expect(a.status).toBe(201);
    expect(b.status).toBe(200);
    expect(b.json.appointment.id).toBe(a.json.appointment.id);
    expect(a.json.appointment.inquiryId).toBe(inquiryId);
    expect(
      (
        await owner("POST", `/api/owner/visits/${visit.id}/reservations`, {
          ...body,
          idempotencyKey: uid(),
          inquiryId: "Q-NOPE0000",
          slotIndex: 1,
        })
      ).status,
    ).toBe(404);
    expect(count("appointments", "kind='community'")).toBe(1);
  });

  it("a public request is refused for closed visits, unknown ids and (turnstile) failures, with no rows", async () => {
    const { cid, visit } = await setup();
    expect((await requestSlot(cid, "ZZZZZZZZZZ", 0)).status).toBe(404);
    expect((await requestSlot("ZZZZZZZZZZZZ", visit.publicId, 0)).status).toBe(404);
    const failing = { ...env } as Env;
    const failFetcher = (async () =>
      new Response(
        JSON.stringify({ success: false, "error-codes": ["invalid-input-response"] }),
      )) as typeof fetch;
    const res = await handle(
      new Request(`${ORIGIN}/api/public/community/${cid}/visits/${visit.publicId}/requests`, {
        method: "POST",
        headers: {
          origin: ORIGIN,
          "content-type": "application/json",
          "cf-connecting-ip": "1.1.1.1",
        },
        body: JSON.stringify(reqBody(0)),
      }),
      failing,
      { fetcher: failFetcher, now: () => NOW },
    );
    expect(res.status).toBe(403);
    expect(count("appointments")).toBe(0);
    expect(count("inquiries", "kind='quote'")).toBe(0);
    await owner("POST", `/api/owner/visits/${visit.id}/close`);
    const r = await requestSlot(cid, visit.publicId, 0);
    expect(r.status).toBe(409);
    expect(r.json.code).toBe("visit_closed");
    expect(count("appointments")).toBe(0);
  });

  it("origin and sign-in rules match POST /api/inquiries", async () => {
    const { cid, visit } = await setup();
    const url = `/api/public/community/${cid}/visits/${visit.publicId}/requests`;
    const noOrigin = await handle(
      new Request(`${ORIGIN}${url}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(reqBody(0)),
      }),
      env,
      deps(),
    );
    expect(noOrigin.status).toBe(403);
    const gated = {
      ...env,
      REQUIRE_ACCESS_FOR_PUBLIC: "true",
      DEV_OWNER_EMAIL: undefined,
      ENVIRONMENT: "production",
    } as unknown as Env;
    expect((await pub("POST", url, reqBody(0), gated)).status).toBe(401);
    expect((await pub("GET", `/api/public/community/${cid}`, undefined, gated)).status).toBe(401);
    expect(count("appointments")).toBe(0);
  });
});

/* ------------------------------------------------------------------ confirm / close / deadline */

describe("visit decisions", () => {
  it("one requested appointment can be confirmed (no minimum)", async () => {
    const { cid, visit } = await setup();
    await requestSlot(cid, visit.publicId, 1);
    const r = await owner("POST", `/api/owner/visits/${visit.id}/confirm`);
    expect(r.status).toBe(200);
    expect(r.json.visit.status).toBe("confirmed");
    expect(r.json.visit.appointments.map((a: any) => a.status)).toEqual(["confirmed"]);
    expect(one("SELECT status FROM inquiries WHERE kind='quote'").status).toBe("agreed");
  });

  it("confirm converts every requested appointment; a second confirm is bad_state and changes nothing", async () => {
    const { cid, visit } = await setup();
    for (const s of [0, 1, 2]) await requestSlot(cid, visit.publicId, s);
    await owner(
      "POST",
      `/api/owner/appointments/${one("SELECT id FROM appointments WHERE slot_index=2").id}/cancel`,
    );
    const r = await owner("POST", `/api/owner/visits/${visit.id}/confirm`);
    expect(r.json.visit.appointments.map((a: any) => `${a.slotIndex}:${a.status}`)).toEqual([
      "0:confirmed",
      "1:confirmed",
      "2:canceled",
    ]);
    const snap =
      JSON.stringify(rows("SELECT * FROM appointments ORDER BY id")) +
      JSON.stringify(rows("SELECT * FROM visits"));
    const again = await owner("POST", `/api/owner/visits/${visit.id}/confirm`);
    expect(again.status).toBe(409);
    expect(again.json.code).toBe("bad_state");
    expect(
      JSON.stringify(rows("SELECT * FROM appointments ORDER BY id")) +
        JSON.stringify(rows("SELECT * FROM visits")),
    ).toBe(snap);
  });

  it("booking after early confirmation is immediately confirmed", async () => {
    const { cid, visit } = await setup();
    await owner("POST", `/api/owner/visits/${visit.id}/confirm`); // zero requests: still the owner's call
    const r = await requestSlot(cid, visit.publicId, 3);
    expect(r.json.status).toBe("confirmed");
    const st = await pub("POST", "/api/public/status", { token: r.json.statusToken });
    expect(st.json.status).toBe("confirmed");
    expect(st.json.visitStatus).toBe("confirmed");
    expect(st.json.arrival).toBe("Park by the clubhouse.");
  });

  it("a visit with no parking text of its own shows the community's default on the visit page and the confirmed status", async () => {
    addPartner();
    const s = await activate();
    const cid = s.communityId as string;
    raw().exec(
      `UPDATE inquiries SET public_arrival = 'Park in the visitor spaces by the pool.' WHERE id = '${PARTNER}'`,
    );
    const visit = await mkVisit({ publicArrival: "" });
    const page = await pub("GET", `/api/public/community/${cid}/visits/${visit.publicId}`);
    expect(page.json.visit.arrival).toBe("Park in the visitor spaces by the pool.");
    await owner("POST", `/api/owner/visits/${visit.id}/confirm`);
    const r = await requestSlot(cid, visit.publicId, 0);
    const st = await pub("POST", "/api/public/status", { token: r.json.statusToken });
    expect(st.json.status).toBe("confirmed");
    expect(st.json.arrival).toBe("Park in the visitor spaces by the pool.");
  });

  it("close without confirming: requests become not_proceeding, the window is released", async () => {
    const { cid, visit } = await setup();
    const r = await requestSlot(cid, visit.publicId, 0);
    const c = await owner("POST", `/api/owner/visits/${visit.id}/close`);
    expect(c.json.visit.status).toBe("closed");
    expect(c.json.visit.closeReason).toBe("owner_closed");
    expect(c.json.visit.appointments[0].status).toBe("not_proceeding");
    const st = await pub("POST", "/api/public/status", { token: r.json.statusToken });
    expect(st.json.status).toBe("not_proceeding");
    expect(st.json.visitStatus).toBe("closed");
    expect(st.json.arrival).toBe("");
    expect((await owner("POST", `/api/owner/visits/${visit.id}/close`)).json.code).toBe(
      "bad_state",
    );
    expect((await owner("POST", `/api/owner/visits/${visit.id}/confirm`)).json.code).toBe(
      "bad_state",
    );
  });

  it("missed deadline: lazily closed (deadline), requests not_proceeding, never auto-confirmed", async () => {
    const { cid, visit } = await setup();
    const r = await requestSlot(cid, visit.publicId, 0);
    NOW = new Date("2026-12-09T23:00:00.000Z"); // == deadline: due
    const pv = await pub("GET", `/api/public/community/${cid}`);
    expect(pv.json.visits).toEqual([]);
    const v = one("SELECT * FROM visits");
    expect(v.status).toBe("closed");
    expect(v.close_reason).toBe("deadline");
    expect(one("SELECT status FROM appointments").status).toBe("not_proceeding");
    const one_ = await pub("GET", `/api/public/community/${cid}/visits/${visit.publicId}`);
    expect(one_.json.visit.status).toBe("expired");
    expect(one_.json.visit.bookingOpen).toBe(false);
    expect(
      (await pub("POST", "/api/public/status", { token: r.json.statusToken })).json.visitStatus,
    ).toBe("expired");
    const late = await requestSlot(cid, visit.publicId, 1);
    expect(late.json.code).toBe("visit_closed");
    const conf = await owner("POST", `/api/owner/visits/${visit.id}/confirm`);
    expect(conf.json.code).toBe("deadline_passed");
    expect(one("SELECT status FROM visits").status).toBe("closed");
  });

  it("owner reads also materialize the deadline, and confirming right at the deadline is refused", async () => {
    const { visit } = await setup();
    NOW = new Date("2026-12-09T23:00:00.000Z");
    const r = await owner("POST", `/api/owner/visits/${visit.id}/confirm`);
    expect(r.status).toBe(409);
    expect(r.json.code).toBe("deadline_passed");
    NOW = new Date("2026-12-10T10:00:00.000Z");
    const list = await owner("GET", "/api/owner/visits");
    expect(list.json.visits[0].closeReason).toBe("deadline");
  });

  it("a fully reserved visit stops taking requests and reports no availability", async () => {
    const { cid, visit } = await setup();
    for (const s of [0, 1, 2, 3])
      expect((await requestSlot(cid, visit.publicId, s)).status).toBe(201);
    const pv = await pub("GET", `/api/public/community/${cid}/visits/${visit.publicId}`);
    expect(pv.json.visit.bookingOpen).toBe(false);
    expect(pv.json.visit.slots.every((s: any) => !s.available)).toBe(true);
    expect((await requestSlot(cid, visit.publicId, 2)).json.code).toBe("slot_taken");
    const ov = await owner("GET", `/api/owner/visits/${visit.id}`);
    expect(ov.json.visit).toMatchObject({ reserved: 4, available: 0 });
  });

  it("cancel confirmed visit: appointments canceled (kept as history), window released; proposed cannot be canceled", async () => {
    const { cid, visit } = await setup();
    await requestSlot(cid, visit.publicId, 0);
    expect((await owner("POST", `/api/owner/visits/${visit.id}/cancel`)).json.code).toBe(
      "bad_state",
    );
    await owner("POST", `/api/owner/visits/${visit.id}/confirm`);
    const r = await owner("POST", `/api/owner/visits/${visit.id}/cancel`);
    expect(r.json.visit.status).toBe("canceled");
    expect(r.json.visit.closeReason).toBe("owner_canceled");
    expect(r.json.visit.appointments[0].status).toBe("canceled");
    expect(count("appointments")).toBe(1);
    expect(
      (
        await owner(
          "POST",
          "/api/owner/appointments",
          priv({ localDate: "2026-12-11", startTime: "13:00" }),
        )
      ).status,
    ).toBe(201);
  });

  it("another visit for the same community gets a new visit id but the same community id", async () => {
    const { cid, visit } = await setup();
    const v2 = await mkVisit({ localDate: "2026-12-18", deadlineLocalDate: "2026-12-16" });
    expect(v2.publicId).not.toBe(visit.publicId);
    const pc = await pub("GET", `/api/public/community/${cid}`);
    expect(pc.json.communityId).toBe(cid);
    expect(pc.json.visits.map((v: any) => v.visitId)).toEqual([visit.publicId, v2.publicId]);
    expect(pc.json.contactPhone).toMatch(/\d{3}\) \d{3}-\d{4}/);
  });

  it("moves a resident booking to another free slot; taken slots refuse", async () => {
    const { cid, visit } = await setup();
    await requestSlot(cid, visit.publicId, 0);
    await requestSlot(cid, visit.publicId, 1);
    const id = one("SELECT id FROM appointments WHERE slot_index = 0").id;
    expect(
      (await owner("POST", `/api/owner/appointments/${id}/move`, { slotIndex: 1 })).json.code,
    ).toBe("slot_taken");
    const ok = await owner("POST", `/api/owner/appointments/${id}/move`, { slotIndex: 3 });
    expect(ok.json.appointment.slotIndex).toBe(3);
    expect(ok.json.appointment.startAt).toBe("2026-12-11T20:00:00.000Z");
    expect(
      (await owner("POST", `/api/owner/appointments/${id}/move`, { slotIndex: 9 })).status,
    ).toBe(422);
  });
});

/* ------------------------------------------------------------------ private appointments + customers */

describe("private appointments and customers", () => {
  it("find-or-creates the customer by phone (never by name) and arranges the inquiry", async () => {
    const a = await owner("POST", "/api/owner/appointments", priv());
    const cust = one("SELECT * FROM inquiries");
    expect(cust).toMatchObject({
      kind: "quote",
      origin: "manual",
      status: "agreed",
      phone_norm: "7705553001",
    });
    // same phone, different name: same person
    const b = await owner(
      "POST",
      "/api/owner/appointments",
      priv({
        localDate: "2026-12-14",
        newCustomer: { name: "Different Name", phone: "+1 770.555.3001" },
      }),
    );
    expect(b.json.appointment.inquiryId).toBe(a.json.appointment.inquiryId);
    // same name, different phone: different person
    const c = await owner(
      "POST",
      "/api/owner/appointments",
      priv({
        localDate: "2026-12-15",
        newCustomer: { name: "Pat Private", phone: "(770) 555-3999" },
      }),
    );
    expect(c.json.appointment.inquiryId).not.toBe(a.json.appointment.inquiryId);
    expect(count("inquiries")).toBe(2);
  });

  it("from an existing website inquiry: status moves to agreed; a requested quote date is not an appointment", async () => {
    raw().exec(
      `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, created_at, updated_at, phone_norm)
       VALUES ('Q-WEB00001','sw','quote','new','Web Customer','(770) 555-4100','w@example.com','Dallas, GA','{"date":"2026-12-20"}','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z','7705554100')`,
    );
    expect(count("appointments")).toBe(0); // the preferred date alone created nothing
    const r = await owner("POST", "/api/owner/appointments", {
      inquiryId: "Q-WEB00001",
      localDate: "2026-12-20",
      startTime: "09:00",
      endTime: "11:30",
      vehicle: "SUV",
      service: "Interior",
      priceCents: 15000,
      idempotencyKey: uid(),
    });
    expect(r.status).toBe(201);
    expect(r.json.appointment).toMatchObject({
      customerName: "Web Customer",
      priceCents: 15000,
      amountCents: null,
    });
    expect(one("SELECT status FROM inquiries WHERE id='Q-WEB00001'").status).toBe("agreed");
    expect(
      (
        await owner(
          "POST",
          "/api/owner/appointments",
          priv({ inquiryId: "Q-NOPE0000", newCustomer: undefined }),
        )
      ).status,
    ).toBe(404);
    const bad = await owner("POST", "/api/owner/appointments", {
      ...priv(),
      inquiryId: "Q-WEB00001",
    });
    expect(bad.status).toBe(422); // both customer forms
  });

  it("duplicate retries (same idempotency key) return the original", async () => {
    const body = priv();
    const a = await owner("POST", "/api/owner/appointments", body);
    const b = await owner("POST", "/api/owner/appointments", body);
    expect(b.json.appointment.id).toBe(a.json.appointment.id);
    expect(count("appointments")).toBe(1);
    expect(count("inquiries")).toBe(1);
  });

  it("cancel keeps the customer and the history, frees the time, and is idempotent", async () => {
    const a = await owner("POST", "/api/owner/appointments", priv());
    const id = a.json.appointment.id;
    expect(
      (await owner("POST", `/api/owner/appointments/${id}/cancel`)).json.appointment.status,
    ).toBe("canceled");
    expect((await owner("POST", `/api/owner/appointments/${id}/cancel`)).status).toBe(200);
    expect(count("inquiries")).toBe(1);
    expect(count("appointments")).toBe(1);
    expect(
      (
        await owner(
          "POST",
          "/api/owner/appointments",
          priv({ newCustomer: { name: "Z", phone: "(770) 555-3777" } }),
        )
      ).status,
    ).toBe(201);
    expect((await owner("PATCH", `/api/owner/appointments/${id}`, { notes: "x" })).json.code).toBe(
      "bad_state",
    );
  });

  it("GET /schedule returns private+block appointments and overlapping visits with their requests", async () => {
    const { cid, visit } = await setup();
    await requestSlot(cid, visit.publicId, 0);
    await owner("POST", "/api/owner/appointments", priv({ localDate: "2026-12-12" }));
    await owner("POST", "/api/owner/blocks", {
      localDate: "2026-12-13",
      startTime: "08:00",
      endTime: "09:00",
      idempotencyKey: uid(),
    });
    const s = await owner("GET", "/api/owner/schedule?from=2026-12-11&to=2026-12-13");
    expect(s.json.appointments.map((a: any) => a.kind)).toEqual(["private", "block"]);
    expect(s.json.visits.length).toBe(1);
    expect(s.json.visits[0].appointments.length).toBe(1);
    expect(s.json.visits[0].appointments[0].customerName).toBe("Zelda Zephyr"); // owner view
    const none = await owner("GET", "/api/owner/schedule?from=2026-12-14&to=2026-12-15");
    expect(none.json.appointments).toEqual([]);
    expect(none.json.visits).toEqual([]);
    expect((await owner("GET", "/api/owner/schedule?from=2026-12-14")).status).toBe(422);
    expect((await owner("GET", "/api/owner/schedule?from=2026-01-01&to=2026-12-31")).status).toBe(
      422,
    );
  });
});

/* ------------------------------------------------------------------ completion + revenue */

describe("completion and partnership revenue", () => {
  async function confirmed(slot = 0, over: Record<string, unknown> = {}) {
    const { cid, visit } = await setup();
    await requestSlot(cid, visit.publicId, slot, over);
    await owner("POST", `/api/owner/visits/${visit.id}/confirm`);
    return { cid, visit, id: one("SELECT id FROM appointments").id as string };
  }
  const revenue = async () =>
    (await owner("GET", `/api/owner/inquiries/${PARTNER}/partner`)).json.activity;

  it("completion without an amount keeps the amount unknown (NULL, never 0 or the price)", async () => {
    const { id } = await confirmed();
    const r = await owner("POST", `/api/owner/appointments/${id}/complete`, {
      idempotencyKey: uid(),
    });
    expect(r.status).toBe(200);
    expect(r.json.appointment.status).toBe("completed");
    expect(r.json.appointment.amountCents).toBeNull();
    expect(r.json.appointment.priceCents).toBe(6500);
    const cust = one("SELECT * FROM inquiries WHERE kind='quote'");
    expect(cust.status).toBe("completed");
    expect(cust.completed_amount_cents).toBeNull();
    expect(cust.completed_on).toBe("2026-12-07"); // not in the future
    expect((await revenue()).revenueCents).toBe(0);
    expect((await revenue()).completedCount).toBe(1);
  });

  it("revenue is the sum of ACTUAL amounts of completed rows only; requested/confirmed/canceled never count", async () => {
    const { cid, visit } = await setup();
    for (const s of [0, 1, 2, 3]) await requestSlot(cid, visit.publicId, s);
    expect((await revenue()).revenueCents).toBe(0);
    await owner("POST", `/api/owner/visits/${visit.id}/confirm`);
    expect((await revenue()).revenueCents).toBe(0);
    const ids = rows("SELECT id FROM appointments ORDER BY slot_index").map((r) => r.id);
    await owner("POST", `/api/owner/appointments/${ids[3]}/cancel`);
    await owner("POST", `/api/owner/appointments/${ids[0]}/complete`, {
      amountCents: 5500,
      idempotencyKey: uid(),
    });
    await owner("POST", `/api/owner/appointments/${ids[1]}/complete`, {
      amountCents: 0,
      idempotencyKey: uid(),
    });
    await owner("POST", `/api/owner/appointments/${ids[2]}/complete`, { idempotencyKey: uid() });
    const a = await revenue();
    expect(a.revenueCents).toBe(5500);
    expect(a.completedCount).toBe(3);
    expect(a.associatedCount).toBe(4);
    const completed = rows(
      "SELECT completed_amount_cents c FROM inquiries WHERE kind='quote' AND status='completed' ORDER BY id",
    );
    expect(completed.map((r) => r.c).sort()).toEqual([0, 5500, null].sort());
  });

  it("a repeated tap or retry never creates a duplicate completion row", async () => {
    const { id } = await confirmed();
    const key = uid();
    const rs = await Promise.all(
      [key, key, uid(), key].map((k) =>
        owner("POST", `/api/owner/appointments/${id}/complete`, {
          amountCents: 7000,
          idempotencyKey: k,
        }),
      ),
    );
    expect(rs.every((r) => r.status === 200)).toBe(true);
    expect(count("inquiries", "kind='quote'")).toBe(1);
    expect(count("inquiries", "completion_appointment_id IS NOT NULL")).toBe(1);
    expect((await revenue()).revenueCents).toBe(7000);
    expect(
      (
        await owner("POST", `/api/owner/appointments/${id}/complete`, {
          amountCents: 9999,
          idempotencyKey: uid(),
        })
      ).json.appointment.amountCents,
    ).toBe(7000);
  });

  it("only a confirmed appointment can be completed; amounts and keys are validated", async () => {
    const { cid, visit } = await setup();
    await requestSlot(cid, visit.publicId, 0);
    const id = one("SELECT id FROM appointments").id;
    const early = await owner("POST", `/api/owner/appointments/${id}/complete`, {
      idempotencyKey: uid(),
    });
    expect(early.status).toBe(409);
    expect(early.json.code).toBe("bad_state");
    await owner("POST", `/api/owner/visits/${visit.id}/confirm`);
    expect(
      (
        await owner("POST", `/api/owner/appointments/${id}/complete`, {
          amountCents: -1,
          idempotencyKey: uid(),
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await owner("POST", `/api/owner/appointments/${id}/complete`, {
          amountCents: 12.5,
          idempotencyKey: uid(),
        })
      ).status,
    ).toBe(422);
    expect(
      (await owner("POST", `/api/owner/appointments/${id}/complete`, { amountCents: 100 })).status,
    ).toBe(422);
    expect(one("SELECT status FROM appointments").status).toBe("confirmed");
  });

  it("a repeat job for the same resident creates a NEW completion row with the same partner and contact", async () => {
    const { cid, visit } = await setup();
    const phone = "(770) 555-6600";
    await requestSlot(cid, visit.publicId, 0, { phone });
    await owner("POST", `/api/owner/visits/${visit.id}/confirm`);
    const first = one("SELECT id FROM appointments").id;
    await owner("POST", `/api/owner/appointments/${first}/complete`, {
      amountCents: 6500,
      service: "Interior refresh",
      idempotencyKey: uid(),
    });
    const v2 = await mkVisit({ localDate: "2026-12-18", deadlineLocalDate: "2026-12-16" });
    await requestSlot(cid, v2.publicId, 0, { phone });
    expect(count("inquiries", "kind='quote'")).toBe(1); // same customer reused for the booking
    await owner("POST", `/api/owner/visits/${v2.id}/confirm`);
    const second = one("SELECT id FROM appointments WHERE visit_id = ?", v2.id).id;
    const key = uid();
    for (let i = 0; i < 3; i++)
      await owner("POST", `/api/owner/appointments/${second}/complete`, {
        amountCents: 8000,
        idempotencyKey: key,
      });
    const rowsQ = rows("SELECT * FROM inquiries WHERE kind='quote' ORDER BY created_at, id");
    expect(rowsQ.length).toBe(2);
    expect(
      rowsQ.every(
        (r) =>
          r.partner_id === PARTNER && r.phone_norm === "7705556600" && r.status === "completed",
      ),
    ).toBe(true);
    expect(rowsQ.map((r) => r.completed_amount_cents).sort()).toEqual([6500, 8000]);
    expect(
      rowsQ.find((r) => r.origin === "manual" && r.completion_appointment_id === second),
    ).toBeTruthy();
    const a = await revenue();
    expect(a).toMatchObject({ revenueCents: 14500, completedCount: 2 });
    // existing customer history sees both jobs
    const hist = await owner("GET", `/api/owner/inquiries/${rowsQ[0].id}/history`);
    expect(hist.json.matches.length).toBe(1);
    // CSV export still works with the new rows
    const csv = await handle(new Request(`${ORIGIN}/api/owner/export.csv`), env, deps());
    expect(csv.status).toBe(200);
  });

  it("a private appointment's completion lands on the linked inquiry; with a prior completion a new row is made", async () => {
    const a = await owner(
      "POST",
      "/api/owner/appointments",
      priv({ price: undefined, priceCents: 20000 }),
    );
    const inq = a.json.appointment.inquiryId;
    const r = await owner("POST", `/api/owner/appointments/${a.json.appointment.id}/complete`, {
      amountCents: 19000,
      notes: "Great job",
      idempotencyKey: uid(),
    });
    expect(r.json.appointment.amountCents).toBe(19000);
    expect(one("SELECT * FROM inquiries WHERE id = ?", inq)).toMatchObject({
      status: "completed",
      completed_amount_cents: 19000,
      completion_notes: "Great job",
      completed_service: "Full detail",
    });
    const b = await owner(
      "POST",
      "/api/owner/appointments",
      priv({ localDate: "2026-12-19", inquiryId: inq, newCustomer: undefined }),
    );
    await owner("POST", `/api/owner/appointments/${b.json.appointment.id}/complete`, {
      idempotencyKey: uid(),
    });
    expect(count("inquiries")).toBe(2);
    expect(one("SELECT completed_amount_cents c FROM inquiries WHERE id = ?", inq).c).toBe(19000); // untouched
  });
});

/* ------------------------------------------------------------------ public payloads */

describe("public quote attribution", () => {
  it("public community, visit and status payloads carry the partner's quote-link code (or null) so the private-quote link keeps attribution", async () => {
    addPartner();
    await activate();
    await owner("PATCH", `/api/owner/partners/${PARTNER}/community`, { publicName: "Maple Court" });
    const visit = await mkVisit();
    const cid = one("SELECT community_id c FROM inquiries WHERE id=?", PARTNER).c;
    expect((await pub("GET", `/api/public/community/${cid}`)).json.quoteRef).toBeNull();
    raw().exec(`UPDATE inquiries SET partner_link_code='ABCDEFGHJK' WHERE id='${PARTNER}'`);
    expect((await pub("GET", `/api/public/community/${cid}`)).json.quoteRef).toBe("ABCDEFGHJK");
    const v = await pub("GET", `/api/public/community/${cid}/visits/${visit.publicId}`);
    expect(v.json.community.quoteRef).toBe("ABCDEFGHJK");
    const r = await requestSlot(cid, visit.publicId, 0);
    const st = await pub("POST", "/api/public/status", { token: r.json.statusToken });
    expect(st.status, st.text).toBe(200);
    expect(st.json.quoteRef, st.text).toBe("ABCDEFGHJK");
  });
});

describe("public API privacy", () => {
  it("never exposes resident names/contacts, private notes/access, revenue or owner info", async () => {
    addPartner();
    await activate();
    await owner("PATCH", `/api/owner/partners/${PARTNER}/community`, {
      publicName: "Maple Court",
      publicWorkArea: "Lot B",
      publicArrival: "Use the side entrance.",
      privateAccess: "SECRET-GATE-4455",
      permissionNotes: "SECRET-PERMISSION-NOTE",
      utilities: "SECRET-UTILITIES",
      address: "SECRET-ADDRESS 1 Maple Way",
    });
    const visit = await mkVisit();
    const cid = one("SELECT community_id c FROM inquiries WHERE id=?", PARTNER).c;
    const r = await requestSlot(cid, visit.publicId, 0, {
      name: "Quentin Quimby",
      phone: "(770) 555-5151",
      email: "quentin.quimby@example.com",
      vehicle: "Tesla Model Y",
      vehicleColor: "Midnight",
      notes: "SECRET-RESIDENT-NOTE",
    });
    await owner("POST", `/api/owner/visits/${visit.id}/confirm`);
    const apptId = one("SELECT id FROM appointments").id;
    await owner("POST", `/api/owner/appointments/${apptId}/complete`, {
      amountCents: 123456,
      idempotencyKey: uid(),
    });
    const bodies = [
      (await pub("GET", `/api/public/community/${cid}`)).text,
      (await pub("GET", `/api/public/community/${cid}/visits/${visit.publicId}`)).text,
      (await pub("POST", "/api/public/status", { token: r.json.statusToken })).text,
      r.text,
    ];
    const secrets = [
      "Quentin",
      "Quimby",
      "555-5151",
      "5155151",
      "quentin",
      "Tesla",
      "Midnight",
      "SECRET-",
      "4455",
      "Pat Manager",
      "pat@example.com",
      "(770) 555-0100",
      "123456",
      "12345.6",
      "Maple Way",
      PARTNER,
      "amountCents",
      "amount_cents",
      "token_hash",
      "inquiry",
      "phone_norm",
      "idempotency",
    ];
    for (const b of bodies) for (const s of secrets) expect(b, s).not.toContain(s);
    // what IS public is exactly the public-facing text
    const c = JSON.parse(bodies[0]!);
    expect(c.name).toBe("Maple Court");
    expect(c.workArea).toBe("Lot B");
    expect(Object.keys(c).sort()).toEqual([
      "communityId",
      "contactPhone",
      "name",
      "ok",
      "quoteRef",
      "visits",
      "workArea",
    ]);
    expect(Object.keys(c.visits[0]).sort()).toEqual([
      "arrival",
      "bookingOpen",
      "deadlineAt",
      "durationMin",
      "endAt",
      "localDate",
      "priceCents",
      "serviceDescription",
      "serviceName",
      "slots",
      "startAt",
      "status",
      "suitability",
      "visitId",
    ]);
    const st = JSON.parse(bodies[2]!);
    expect(Object.keys(st).sort()).toEqual([
      "arrival",
      "communityId",
      "communityName",
      "contactPhone",
      "deadlineAt",
      "durationMin",
      "endAt",
      "localDate",
      "ok",
      "priceCents",
      "quoteRef",
      "ref",
      "serviceName",
      "startAt",
      "status",
      "visitId",
      "visitStatus",
    ]);
  });

  it("all public responses are no-store; the status route is no-referrer and noindex", async () => {
    const { cid, visit } = await setup();
    const r = await requestSlot(cid, visit.publicId, 0);
    for (const res of [
      await pub("GET", `/api/public/community/${cid}`),
      await pub("GET", `/api/public/community/${cid}/visits/${visit.publicId}`),
      await pub("POST", "/api/public/status", { token: r.json.statusToken }),
      await pub("POST", "/api/public/status", { token: "nope-nope-nope-nope-nope-nope" }),
      await pub("GET", "/api/public/community/ABCDEFGHJKMN"),
      r,
    ]) {
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
      expect(res.headers.get("x-robots-tag")).toMatch(/noindex/);
    }
  });

  it("status: token only in the body; unknown, malformed, expired and removed are the same generic 404", async () => {
    const { cid, visit } = await setup();
    const r = await requestSlot(cid, visit.publicId, 0);
    const token = r.json.statusToken as string;
    expect((await pub("GET", `/api/public/status?token=${token}`)).status).toBe(404);
    expect((await pub("GET", `/api/public/status/${token}`)).status).toBe(404);
    const good = await pub("POST", "/api/public/status", { token });
    expect(good.status).toBe(200);
    expect(good.json.status).toBe("requested");
    expect(good.json.ref).toBe(r.json.ref);
    const unknown = await pub("POST", "/api/public/status", { token: "A".repeat(32) });
    const malformed = await pub("POST", "/api/public/status", { token: "x" });
    expect(unknown.status).toBe(404);
    expect(unknown.text).toBe(malformed.text);
    // expired: 30 days after the visit ends
    NOW = new Date("2027-01-15T00:00:00.000Z");
    const expired = await pub("POST", "/api/public/status", { token });
    expect(expired.status).toBe(404);
    expect(expired.text).toBe(unknown.text);
    // removed: the customer is deleted
    NOW = new Date("2026-12-08T00:00:00.000Z");
    expect((await pub("POST", "/api/public/status", { token })).status).toBe(200);
    const cust = one("SELECT inquiry_id i FROM appointments").i;
    expect((await owner("DELETE", `/api/owner/inquiries/${cust}`)).status).toBe(200);
    const gone = await pub("POST", "/api/public/status", { token });
    expect(gone.status).toBe(404);
    expect(gone.text).toBe(unknown.text);
    expect(count("appointments")).toBe(0);
  });

  it("the status link is retired by the scheduled purge after the visit (hash cleared)", async () => {
    const { cid, visit } = await setup();
    const r = await requestSlot(cid, visit.publicId, 0);
    await purgeExpired(env, new Date("2027-01-20T00:00:00.000Z"));
    expect(one("SELECT token_hash t FROM appointments").t).toBeNull();
    NOW = new Date("2026-12-08T00:00:00.000Z");
    expect((await pub("POST", "/api/public/status", { token: r.json.statusToken })).status).toBe(
      404,
    );
  });

  it("submissions disabled: public POST is 503 `disabled` with no state change; GETs still work (bookingOpen false)", async () => {
    const { cid, visit } = await setup();
    env.SUBMISSIONS_ENABLED = "false";
    const before = JSON.stringify([
      rows("SELECT * FROM appointments"),
      rows("SELECT * FROM inquiries"),
      rows("SELECT * FROM visits"),
      rows("SELECT * FROM rate_events"),
    ]);
    const r = await requestSlot(cid, visit.publicId, 0);
    expect(r.status).toBe(503);
    expect(r.json.code).toBe("disabled");
    expect(
      JSON.stringify([
        rows("SELECT * FROM appointments"),
        rows("SELECT * FROM inquiries"),
        rows("SELECT * FROM visits"),
        rows("SELECT * FROM rate_events"),
      ]),
    ).toBe(before);
    const g = await pub("GET", `/api/public/community/${cid}`);
    expect(g.status).toBe(200);
    expect(g.json.visits[0].bookingOpen).toBe(false);
    expect(
      (await pub("GET", `/api/public/community/${cid}/visits/${visit.publicId}`)).json.visit
        .bookingOpen,
    ).toBe(false);
    // status of an existing request keeps working
    env.SUBMISSIONS_ENABLED = "true";
    const ok = await requestSlot(cid, visit.publicId, 0);
    env.SUBMISSIONS_ENABLED = "false";
    expect((await pub("POST", "/api/public/status", { token: ok.json.statusToken })).status).toBe(
      200,
    );
  });

  it("a disabled community shows an empty inactive state and takes no requests; unknown ids are 404", async () => {
    const { cid, visit } = await setup();
    await owner("PATCH", `/api/owner/partners/${PARTNER}/community`, { enabled: false });
    const g = await pub("GET", `/api/public/community/${cid}`);
    expect(g.json.visits).toEqual([]);
    expect((await pub("GET", `/api/public/community/${cid}/visits/${visit.publicId}`)).status).toBe(
      404,
    );
    expect((await requestSlot(cid, visit.publicId, 0)).status).toBe(404);
    expect((await pub("GET", "/api/public/community/ZZZZZZZZZZZZ")).status).toBe(404);
    expect((await pub("GET", "/api/public/community/short")).status).toBe(404);
  });

  it("rate limits public requests and status lookups (separate buckets)", async () => {
    const { cid, visit } = await setup();
    env.RATE_SALT = "salt";
    const call = (p: string, b: unknown) =>
      handle(
        new Request(`${ORIGIN}${p}`, {
          method: "POST",
          headers: {
            origin: ORIGIN,
            "content-type": "application/json",
            "cf-connecting-ip": "7.7.7.7",
          },
          body: JSON.stringify(b),
        }),
        env,
        deps(),
      );
    let last = 0;
    for (let i = 0; i < 12; i++)
      last = (
        await call(`/api/public/community/${cid}/visits/${visit.publicId}/requests`, reqBody(i % 4))
      ).status;
    expect(last).toBe(429);
    expect((await call("/api/public/status", { token: "A".repeat(32) })).status).toBe(404); // own bucket
  });
});

/* ------------------------------------------------------------------ auth */

describe("auth", () => {
  const OWNER_ROUTES: [string, string, unknown?][] = [
    ["GET", "/api/owner/schedule?from=2026-12-01&to=2026-12-07"],
    ["POST", "/api/owner/appointments", priv()],
    ["PATCH", "/api/owner/appointments/A-AAAAAAAA", {}],
    ["POST", "/api/owner/appointments/A-AAAAAAAA/cancel"],
    ["POST", "/api/owner/appointments/A-AAAAAAAA/complete", { idempotencyKey: "abcdefgh" }],
    ["POST", "/api/owner/appointments/A-AAAAAAAA/move", { slotIndex: 1 }],
    ["POST", "/api/owner/blocks", {}],
    ["GET", "/api/owner/visits"],
    ["GET", "/api/owner/visits/V-AAAAAAAA"],
    ["POST", "/api/owner/visits/preview", {}],
    ["POST", "/api/owner/visits", {}],
    ["PATCH", "/api/owner/visits/V-AAAAAAAA", {}],
    ["POST", "/api/owner/visits/V-AAAAAAAA/confirm"],
    ["POST", "/api/owner/visits/V-AAAAAAAA/close"],
    ["POST", "/api/owner/visits/V-AAAAAAAA/cancel"],
    ["POST", "/api/owner/visits/V-AAAAAAAA/reservations", {}],
    ["GET", "/api/owner/partners/PM-AAAAAAAA/community"],
    ["PATCH", "/api/owner/partners/PM-AAAAAAAA/community", {}],
    ["POST", "/api/owner/partners/PM-AAAAAAAA/community/activate"],
    ["GET", "/api/owner/community-service"],
    ["PUT", "/api/owner/community-service", {}],
  ];

  it("anonymous callers get 401 on every owner scheduling route and nothing is written", async () => {
    addPartner();
    const anon = {
      ...env,
      DEV_OWNER_EMAIL: undefined,
      ENVIRONMENT: "production",
    } as unknown as Env;
    for (const [m, p, b] of OWNER_ROUTES)
      expect((await owner(m, p, b, anon)).status, `${m} ${p}`).toBe(401);
    expect(count("appointments") + count("visits")).toBe(0);
  });

  it("a staging reviewer session cannot reach any owner scheduling route; the owner can", async () => {
    const secret = "s".repeat(40);
    const stage = "https://stage.example.workers.dev";
    const staging: Env = {
      DB: env.DB,
      ENVIRONMENT: "staging",
      AUTH_MODE: "session",
      ALLOWED_ORIGIN: stage,
      SESSION_SECRET: secret,
      OWNER_KEY_HASH: await hmacHex(secret, "o".repeat(40)),
      REVIEWER_KEY_HASH: await hmacHex(secret, "r".repeat(40)),
      ASSETS: { fetch: async () => new Response("x") },
      SUBMISSIONS_ENABLED: "true",
    };
    const login = async (key: string) => {
      const r = await stagingFetch(
        new Request(`${stage}/staging/login`, {
          method: "POST",
          headers: {
            origin: stage,
            "content-type": "application/x-www-form-urlencoded",
            "cf-connecting-ip": "9.9.9.9",
          },
          body: new URLSearchParams({ password: key, next: "/" }),
        }),
        staging,
      );
      return (r.headers.get("set-cookie") ?? "").split(";")[0]!;
    };
    const reviewer = await login("r".repeat(40));
    const ownerCookie = await login("o".repeat(40));
    const call = (cookie: string, method: string, path: string, body?: unknown) =>
      stagingFetch(
        new Request(`${stage}${path}`, {
          method,
          headers: {
            cookie,
            origin: stage,
            "x-requested-with": "manager",
            "content-type": "application/json",
          },
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        }),
        staging,
      );
    addPartner();
    for (const [m, p, b] of OWNER_ROUTES) {
      const res = await call(reviewer, m, p, b);
      expect([401, 403], `${m} ${p}`).toContain(res.status);
    }
    expect(count("appointments") + count("visits")).toBe(0);
    expect(
      (await call(ownerCookie, "GET", "/api/owner/schedule?from=2026-12-01&to=2026-12-07")).status,
    ).toBe(200);
    // a reviewer CAN use the public pages (they are the staging site's public side)
    expect((await call(reviewer, "GET", "/api/public/community/ZZZZZZZZZZZZ")).status).toBe(404);
  });

  it("cross-site and header-less owner writes are refused", async () => {
    const r = await handle(
      new Request(`${ORIGIN}/api/owner/appointments`, {
        method: "POST",
        headers: {
          origin: "https://evil.example",
          "x-requested-with": "manager",
          "content-type": "application/json",
        },
        body: JSON.stringify(priv()),
      }),
      env,
      deps(),
    );
    expect(r.status).toBe(403);
    expect(count("appointments")).toBe(0);
  });
});

/* ------------------------------------------------------------------ data lifecycle */

describe("retention and deletion", () => {
  const age = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

  it("never deletes active or future visits/appointments because of age; aged terminal ones follow retention", async () => {
    env.RETENTION_MODE = "days";
    env.RETENTION_DAYS = "30";
    const { cid, visit } = await setup(); // proposed, future
    await requestSlot(cid, visit.publicId, 0);
    await owner("POST", "/api/owner/appointments", priv({ localDate: "2026-12-21" })); // confirmed, future
    // old, finished things
    const old = age(400);
    raw().exec(
      `INSERT INTO visits (id, public_id, partner_id, status, close_reason, local_date, start_at, end_at, deadline_at, service_json, slots_json, created_at, updated_at)
       VALUES ('V-OLDOLD01','OLDPUB0001','${PARTNER}','closed','owner_closed','2025-01-01','2025-01-01T17:00:00.000Z','2025-01-01T21:00:00.000Z','2024-12-30T00:00:00.000Z','{}','[]','${old}','${old}'),
              ('V-OLDOLD02','OLDPUB0002','${PARTNER}','confirmed',NULL,'2025-02-01','2025-02-01T17:00:00.000Z','2025-02-01T21:00:00.000Z','2025-01-30T00:00:00.000Z','{}','[]','${old}','${old}')`,
    );
    raw().exec(
      `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, created_at, updated_at, phone_norm)
       VALUES ('Q-OLDOLD01','so','quote','completed','Old Done','(770) 555-0001','o@example.com','GA','{}','${old}','${old}','7705550001'),
              ('Q-OLDOLD02','so2','quote','completed','Old Booked','(770) 555-0002','o2@example.com','GA','{}','${old}','${old}','7705550002')`,
    );
    const ins = (
      id: string,
      kind: string,
      status: string,
      inq: string | null,
      vis: string | null,
      slot: number | null,
      start: string,
      ref: string,
    ) =>
      raw().exec(
        `INSERT INTO appointments (id, kind, status, inquiry_id, visit_id, slot_index, start_at, end_at, local_date, public_ref, created_at, updated_at)
         VALUES ('${id}','${kind}','${status}',${inq ? `'${inq}'` : "NULL"},${vis ? `'${vis}'` : "NULL"},${slot ?? "NULL"},'${start}','${start.replace("T1", "T2")}','2025-01-01','${ref}','${old}','${old}')`,
      );
    ins(
      "A-OLDDONE1",
      "private",
      "completed",
      "Q-OLDOLD01",
      null,
      null,
      "2025-01-01T15:00:00.000Z",
      "R1",
    );
    ins(
      "A-OLDCANC1",
      "private",
      "canceled",
      "Q-OLDOLD01",
      null,
      null,
      "2025-01-02T15:00:00.000Z",
      "R2",
    );
    ins("A-OLDBLOCK", "block", "confirmed", null, null, null, "2025-01-03T15:00:00.000Z", "R3");
    ins(
      "A-OLDVISIT",
      "community",
      "not_proceeding",
      "Q-OLDOLD01",
      "V-OLDOLD01",
      0,
      "2025-01-01T17:00:00.000Z",
      "R4",
    );
    ins(
      "A-OLDACTIV",
      "private",
      "confirmed",
      "Q-OLDOLD02",
      null,
      null,
      "2030-01-03T15:00:00.000Z",
      "R5",
    ); // customer is old+completed but has an active booking
    await purgeExpired(env, NOW);
    const left = rows("SELECT id FROM appointments")
      .map((r) => r.id)
      .sort();
    expect(left).toEqual(expect.arrayContaining(["A-OLDACTIV"]));
    expect(left).not.toContain("A-OLDDONE1");
    expect(left).not.toContain("A-OLDCANC1");
    expect(left).not.toContain("A-OLDBLOCK");
    expect(left).not.toContain("A-OLDVISIT");
    expect(left.length).toBe(3); // the live requested appt, the live private appt, the old-but-active one
    expect(rows("SELECT id FROM visits ORDER BY id").map((r) => r.id)).toEqual(
      ["V-OLDOLD02", visit.id].sort(), // aged closed visit gone; aged-but-still-confirmed and the future one kept
    );
    const inq = rows("SELECT id FROM inquiries").map((r) => r.id);
    expect(inq).toContain("Q-OLDOLD02"); // protected by its active appointment
    expect(inq).not.toContain("Q-OLDOLD01");
    expect(inq).toContain(PARTNER); // still has proposed/confirmed visits
    // no orphans anywhere
    expect(
      one(
        "SELECT COUNT(*) n FROM appointments a WHERE a.kind <> 'block' AND NOT EXISTS (SELECT 1 FROM inquiries i WHERE i.id = a.inquiry_id)",
      ).n,
    ).toBe(0);
    expect(
      one(
        "SELECT COUNT(*) n FROM appointments a WHERE a.visit_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM visits v WHERE v.id = a.visit_id)",
      ).n,
    ).toBe(0);
  });

  it("indefinite retention deletes nothing", async () => {
    env.RETENTION_MODE = "indefinite";
    await setup();
    const old = age(900);
    raw().exec(
      `UPDATE visits SET status='closed', close_reason='owner_closed', updated_at='${old}', start_at='2024-01-01T17:00:00.000Z', end_at='2024-01-01T21:00:00.000Z'`,
    );
    await purgeExpired(env, NOW);
    expect(count("visits")).toBe(1);
  });

  it("deleting a customer removes their appointments (no orphans); a partnership with active visits cannot be deleted", async () => {
    const { cid, visit } = await setup();
    const r = await requestSlot(cid, visit.publicId, 0);
    const p = await owner("POST", "/api/owner/appointments", priv({ localDate: "2026-12-22" }));
    expect((await owner("DELETE", `/api/owner/inquiries/${PARTNER}`)).status).toBe(409);
    expect(count("visits")).toBe(1);
    const cust = one("SELECT inquiry_id i FROM appointments WHERE kind='community'").i;
    expect((await owner("DELETE", `/api/owner/inquiries/${cust}`)).status).toBe(200);
    expect(count("appointments", "kind='community'")).toBe(0);
    expect(count("appointments", "kind='private'")).toBe(1);
    expect(
      (await pub("GET", `/api/public/community/${cid}/visits/${visit.publicId}`)).json.visit
        .slots[0].available,
    ).toBe(true); // slot freed
    expect((await pub("POST", "/api/public/status", { token: r.json.statusToken })).status).toBe(
      404,
    );
    // a customer with an UPCOMING private appointment is not deleted: it would vanish from the schedule
    expect(
      (await owner("DELETE", `/api/owner/inquiries/${p.json.appointment.inquiryId}`)).status,
    ).toBe(409);
    expect(count("appointments", "kind='private'")).toBe(1);
    await owner("POST", `/api/owner/appointments/${p.json.appointment.id}/cancel`);
    expect(
      (await owner("DELETE", `/api/owner/inquiries/${p.json.appointment.inquiryId}`)).status,
    ).toBe(200);
    expect(count("appointments")).toBe(0);
    await owner("POST", `/api/owner/visits/${visit.id}/close`);
    expect((await owner("DELETE", `/api/owner/inquiries/${PARTNER}`)).status).toBe(200); // visits go with it
    expect(count("visits")).toBe(0);
  });

  it("health reports the required schema", async () => {
    const h = await owner("GET", "/api/owner/health");
    expect(h.json.checks.schema).toEqual({ version: 11, required: 11, ok: true });
  });
});
