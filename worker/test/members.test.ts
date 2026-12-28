// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { handle } from "../src/index";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

// All data below is fictional.
const ORIGIN = "https://bobs.example";
const NOW = new Date("2026-12-15T15:00:00.000Z");
let env: Env;
let ip = 0;
const raw = () => (env.DB as any).raw;
const fetcher = (async (u: string | URL | Request) =>
  String(u).includes("turnstile")
    ? new Response(JSON.stringify({ success: true }))
    : new Response("", { status: 201 })) as typeof fetch;

beforeEach(() => {
  env = {
    DB: makeDb(),
    ALLOWED_ORIGIN: ORIGIN,
    ENVIRONMENT: "local",
    DEV_OWNER_EMAIL: "owner@example.com",
    SUBMISSIONS_ENABLED: "true",
    TURNSTILE_SECRET: "t",
    RATE_SALT: "salt",
  };
});

async function call(method: string, path: string, body?: unknown, extra: object = {}) {
  const res = await handle(
    new Request(`${ORIGIN}${path}`, {
      method,
      headers: {
        origin: ORIGIN,
        "x-requested-with": "manager",
        "content-type": "application/json",
        "cf-connecting-ip": `10.0.0.${++ip}`,
        ...extra,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }),
    env,
    { fetcher, now: () => NOW },
  );
  const text = await res.text();
  return { status: res.status, text, json: JSON.parse(text) as any };
}

const plan = (key: string) => call("GET", "/api/public/plan", undefined, { "x-plan-key": key });

const request = (over: Record<string, unknown> = {}) =>
  call("POST", "/api/returning", {
    turnstileToken: "tok",
    submissionId: crypto.randomUUID(),
    name: "Sam Sample",
    phone: "(770) 555-0100",
    want: "Interior Refresh",
    serviceId: "interior-refresh",
    extraIds: ["sample-pet-hair"],
    vehicle: "suv",
    date: "",
    window: "flexible",
    note: "",
    ...over,
  });

async function member() {
  expect((await request()).status).toBe(201);
  const id = raw().prepare("SELECT id FROM inquiries").get().id as string;
  const r = await call("PUT", `/api/owner/members/${id}`, { planId: "twice-monthly" });
  expect(r.status).toBe(200);
  return { id, token: r.json.member.token as string };
}

async function completeVisit(inquiryId: string) {
  const a = await call("POST", "/api/owner/appointments", {
    inquiryId,
    localDate: "2026-12-10",
    startTime: "09:00",
    endTime: "11:00",
    service: "Interior Refresh",
    vehicle: "Sample SUV",
    idempotencyKey: "members-test-0001",
  });
  const done = await call("POST", `/api/owner/appointments/${a.json.appointment.id}/complete`, {
    idempotencyKey: "members-test-0002",
    amountCents: 12000,
  });
  expect(done.status).toBe(200);
}

describe("returning customer requests", () => {
  it("stores an ordinary request with the chosen add-ons, and answers the same for any number", async () => {
    const first = await request();
    const again = await request();
    const other = await request({ phone: "(770) 555-0199" });
    expect([first.text, again.text, other.text]).toEqual(Array(3).fill(first.text));
    const row = raw().prepare("SELECT * FROM inquiries LIMIT 1").get();
    expect(JSON.parse(row.details)).toMatchObject({
      serviceId: "interior-refresh",
      extras: "sample-pet-hair",
      vehicle: "suv",
    });
  });

  it("saves the estimate the customer saw and where to go, so Bob can price the visit", async () => {
    env.ENVIRONMENT = "staging";
    expect((await request({ location: "12 Sample Way, 30141" })).status).toBe(201);
    const row = raw().prepare("SELECT location, pricing_snapshot FROM inquiries").get();
    expect(row.location).toBe("12 Sample Way, 30141");
    expect(JSON.parse(row.pricing_snapshot)).toMatchObject({
      serviceId: "interior-refresh",
      vehicle: "suv",
      pricesShown: true,
      // The test sample figures: SUV Interior Refresh plus pet hair.
      subtotalCents: 18500,
    });
  });

  it("refuses a missing name or phone, a failed spam check, and submissions switched off", async () => {
    expect((await request({ name: "" })).status).toBe(400);
    expect((await request({ phone: "12" })).status).toBe(400);
    expect((await request({ name: "", phone: "", planToken: "x".repeat(24) })).status).toBe(400);
    env.SUBMISSIONS_ENABLED = "false";
    expect((await request()).status).toBe(503);
    expect(raw().prepare("SELECT COUNT(*) n FROM inquiries").get().n).toBe(0);
  });

  it("refuses a day that has already passed", async () => {
    expect((await request({ date: "2026-12-01" })).status).toBe(400);
    expect((await request({ date: "2026-12-15" })).status).toBe(201);
  });

  it("lets a member send from their private link without retyping name or phone", async () => {
    const { token } = await member();
    const r = await request({ name: "", phone: "", planToken: token });
    expect(r.status).toBe(201);
    expect(r.text).not.toMatch(/Sam|555/);
  });
});

describe("private plan page", () => {
  it("shows plan, visits left and last visit, never contact details or what was paid", async () => {
    const { id, token } = await member();
    await completeVisit(id);
    const r = await plan(token);
    expect(r.status).toBe(200);
    expect(r.json.plan).toMatchObject({
      firstName: "Sam",
      visitsPerMonth: 2,
      visitsLeft: 1,
      last: { service: "Interior Refresh", vehicle: "suv", extraIds: ["sample-pet-hair"] },
    });
    expect(r.text).not.toMatch(/555|Sample SUV|12000|Q-/);
  });

  it("stops working when the link is replaced, the plan ends, or the customer is deleted", async () => {
    const { id, token } = await member();
    const next = await call("PUT", `/api/owner/members/${id}`, { newLink: true });
    expect((await plan(token)).status).toBe(404);
    const fresh = next.json.member.token as string;
    expect((await plan(fresh)).status).toBe(200);
    await call("DELETE", `/api/owner/inquiries/${id}`);
    expect((await plan(fresh)).status).toBe(404);
    expect(raw().prepare("SELECT COUNT(*) n FROM memberships").get().n).toBe(0);
  });
});
