// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { liveInquirySubmitter } from "../../src/features/inquiry/submit";
import {
  FIELD_STEP,
  SERVER_FIELD_MESSAGES,
  STEP_FIELDS,
  serverFieldErrors,
  type FieldId,
} from "../../src/features/quote/flow";
import {
  computeEstimate,
  pricingVersionOf,
  type PricingConfig,
  type PricingService,
} from "../../src/shared/pricing";
import { SAMPLE_PRICES } from "../../src/shared/pricing-sample";
import { handle } from "../src/index";
import { _setPricingForTests } from "../src/pricing";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

/**
 * What the public quote form does with the Worker's REAL `invalid_input` answers (customer-conversion
 * requirement): every field name the Worker can return maps to a form field with a specific message and a step,
 * a refused submission stores nothing, and the corrected retry (same submission id) stores exactly one inquiry.
 * Requests go through the real Worker `handle` and the real browser submitter. All data fictional.
 */
const ORIGIN = "https://bobs.example";
const NOW = new Date("2026-12-07T15:00:00.000Z");
let env: Env;
const raw = () => (env.DB as any).raw;
const count = () => (raw().prepare("select count(*) n from inquiries").get() as any).n as number;

const tfetch = (async (u: string | URL | Request) =>
  String(u).includes("turnstile")
    ? new Response(JSON.stringify({ success: true }))
    : new Response("", { status: 201 })) as typeof fetch;
const deps = { fetcher: tfetch, now: () => NOW };
let ipn = 0;
const bridge = (async (url: string, init: RequestInit = {}) => {
  const headers = new Headers(init.headers);
  headers.set("origin", ORIGIN);
  headers.set("cf-connecting-ip", `10.3.${Math.floor(ipn / 250)}.${++ipn % 250}`);
  return handle(new Request(`${ORIGIN}${url}`, { ...init, headers }), env, deps);
}) as unknown as typeof fetch;
const submitter = liveInquirySubmitter("", bridge);

const prices = (r: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(r).map(([k, v]) => [k, { status: "priced", cents: v }]),
  ) as PricingService["prices"];
const svc = (id: string, p: PricingService["prices"], o: Partial<PricingService> = {}) =>
  ({
    id,
    name: id.toUpperCase(),
    visible: true,
    available: true,
    customQuote: true,
    hidePrice: false,
    order: 1,
    upgradeTo: "",
    prices: p,
    ...o,
  }) as PricingService;
const config: PricingConfig = {
  services: [
    svc("exterior-shine", prices(SAMPLE_PRICES["exterior-shine"]!)),
    svc("interior-refresh", prices(SAMPLE_PRICES["interior-refresh"]!)),
    svc("hidden-svc", prices({ car: 100 }), { visible: false }),
  ],
  extras: [
    {
      id: "pet",
      name: "Pet hair",
      description: "",
      active: true,
      cents: 4000,
      byVehicle: {},
      appliesTo: ["interior-refresh"],
      includedIn: [],
    },
    {
      id: "wax",
      name: "Wax",
      description: "",
      active: true,
      cents: 3000,
      byVehicle: {},
      appliesTo: ["exterior-shine"],
      includedIn: [],
    },
  ],
  travel: { kind: "flat", cents: 2500 },
  showPrices: true,
  sample: false,
};

beforeEach(() => {
  _setPricingForTests(config);
  env = {
    DB: makeDb(),
    ALLOWED_ORIGIN: ORIGIN,
    ENVIRONMENT: "local",
    DEV_OWNER_EMAIL: "owner@example.com",
    SUBMISSIONS_ENABLED: "true",
    TURNSTILE_SECRET: "t",
  };
});
afterEach(() => _setPricingForTests(null));

const good = (over: Record<string, unknown> = {}) => {
  const sel = { vehicle: "suv", serviceId: "interior-refresh", extraIds: ["pet"], zip: "30132" };
  const est = computeEstimate(config, sel);
  return {
    kind: "quote",
    submissionId: crypto.randomUUID(),
    firstName: "Sam",
    phone: "(770) 555-0100",
    email: "",
    contactPreference: "text",
    vehicle: "suv",
    makeModel: "Ford Escape",
    concerns: ["interior", "pet-hair"],
    conditionChoice: "everyday",
    serviceId: "interior-refresh",
    extras: ["pet"],
    city: "Dallas",
    zip: "30132",
    location: "",
    service: "",
    condition: "",
    date: "",
    time: "",
    flexibleDates: false,
    recurring: false,
    additionalVehicle: false,
    notes: "",
    pricingVersion: pricingVersionOf(config),
    estimateSeen: { subtotalCents: est.subtotalCents, totalCents: est.totalCents },
    ...over,
  } as any;
};

