// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import {
  createLiveOwnerScheduling,
  createLivePublicScheduling,
} from "../../src/features/scheduling/live";
import { loadScheduleSpan } from "../../src/features/scheduling/hooks";
import { handle } from "../src/index";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

// Drives the real browser clients through the real Worker handler (fictional data only).
const ORIGIN = "https://bobs.example";
const NOW = new Date("2026-12-07T15:00:00.000Z");
let env: Env;
const raw = () => (env.DB as any).raw;

const tfetch = (async (u: string | URL | Request) =>
  String(u).includes("turnstile")
    ? new Response(JSON.stringify({ success: true }))
    : new Response("", { status: 201 })) as typeof fetch;
const deps = { fetcher: tfetch, now: () => NOW };
let ipn = 0;
const bridge = (async (url: string, init: RequestInit = {}) => {
  const headers = new Headers(init.headers);
  headers.set("origin", ORIGIN);
  headers.set("cf-connecting-ip", `10.1.0.${++ipn % 250}`);
  return handle(new Request(`${ORIGIN}${url}`, { ...init, headers }), env, deps);
}) as unknown as typeof fetch;

beforeEach(() => {
  env = {
    DB: makeDb(),
    ALLOWED_ORIGIN: ORIGIN,
    ENVIRONMENT: "local",
    DEV_OWNER_EMAIL: "owner@example.com",
    SUBMISSIONS_ENABLED: "true",
    TURNSTILE_SECRET: "t",
  };
  raw().exec(
    `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, created_at, updated_at, phone_norm, org_norm, origin, partner_stage)
     VALUES ('PM-AAAAAAAA','s1','partnership','agreed','Pat Manager','(770) 555-0100','pat@example.com','Dallas, GA','{"org":"Maple Court"}','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z','7705550100','maple court','manual','active')`,
  );
});

describe("live clients against the real Worker", () => {
  it("owner and public clients parse every response shape", async () => {
    const o = createLiveOwnerScheduling({ fetcher: bridge, base: "" });
    const p = createLivePublicScheduling({
      fetcher: bridge,
      base: "",
      turnstile: async () => "ok",
    });
    const settings = await o.activateCommunity("PM-AAAAAAAA");
    expect(settings.communityId).toMatch(/\S/);
    expect((await o.getCommunitySettings("PM-AAAAAAAA")).communityId).toBe(settings.communityId);
    const svc = {
      name: "Interior refresh",
      description: "Vacuum, wipe-down.",
      suitability: "Cars.",
      priceCents: 6500,
      durationMin: 45,
      bufferMin: 15,
      setupMin: 0,
      packMin: 0,
    };
    expect((await o.saveCommunityService(svc)).name).toBe("Interior refresh");
    expect((await o.getCommunityService())?.priceCents).toBe(6500);
    const visit = await o.createVisit({
      partnerId: "PM-AAAAAAAA",
      localDate: "2026-12-11",
      startTime: "12:00",
      endTime: "16:00",
      deadlineLocalDate: "2026-12-09",
      deadlineTime: "18:00",
      service: svc,
      publicArrival: "Park by the clubhouse.",
      idempotencyKey: "idem-1-abcdef12",
    } as any);
    expect(visit.slots.length).toBeGreaterThan(0);
    expect((await o.listVisits()).length).toBe(1);
    const sched = await o.getSchedule("2026-12-07", "2026-12-14");
    expect(sched.visits.length).toBe(1);
    const pc = await p.getCommunity(settings.communityId!);
    expect(pc.visits.length).toBe(1);
    const pv = await p.getVisit(settings.communityId!, pc.visits[0]!.visitId);
    expect(pv.visit.slots.length).toBeGreaterThan(0);
    const r = await p.requestSlot(settings.communityId!, pc.visits[0]!.visitId, {
      slotIndex: 0,
      name: "Zelda Zephyr",
      phone: "(770) 555-2001",
      vehicle: "Honda Civic",
      suitableConfirmed: true,
      requestId: crypto.randomUUID(),
    } as any);
    expect(r.ref).toMatch(/\S/);
    expect(r.statusToken).toMatch(/\S/);
    const st = await p.getStatus(r.statusToken);
    expect(st.ref).toBe(r.ref);
  });

  it("a customer's year-long schedule loads in short requests (the Worker refuses one long request)", async () => {
    const o = createLiveOwnerScheduling({ fetcher: bridge, base: "" });
    // One request for about a year is refused: this is what the inquiry page used to send (it showed no appointment).
    await expect(o.getSchedule("2026-06-11", "2027-06-06")).rejects.toThrow();
    const a = await o.createPrivate({
      newCustomer: { name: "Fiona Fictional", phone: "(770) 555-3003" },
      localDate: "2026-12-11",
      startTime: "10:00",
      durationMin: 60,
      vehicle: "Honda Civic",
      service: "Interior refresh",
      idempotencyKey: "idem-span-abcdef12",
    } as any);
    const span = await loadScheduleSpan(o, "2026-06-11", "2027-06-06");
    expect(span.appointments.map((x) => x.id)).toContain(a.id);
    expect(new Set(span.appointments.map((x) => x.id)).size).toBe(span.appointments.length);
    // an appointment far ahead (inside the same year) is found too
    const far = await o.createPrivate({
      newCustomer: { name: "Gus Fictional", phone: "(770) 555-4004" },
      localDate: "2027-04-20",
      startTime: "10:00",
      durationMin: 60,
      vehicle: "Honda Civic",
      service: "Interior refresh",
      idempotencyKey: "idem-span-bcdefg23",
    } as any);
    const span2 = await loadScheduleSpan(o, "2026-06-11", "2027-06-06");
    expect(span2.appointments.map((x) => x.id)).toEqual(expect.arrayContaining([a.id, far.id]));
  });
});
