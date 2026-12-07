// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Final-cycle scheduling audit (directive sections 37 and 47) against the REAL Worker handler and the
 * SQLite D1 shim: the sixteen community scenarios with the resident-visible status at every transition,
 * and the concurrency matrix (confirm vs request, close vs request, expiry/hold release, adjacency, DST).
 * All people and phones are fictional.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { handle } from "../src/index";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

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
const fetcher = (async (u: string | URL | Request) =>
  String(u).includes("turnstile")
    ? new Response(JSON.stringify({ success: true }))
    : new Response("", { status: 201 })) as typeof fetch;
let NOW = new Date("2026-12-07T15:00:00.000Z");
const deps = () => ({ fetcher, now: () => NOW });
let seq = 0;
const uid = () => `idem-${++seq}-${Math.random().toString(36).slice(2, 10)}`;
let ip = 0;
let phoneN = 0;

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
});

async function call(method: string, path: string, body: unknown, owner: boolean) {
  const headers: Record<string, string> = { "cf-connecting-ip": `10.1.0.${++ip % 250}` };
  if (method !== "GET") {
    headers["origin"] = ORIGIN;
    headers["content-type"] = "application/json";
    if (owner) headers["x-requested-with"] = "manager";
  }
  const res = await handle(
    new Request(`${ORIGIN}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }),
    env,
    deps(),
  );
  return { status: res.status, json: (await res.json()) as any };
}
const owner = (m: string, p: string, b?: unknown) => call(m, p, b, true);
const pub = (m: string, p: string, b?: unknown) => call(m, p, b, false);

const PARTNER = "PM-SCEN0001";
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
function addPartner() {
  raw().exec(
    `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, created_at, updated_at, phone_norm, org_norm, origin, partner_stage)
     VALUES ('${PARTNER}','s-${PARTNER}','partnership','agreed','Pat Manager','(770) 555-0100','pat@example.com','Dallas, GA','{"org":"Maple Court Apartments"}','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z','7705550100','maple court apartments','manual','active')`,
  );
}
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
  const a = await owner("POST", `/api/owner/partners/${PARTNER}/community/activate`);
  return a.json.settings.communityId as string;
}
const req = (cid: string, v: any, slot: number, over: Record<string, unknown> = {}) =>
  pub("POST", `/api/public/community/${cid}/visits/${v.publicId}/requests`, {
    slotIndex: slot,
    name: "Resident Fictional",
    phone: `(770) 555-${String(4000 + ++phoneN)}`,
    vehicle: "Honda Civic",
    suitableConfirmed: true,
    requestId: crypto.randomUUID(),
    turnstileToken: "ok",
    ...over,
  });
const status = async (token: string) => (await pub("POST", "/api/public/status", { token })).json;
const visibleStatus = (s: any) => `${s.status}/${s.visitStatus}`;
const priv = (over: Record<string, unknown> = {}) => ({
  newCustomer: { name: "Pat Private", phone: "(770) 555-3001" },
  localDate: "2026-12-11",
  startTime: "10:00",
  durationMin: 60,
  vehicle: "Ford F-150",
  service: "Full detail",
  idempotencyKey: uid(),
  ...over,
});

describe("the sixteen community scenarios, with the resident-visible status at each transition", () => {
  it("runs the whole lifecycle through the real handler", async () => {
    const trail: string[] = [];
    // 1-2. partnership saved and activated; a proposed visit established
    const cid = await setup();
    const v1 = await mkVisit();
    expect(v1.status).toBe("proposed");
    // 3-5. the permanent page and the date-specific visit are readable directly
    const page = await pub("GET", `/api/public/community/${cid}`);
    expect(page.json.visits).toHaveLength(1);
    expect(page.json.visits[0].status).toBe("proposed");
    const direct = await pub("GET", `/api/public/community/${cid}/visits/${v1.publicId}`);
    expect(direct.json.visit.status).toBe("proposed");
    expect(direct.json.visit.priceCents).toBe(6500);
    // 6-7. provisional requests; two residents race for slot 2: one wins, the other is told it was taken
    const a = await req(cid, v1, 0);
    const b = await req(cid, v1, 1);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.json.status).toBe("requested");
    const race = await Promise.all([req(cid, v1, 2), req(cid, v1, 2)]);
    expect(race.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(race.find((r) => r.status === 409)!.json.code).toBe("slot_taken");
    trail.push(`request: ${visibleStatus(await status(a.json.statusToken))}`);
    expect(trail[0]).toBe("request: requested/proposed");
    // 8. the private status page is reachable with its token (fragment handling is the UI's concern)
    expect((await pub("POST", "/api/public/status", { token: "x".repeat(32) })).status).toBe(404);
    // 9. confirm: every valid request becomes confirmed in one step
    const c = await owner("POST", `/api/owner/visits/${v1.id}/confirm`);
    expect(c.json.visit.appointments.filter((x: any) => x.status === "confirmed")).toHaveLength(3);
    expect(c.json.visit.appointments.some((x: any) => x.status === "requested")).toBe(false);
    trail.push(`confirm: ${visibleStatus(await status(a.json.statusToken))}`);
    expect(trail[1]).toBe("confirm: confirmed/confirmed");
    // 10. a remaining time on the confirmed visit is booked directly as confirmed (label == stored status)
    const d = await req(cid, v1, 3);
    expect(d.status).toBe(201);
    expect(d.json.status).toBe("confirmed");
    expect(one("SELECT status FROM appointments WHERE public_ref = ?", d.json.ref).status).toBe(
      "confirmed",
    );
    trail.push(`direct booking: ${visibleStatus(await status(d.json.statusToken))}`);
    // 11-12. decline a proposed visit: residents see "not going ahead", the window is released
    const v2 = await mkVisit({
      localDate: "2026-12-14",
      deadlineLocalDate: "2026-12-12",
      endTime: "14:00",
    });
    const e = await req(cid, v2, 0);
    expect((await owner("POST", `/api/owner/visits/${v2.id}/close`)).json.visit.status).toBe(
      "closed",
    );
    expect(visibleStatus(await status(e.json.statusToken))).toBe("not_proceeding/closed");
    const reuse = await mkVisit({
      localDate: "2026-12-14",
      deadlineLocalDate: "2026-12-12",
      endTime: "14:00",
    });
    expect(reuse.status).toBe("proposed"); // hold released: the same window can be proposed again
    // ... and an unanswered proposal expires on its own and releases its hold
    const f = await req(cid, reuse, 0);
    NOW = new Date("2026-12-12T23:30:00.000Z"); // after the 18:00 local (23:00Z) deadline
    expect(visibleStatus(await status(f.json.statusToken))).toBe("not_proceeding/expired");
    const late = await req(cid, reuse, 1);
    expect(late.status).toBe(409);
    expect(late.json.code).toBe("visit_closed");
    const freed = await owner(
      "POST",
      "/api/owner/appointments",
      priv({ localDate: "2026-12-14", startTime: "12:00" }),
    );
    expect(freed.status).toBe(201);
    // 13. cancel a confirmed visit
    NOW = new Date("2026-12-07T15:00:00.000Z");
    const v4 = await mkVisit({
      localDate: "2026-12-17",
      deadlineLocalDate: "2026-12-15",
      endTime: "14:00",
    });
    const g = await req(cid, v4, 0);
    await owner("POST", `/api/owner/visits/${v4.id}/confirm`);
    await owner("POST", `/api/owner/visits/${v4.id}/cancel`);
    expect(visibleStatus(await status(g.json.statusToken))).toBe("canceled/canceled");
    // 14-15. complete community jobs after the visit; attribution counts only ACTUAL amounts
    NOW = new Date("2026-12-11T22:00:00.000Z");
    const appts = (await owner("GET", `/api/owner/visits/${v1.id}`)).json.visit.appointments;
    const byRef = (ref: string) => appts.find((x: any) => x.publicRef === ref);
    const doneA = await owner("POST", `/api/owner/appointments/${byRef(a.json.ref).id}/complete`, {
      amountCents: 6500,
      idempotencyKey: uid(),
    });
    expect(doneA.json.appointment.status).toBe("completed");
    await owner("POST", `/api/owner/appointments/${byRef(b.json.ref).id}/complete`, {
      amountCents: null,
      idempotencyKey: uid(),
    });
    expect(visibleStatus(await status(a.json.statusToken))).toBe("completed/confirmed");
    const rev = one(
      `SELECT COUNT(*) n, COALESCE(SUM(completed_amount_cents),0) s FROM inquiries WHERE partner_id = ? AND status = 'completed'`,
      PARTNER,
    );
    expect(rev.n).toBe(2);
    expect(rev.s).toBe(6500); // unknown amount is not zero and not the listed price
    // 16. the private-detail alternative: no upcoming visit left, the page keeps the private quote route
    for (const r of [byRef(race.find((x) => x.status === 201)!.json.ref), byRef(d.json.ref)])
      await owner("POST", `/api/owner/appointments/${r.id}/complete`, {
        amountCents: 6500,
        idempotencyKey: uid(),
      });
    const after = await pub("GET", `/api/public/community/${cid}`);
    expect(after.json.visits).toEqual([]);
    expect("quoteRef" in after.json).toBe(true);
    expect(one("SELECT status FROM visits WHERE id = ?", v1.id).status).toBe("completed");
  });
});

describe("concurrency matrix", () => {
  it("confirm racing resident requests: no request is left 'requested' on a confirmed visit", async () => {
    const cid = await setup();
    const v = await mkVisit();
    await req(cid, v, 0);
    const results = await Promise.all([
      owner("POST", `/api/owner/visits/${v.id}/confirm`),
      ...[1, 2, 3, 1, 2].map((s) => req(cid, v, s)),
    ]);
    expect(results[0]!.status).toBe(200);
    const rows = raw()
      .prepare("SELECT slot_index, status FROM appointments WHERE visit_id = ?")
      .all(v.id);
    expect(rows.every((r: any) => r.status === "confirmed")).toBe(true);
    // one active appointment per slot, whatever the interleaving
    const slots = rows.map((r: any) => r.slot_index);
    expect(new Set(slots).size).toBe(slots.length);
    expect(
      one("SELECT COUNT(*) n FROM inquiries WHERE kind='quote' AND partner_id = ?", PARTNER).n,
    ).toBe(rows.length);
  });

  it("close racing requests: every stored request ends not_proceeding, none confirmed", async () => {
    const cid = await setup();
    const v = await mkVisit();
    await Promise.all([
      owner("POST", `/api/owner/visits/${v.id}/close`),
      ...[0, 1, 2].map((s) => req(cid, v, s)),
    ]);
    const rows = raw().prepare("SELECT status FROM appointments WHERE visit_id = ?").all(v.id);
    expect(rows.every((r: any) => r.status === "not_proceeding")).toBe(true);
  });

  it("a canceled resident booking frees its slot for someone else", async () => {
    const cid = await setup();
    const v = await mkVisit();
    const a = await req(cid, v, 1);
    expect((await req(cid, v, 1)).status).toBe(409);
    const id = one("SELECT id FROM appointments WHERE public_ref = ?", a.json.ref).id;
    await owner("POST", `/api/owner/appointments/${id}/cancel`);
    expect((await req(cid, v, 1)).status).toBe(201);
  });

  it("a proposed visit holds its whole window against private bookings; adjacent times are fine", async () => {
    await setup();
    await mkVisit(); // 12:00-16:00 on 2026-12-11
    for (const [start, dur] of [
      ["11:30", 60],
      ["15:30", 60],
      ["12:00", 30],
    ] as const)
      expect(
        (
          await owner(
            "POST",
            "/api/owner/appointments",
            priv({ startTime: start, durationMin: dur }),
          )
        ).status,
      ).toBe(409);
    expect(
      (
        await owner(
          "POST",
          "/api/owner/appointments",
          priv({ startTime: "11:00", durationMin: 60 }),
        )
      ).status,
    ).toBe(201);
    expect(
      (
        await owner(
          "POST",
          "/api/owner/appointments",
          priv({ startTime: "16:00", durationMin: 60 }),
        )
      ).status,
    ).toBe(201);
  });

  it("private bookings racing a visit proposal for one window: exactly one wins", async () => {
    await setup();
    const rs = await Promise.all([
      owner("POST", "/api/owner/visits", visitBody({ localDate: "2026-12-18" })),
      owner(
        "POST",
        "/api/owner/appointments",
        priv({ localDate: "2026-12-18", startTime: "13:00" }),
      ),
      owner("POST", "/api/owner/blocks", {
        localDate: "2026-12-18",
        startTime: "14:00",
        endTime: "15:00",
        idempotencyKey: uid(),
      }),
    ]);
    const wins = rs.filter((r) => r.status === 201).length;
    expect(wins).toBe(1);
    expect(rs.filter((r) => r.status === 409)).toHaveLength(2);
  });

  it("a confirmed visit keeps accepting direct bookings only until its decision/booking deadline", async () => {
    const cid = await setup();
    const v = await mkVisit();
    await req(cid, v, 0);
    await owner("POST", `/api/owner/visits/${v.id}/confirm`);
    const open = await pub("GET", `/api/public/community/${cid}/visits/${v.publicId}`);
    expect(open.json.visit.bookingOpen).toBe(true);
    NOW = new Date("2026-12-09T23:30:00.000Z"); // after 18:00 local deadline, visit still going ahead
    const closed = await pub("GET", `/api/public/community/${cid}/visits/${v.publicId}`);
    expect(closed.json.visit.status).toBe("confirmed");
    expect(closed.json.visit.slots.some((s: any) => s.available)).toBe(false);
    expect(closed.json.visit.bookingOpen).toBe(false);
    const late = await req(cid, v, 2);
    expect(late.status).toBe(409);
    expect(late.json.code).toBe("deadline_passed");
  });

  it("Georgia time across daylight saving: spring-forward day and the repeated fall-back hour", async () => {
    const cid = await setup();
    // 2027-03-14 is the 23-hour day: 12:00 EDT is 16:00Z, 10:00 EDT 14:00Z
    NOW = new Date("2027-03-01T15:00:00.000Z");
    const v = await mkVisit({
      localDate: "2027-03-14",
      startTime: "12:00",
      endTime: "14:00",
      deadlineLocalDate: "2027-03-10",
      deadlineTime: "12:00",
    });
    expect(v.startAt).toBe("2027-03-14T16:00:00.000Z");
    const adj = await owner(
      "POST",
      "/api/owner/appointments",
      priv({ localDate: "2027-03-14", startTime: "10:00", durationMin: 120 }),
    );
    expect(adj.status).toBe(201); // ends exactly at 12:00 local: adjacent
    expect(adj.json.appointment.endAt).toBe("2027-03-14T16:00:00.000Z");
    const over = await owner(
      "POST",
      "/api/owner/appointments",
      priv({ localDate: "2027-03-14", startTime: "10:00", durationMin: 121 }),
    );
    expect(over.status).toBe(409);
    expect(
      (
        await owner(
          "POST",
          "/api/owner/appointments",
          priv({ localDate: "2027-03-14", startTime: "02:30", durationMin: 30 }),
        )
      ).status,
    ).toBe(422); // does not exist
    // 2026-11-01: 01:30 happens twice and is refused; 13:00 local is unambiguous (EST, 18:00Z)
    NOW = new Date("2026-10-20T15:00:00.000Z");
    expect(
      (
        await owner(
          "POST",
          "/api/owner/appointments",
          priv({ localDate: "2026-11-01", startTime: "01:30", durationMin: 30 }),
        )
      ).status,
    ).toBe(422);
    const fall = await owner(
      "POST",
      "/api/owner/appointments",
      priv({ localDate: "2026-11-01", startTime: "13:00", durationMin: 60 }),
    );
    expect(fall.json.appointment.startAt).toBe("2026-11-01T18:00:00.000Z");
    void cid;
  });

  it("idempotent resident retries and double completion never duplicate", async () => {
    const cid = await setup();
    const v = await mkVisit();
    const requestId = crypto.randomUUID();
    const first = await req(cid, v, 0, { requestId });
    const again = await req(cid, v, 0, { requestId });
    expect([first.status, again.status]).toEqual([201, 200]);
    expect(one("SELECT COUNT(*) n FROM appointments WHERE visit_id = ?", v.id).n).toBe(1);
    await owner("POST", `/api/owner/visits/${v.id}/confirm`);
    const id = one("SELECT id FROM appointments WHERE visit_id = ?", v.id).id;
    const done = await Promise.all(
      [1, 2, 3].map(() =>
        owner("POST", `/api/owner/appointments/${id}/complete`, {
          amountCents: 6500,
          idempotencyKey: uid(),
        }),
      ),
    );
    expect(done.every((r) => r.status === 200)).toBe(true);
    expect(one("SELECT COUNT(*) n FROM inquiries WHERE completion_appointment_id = ?", id).n).toBe(
      1,
    );
  });

  it("canceling a confirmed visit returns each resident record from 'agreed' unless another confirmed appointment keeps it; close/expire never made anyone agreed", async () => {
    const cid = await setup();
    const phoneOf = (ref: string) =>
      one("SELECT phone FROM appointments WHERE public_ref = ?", ref).phone as string;
    const stat = (ref: string) =>
      one(
        "SELECT i.status s FROM inquiries i JOIN appointments a ON a.inquiry_id = i.id WHERE a.public_ref = ?",
        ref,
      ).s as string;
    // a proposed visit that is closed: provisional residents were never 'agreed'
    const vClosed = await mkVisit({
      localDate: "2026-12-14",
      endTime: "14:00",
      deadlineLocalDate: "2026-12-12",
    });
    const p = await req(cid, vClosed, 0);
    expect(stat(p.json.ref)).toBe("contacted");
    await owner("POST", `/api/owner/visits/${vClosed.id}/close`);
    expect(stat(p.json.ref)).toBe("contacted");
    // a confirmed visit that is canceled
    const v = await mkVisit();
    const a = await req(cid, v, 0);
    const b = await req(cid, v, 1);
    await owner("POST", `/api/owner/visits/${v.id}/confirm`);
    expect(stat(a.json.ref)).toBe("agreed");
    // b also holds a second confirmed appointment on another visit (same phone): stays agreed after the first is canceled
    const v2 = await mkVisit({
      localDate: "2026-12-18",
      endTime: "14:00",
      deadlineLocalDate: "2026-12-16",
    });
    await req(cid, v2, 0, { phone: phoneOf(b.json.ref) });
    await owner("POST", `/api/owner/visits/${v2.id}/confirm`);
    await owner("POST", `/api/owner/visits/${v.id}/cancel`);
    expect(stat(a.json.ref)).toBe("contacted"); // last confirmed appointment gone
    expect(stat(b.json.ref)).toBe("agreed"); // a second confirmed appointment keeps it
  });
});