interface Case {
  name: string;
  step: 1 | 2 | 3;
  /** The field name(s) the Worker is expected to name (logged below: this is what it really returns). */
  fields: string[];
  mutate: (i: any) => void;
}
const long = (n: number) => "x".repeat(n);
const CASES: Case[] = [
  // step 1
  { name: "vehicle tampered", step: 1, fields: ["vehicle"], mutate: (i) => (i.vehicle = "bike") },
  { name: "vehicle removed", step: 1, fields: ["vehicle"], mutate: (i) => delete i.vehicle },
  {
    name: "makeModel too long",
    step: 1,
    fields: ["makeModel"],
    mutate: (i) => (i.makeModel = long(81)),
  },
  {
    name: "makeModel line break",
    step: 1,
    fields: ["makeModel"],
    mutate: (i) => (i.makeModel = "a\nb"),
  },
  // step 2
  {
    name: "concern id invalid",
    step: 2,
    fields: ["concerns"],
    mutate: (i) => (i.concerns = ["bogus"]),
  },
  // With a chosen service concerns are optional; only "help me choose" still needs one.
  {
    name: "concerns emptied",
    step: 2,
    fields: ["concerns"],
    mutate: (i) => ((i.concerns = []), (i.serviceId = "help-me-choose"), (i.extras = [])),
  },
  {
    name: "not-sure combined",
    step: 2,
    fields: ["concerns"],
    mutate: (i) => (i.concerns = ["unsure", "interior"]),
  },
  {
    name: "condition id invalid",
    step: 2,
    fields: ["conditionChoice"],
    mutate: (i) => (i.conditionChoice = "bad"),
  },
  {
    name: "service id malformed",
    step: 2,
    fields: ["serviceId"],
    mutate: (i) => (i.serviceId = "Bad Id!"),
  },
  {
    name: "service id unknown",
    step: 2,
    fields: ["serviceId", "extras"],
    mutate: (i) => (i.serviceId = "nope"),
  },
  {
    name: "service hidden",
    step: 2,
    fields: ["serviceId"],
    mutate: (i) => ((i.serviceId = "hidden-svc"), (i.extras = [])),
  },
  { name: "extra id unknown", step: 2, fields: ["extras"], mutate: (i) => (i.extras = ["nope"]) },
  {
    name: "extra incompatible with service",
    step: 2,
    fields: ["extras"],
    mutate: (i) => (i.extras = ["wax"]),
  },
  {
    name: "extras duplicated",
    step: 2,
    fields: ["extras"],
    mutate: (i) => (i.extras = ["pet", "pet"]),
  },
  {
    name: "additionalVehicle not boolean",
    step: 2,
    fields: ["additionalVehicle"],
    mutate: (i) => (i.additionalVehicle = "yes"),
  },
  {
    name: "recurring not boolean",
    step: 2,
    fields: ["recurring"],
    mutate: (i) => (i.recurring = "yes"),
  },
  // step 3
  { name: "zip too short", step: 3, fields: ["zip"], mutate: (i) => (i.zip = "1234") },
  { name: "city too long", step: 3, fields: ["city"], mutate: (i) => (i.city = long(61)) },
  {
    name: "city and zip both empty",
    step: 3,
    fields: ["zip", "location"],
    mutate: (i) => ((i.city = ""), (i.zip = "")),
  },
  { name: "firstName empty", step: 3, fields: ["firstName"], mutate: (i) => (i.firstName = "") },
  { name: "phone invalid", step: 3, fields: ["phone"], mutate: (i) => (i.phone = "abc") },
  { name: "email invalid", step: 3, fields: ["email"], mutate: (i) => (i.email = "not-an-email") },
  {
    name: "email required by preference",
    step: 3,
    fields: ["email"],
    mutate: (i) => (i.contactPreference = "email"),
  },
  { name: "date in the past", step: 3, fields: ["date"], mutate: (i) => (i.date = "2020-01-01") },
  { name: "date impossible", step: 3, fields: ["date"], mutate: (i) => (i.date = "2027-02-30") },
  { name: "time window unknown", step: 3, fields: ["time"], mutate: (i) => (i.time = "noon") },
  { name: "notes too long", step: 3, fields: ["notes"], mutate: (i) => (i.notes = long(1501)) },
  {
    name: "contactPreference unknown",
    step: 3,
    fields: ["contactPreference"],
    mutate: (i) => (i.contactPreference = "fax"),
  },
  // not an input: still a specific message on the last step
  {
    name: "partner code malformed",
    step: 3,
    fields: ["partnerRef"],
    mutate: (i) => (i.partnerRef = "nope"),
  },
  {
    name: "pricing version malformed",
    step: 3,
    fields: ["pricingVersion"],
    mutate: (i) => (i.pricingVersion = "zzz"),
  },
  {
    name: "estimate shape wrong",
    step: 3,
    fields: ["estimateSeen"],
    mutate: (i) => (i.estimateSeen = { subtotalCents: "x", totalCents: 1 }),
  },
  { name: "unknown key", step: 3, fields: ["request"], mutate: (i) => (i.surprise = 1) },
  {
    name: "submission id malformed",
    step: 3,
    fields: ["submissionId"],
    mutate: (i) => (i.submissionId = "abc"),
  },
];

describe("real invalid_input answers from the Worker", () => {
  it.each(CASES)("$name -> fields, step and message", async (c) => {
    const body = good();
    c.mutate(body);
    const res = await submitter.submit(body, "tok");
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toBe("invalid_input");
    // Log what the Worker really returned (names only).
    console.log(`invalid_input [${c.name}] fields=${JSON.stringify(res.fields)}`);
    expect(res.fields).toEqual(c.fields);
    expect(count()).toBe(0); // nothing stored by a refusal

    const errs = serverFieldErrors(res.fields);
    const ids = Object.keys(errs) as FieldId[];
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      expect(errs[id]).toBe(SERVER_FIELD_MESSAGES[id]);
      expect(errs[id]).not.toMatch(/please check this answer/i); // specific, never the old generic text
      expect(errs[id]!.length).toBeGreaterThan(15);
    }
    // The earliest step holding an error is where the form goes; it is a real step NUMBER.
    const step = Math.min(...ids.map(FIELD_STEP));
    expect(step).toBe(c.step);
    expect(typeof FIELD_STEP(ids[0]!)).toBe("number");
    expect(ids.some((id) => STEP_FIELDS[step as 1 | 2 | 3].includes(id))).toBe(true);
  });

  it("no server field name falls through to an empty or technical summary", () => {
    for (const f of ["whatever", "kind", "request", "submissionId", "partnerRef", "estimateSeen"]) {
      const e = serverFieldErrors([f]);
      expect(Object.keys(e)).toEqual(["request"]);
      expect(e.request).toBe(SERVER_FIELD_MESSAGES.request);
    }
    expect(Object.keys(serverFieldErrors([]))).toEqual(["request"]);
    expect(Object.keys(serverFieldErrors(undefined))).toEqual(["request"]);
  });

  it("several refused fields across steps are all reported, earliest step first", async () => {
    const body = good({ vehicle: "bike", zip: "1", notes: long(1501) });
    const res = await submitter.submit(body, "tok");
    if (res.ok) throw new Error("expected refusal");
    expect(new Set(res.fields)).toEqual(new Set(["vehicle", "zip", "notes"]));
    const ids = Object.keys(serverFieldErrors(res.fields)) as FieldId[];
    expect(Math.min(...ids.map(FIELD_STEP))).toBe(1);
  });
});

describe("a refusal stores nothing; the corrected retry stores exactly one", () => {
  it("same submission id: refused, corrected, accepted once; replay is a duplicate, not a second row", async () => {
    const id = crypto.randomUUID();
    const bad = good({ submissionId: id, zip: "1234" });
    const r1 = await submitter.submit(bad, "tok");
    expect(r1).toMatchObject({ ok: false, error: "invalid_input", fields: ["zip"] });
    expect(count()).toBe(0);
    // Corrected AND changed details under the SAME id: nothing was stored, so there is nothing to conflict with.
    const fixed = good({ submissionId: id, zip: "30132", notes: "Gate code is 1234" });
    const r2 = await submitter.submit(fixed, "tok");
    expect(r2).toMatchObject({ ok: true, mode: "live" });
    expect(count()).toBe(1);
    const again = await submitter.submit(fixed, "tok"); // double tap / network retry
    expect(again).toMatchObject({ ok: true });
    expect(count()).toBe(1);
  });

  it("a refusal that is repeated (still wrong) and then fixed still stores once", async () => {
    const id = crypto.randomUUID();
    for (const zip of ["1", "12"]) {
      const r = await submitter.submit(good({ submissionId: id, zip }), "tok");
      expect(r).toMatchObject({ ok: false, error: "invalid_input" });
    }
    expect(count()).toBe(0);
    expect(await submitter.submit(good({ submissionId: id }), "tok")).toMatchObject({ ok: true });
    expect(count()).toBe(1);
  });

  it("an id whose first send WAS stored but is resent with changed details answers conflict (the customer then decides; see duplicate-submission.test.ts)", async () => {
    const id = crypto.randomUUID();
    expect(await submitter.submit(good({ submissionId: id }), "tok")).toMatchObject({ ok: true });
    const changed = await submitter.submit(good({ submissionId: id, notes: "changed" }), "tok");
    expect(changed).toMatchObject({ ok: false, error: "conflict" });
    expect(count()).toBe(1);
  });

  it("pricing_changed (409) stores nothing and leaves the estimate to the Worker's answer", async () => {
    const stale = good({ pricingVersion: "p1-00000000" });
    const r = await submitter.submit(stale, "tok");
    expect(r).toMatchObject({ ok: false, error: "pricing_changed" });
    if (!r.ok) expect(r.pricing?.pricingVersion).toBe(pricingVersionOf(config));
    expect(count()).toBe(0);
    // Same id, current version: accepted once.
    const id = stale.submissionId;
    expect(await submitter.submit(good({ submissionId: id }), "tok")).toMatchObject({ ok: true });
    expect(count()).toBe(1);
  });
});
