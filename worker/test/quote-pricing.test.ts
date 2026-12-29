// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createLiveOwnerQuotes } from "../../src/features/quote/owner-quote";
import { fetchLivePricing } from "../../src/features/quote/pricing-client";
import { createLiveOwnerScheduling } from "../../src/features/scheduling/live";
import { classifyFailure, liveInquirySubmitter } from "../../src/features/inquiry/submit";
import {
  computeEstimate,
  pricingVersionOf,
  type PricingConfig,
  type PricingService,
} from "../../src/shared/pricing";
import { buildPricingConfig } from "../../src/shared/pricing-content";
import { SAMPLE_PRICES } from "../../src/shared/pricing-sample";
import { handle } from "../src/index";
import { _setPricingForTests, canonicalPricing } from "../src/pricing";
import { REQUIRED_SCHEMA } from "../src/schema";
import { createSession, hmacHex } from "../src/staging-auth";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

// All data fictional.
const ORIGIN = "https://bobs.example";
const NOW = new Date("2026-12-07T15:00:00.000Z");
let env: Env;
const raw = () => (env.DB as any).raw;
const count = (t: string) =>
  (raw().prepare(`select count(*) n from ${t}`).get() as any).n as number;

const tfetch = (async (u: string | URL | Request) =>
  String(u).includes("turnstile")
    ? new Response(JSON.stringify({ success: true }))
    : new Response("", { status: 201 })) as typeof fetch;
const deps = { fetcher: tfetch, now: () => NOW };
let ipn = 0;
const bridge = (async (url: string, init: RequestInit = {}) => {
  const headers = new Headers(init.headers);
  headers.set("origin", ORIGIN);
  headers.set("cf-connecting-ip", `10.2.0.${++ipn % 250}`);
  return handle(new Request(`${ORIGIN}${url}`, { ...init, headers }), env, deps);
}) as unknown as typeof fetch;

/* ------------------------------------------------------------------- config under test */

const prices = (r: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(r).map(([k, v]) => [k, { status: "priced", cents: v }]),
  ) as PricingService["prices"];
const svc = (
  id: string,
  p: PricingService["prices"],
  o: Partial<PricingService> = {},
): PricingService => ({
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
});
const baseConfig = (o: Partial<PricingConfig> = {}): PricingConfig => ({
  services: [
    svc("exterior-shine", prices(SAMPLE_PRICES["exterior-shine"]!)),
    svc("interior-refresh", prices(SAMPLE_PRICES["interior-refresh"]!)),
    svc("thorough-clean", prices(SAMPLE_PRICES["thorough-clean"]!)),
    svc("hidden-svc", prices({ car: 100 }), { visible: false }),
    svc("no-car", { car: { status: "unavailable" }, suv: { status: "priced", cents: 9000 } }),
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
      appliesTo: ["thorough-clean"],
      includedIn: ["thorough-clean"],
    },
  ],
  travel: { kind: "flat", cents: 2500 },
  showPrices: true,
  sample: false,
  ...o,
});
let config: PricingConfig;

beforeEach(() => {
  config = baseConfig();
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

/* ------------------------------------------------------------------- helpers */

const quote = (over: Record<string, unknown> = {}) => {
  const sel = { vehicle: "suv", serviceId: "interior-refresh", extraIds: ["pet"], zip: "30132" };
  const est = computeEstimate(config, sel);
  return {
    kind: "quote",
    submissionId: crypto.randomUUID(),
    firstName: "Sam",
    phone: "(770) 555-0100",
    email: "sam@example.com",
    contactPreference: "email",
    vehicle: "suv",
    concerns: ["interior", "pet-hair"],
    conditionChoice: "everyday",
    serviceId: "interior-refresh",
    extras: ["pet"],
    city: "Dallas",
    zip: "30132",
    additionalVehicle: false,
    pricingVersion: pricingVersionOf(config),
    estimateSeen: { subtotalCents: est.subtotalCents, totalCents: est.totalCents },
    ...over,
  };
};
const submit = (inquiry: unknown, ip = "9.9.9.9") =>
  handle(
    new Request(`${ORIGIN}/api/inquiries`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN, "cf-connecting-ip": ip },
      body: JSON.stringify({ turnstileToken: "tok", inquiry }),
    }),
    env,
    deps,
  );
const owner = async (method: string, path: string, body?: unknown, e: Env = env) => {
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
    deps,
  );
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
};
const stored = async (id: string) =>
  (await owner("GET", `/api/owner/inquiries/${id}`)).json.inquiry;

/* ------------------------------------------------------------------- migration */

describe("migration 0007", () => {
  const MIG = readFileSync("worker/migrations/0007_quote_pricing.sql", "utf8");
  const DOWN = readFileSync("worker/migrations/rollback/0007_down.sql", "utf8");
  const at6 = () => {
    const db = makeDb("0006");
    db.raw.exec(
      `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, created_at, updated_at, phone_norm, completed_amount_cents)
       VALUES ('Q-OLD00001','s1','quote','completed','Jordan','(770) 555-0142','j@example.com','GA','{"vehicle":"suv"}','2026-01-02T00:00:00Z','2026-01-02T00:00:00Z','7705550142',12000)`,
    );
    db.raw.exec(
      "INSERT INTO audit_log (at, action) VALUES ('t','visit_create'),('t2','export_csv')",
    );
    return db;
  };
  it("is additive: old rows unchanged, new columns null, version 7", () => {
    const db = at6();
    const before = db.raw.prepare("SELECT * FROM inquiries").all() as any[];
    db.raw.exec(MIG);
    const after = db.raw.prepare("SELECT * FROM inquiries").all() as any[];
    for (const k of Object.keys(before[0])) expect(after[0][k], k).toEqual(before[0][k]);
    expect(after[0].pricing_snapshot).toBeNull();
    expect(after[0].pricing_version).toBeNull();
    expect((db.raw.prepare("SELECT version v FROM schema_meta").get() as any).v).toBe(7);
    expect(REQUIRED_SCHEMA).toBe(10);
    expect((db.raw.prepare("SELECT COUNT(*) n FROM audit_log").get() as any).n).toBe(2);
    db.raw.exec("INSERT INTO audit_log (at, action) VALUES ('t','quote_communicate')");
    expect(() => db.raw.exec("INSERT INTO audit_log (at, action) VALUES ('t','nope')")).toThrow();
  });
  it("constrains quotes (status, basis, non-negative cents)", () => {
    const db = at6();
    db.raw.exec(MIG);
    const ins = (cols: string, vals: string) =>
      db.raw.exec(
        `INSERT INTO quotes (inquiry_id, ${cols}, created_at, updated_at) VALUES ('Q-1', ${vals}, 't', 't')`,
      );
    ins("status", "'draft'");
    expect(() =>
      db.raw.exec("INSERT INTO quotes (inquiry_id, created_at, updated_at) VALUES ('Q-1','t','t')"),
    ).toThrow(/UNIQUE/);
    expect(() =>
      db.raw.exec(
        "INSERT INTO quotes (inquiry_id, status, created_at, updated_at) VALUES ('Q-2','sent','t','t')",
      ),
    ).toThrow();
    expect(() =>
      db.raw.exec(
        "INSERT INTO quotes (inquiry_id, final_cents, created_at, updated_at) VALUES ('Q-3',-1,'t','t')",
      ),
    ).toThrow();
    expect(() =>
      db.raw.exec(
        "INSERT INTO quotes (inquiry_id, miles_basis, created_at, updated_at) VALUES ('Q-4','sideways','t','t')",
      ),
    ).toThrow();
  });
  it("rolls back cleanly (inquiries kept) and can be re-applied", () => {
    const db = at6();
    db.raw.exec(MIG);
    db.raw.exec("INSERT INTO audit_log (at, action) VALUES ('t3','quote_save')");
    db.raw.exec(DOWN);
    expect(() => db.raw.prepare("SELECT * FROM quotes").all()).toThrow();
    expect(() => db.raw.prepare("SELECT pricing_snapshot FROM inquiries").all()).toThrow();
    expect((db.raw.prepare("SELECT version v FROM schema_meta").get() as any).v).toBe(6);
    expect((db.raw.prepare("SELECT completed_amount_cents c FROM inquiries").get() as any).c).toBe(
      12000,
    );
    expect((db.raw.prepare("SELECT COUNT(*) n FROM audit_log").get() as any).n).toBe(2);
    db.raw.exec(MIG);
    expect((db.raw.prepare("SELECT version v FROM schema_meta").get() as any).v).toBe(7);
  });
  it("a Worker at schema 7 answers 503 schema_outdated until 0007 is applied; nothing stored", async () => {
    env.DB = makeDb("0006");
    const r = await submit(quote());
    expect(r.status).toBe(503);
    expect(((await r.json()) as any).error.reason).toBe("schema_outdated");
    expect(count("inquiries")).toBe(0);
  });
});

/* ------------------------------------------------------------------- submission */

describe("public submission: server-side pricing", () => {
  it("stores the inquiry and an immutable snapshot of exactly what was shown", async () => {
    const r = await submit(quote());
    expect(r.status).toBe(201);
    const ref = ((await r.json()) as any).reference;
    const i = await stored(ref);
    expect(i.location).toBe("Dallas 30132");
    expect(i.details).toMatchObject({
      vehicle: "suv",
      concern: "interior",
      concerns: "interior,pet-hair",
      conditionChoice: "everyday",
      service: "INTERIOR-REFRESH",
      serviceId: "interior-refresh",
      extras: "pet",
      zip: "30132",
      city: "Dallas",
      contactPreference: "email",
      additionalVehicle: false,
    });
    expect(i.pricing).toMatchObject({
      v: 1,
      vehicle: "suv",
      serviceId: "interior-refresh",
      serviceName: "INTERIOR-REFRESH",
      serviceCents: 14500,
      extras: [{ id: "pet", name: "Pet hair", cents: 4000 }],
      travel: { policy: "flat", status: "fee", cents: 2500, zip: "30132" },
      subtotalCents: 21000,
      totalCents: 21000,
      complete: true,
      unknown: [],
      pricingVersion: pricingVersionOf(config),
    });
    expect(JSON.stringify(i.details)).not.toMatch(/pricingVersion|estimateSeen/);
  });

  it("the snapshot never changes after the config changes, a service is renamed or hidden", async () => {
    const ref = ((await (await submit(quote())).json()) as any).reference;
    const before = raw()
      .prepare("select pricing_snapshot s, pricing_version v from inquiries")
      .get();
    config = baseConfig({
      services: config.services.map((s) =>
        s.id === "interior-refresh"
          ? {
              ...s,
              name: "Renamed",
              visible: false,
              prices: prices({ car: 1, suv: 2, truck: 3, "large-suv": 4 }),
            }
          : s,
      ),
      extras: [],
      travel: { kind: "included" },
    });
    _setPricingForTests(config);
    const after = raw()
      .prepare("select pricing_snapshot s, pricing_version v from inquiries")
      .get();
    expect(after).toEqual(before);
    expect((await stored(ref)).pricing.serviceName).toBe("INTERIOR-REFRESH");
    expect((await stored(ref)).pricing.totalCents).toBe(21000);
  });

  it("rejects a tampered price (estimateSeen) with pricing_changed and stores NOTHING", async () => {
    const r = await submit(quote({ estimateSeen: { subtotalCents: 100, totalCents: 100 } }));
    expect(r.status).toBe(409);
    const j = (await r.json()) as any;
    expect(j.ok).toBe(false);
    expect(j.error.code).toBe("pricing_changed");
    expect(j.pricing.pricingVersion).toBe(pricingVersionOf(config));
    expect(j.pricing.estimate.totalCents).toBe(21000);
    expect(j.pricing.problems).toEqual([]);
    expect(count("inquiries")).toBe(0);
  });

  it("a changed pricingVersion → pricing_changed with the updated estimate; nothing stored; resubmit works", async () => {
    const q = quote();
    config = baseConfig({ travel: { kind: "flat", cents: 3000 } });
    _setPricingForTests(config);
    const r = await submit(q);
    expect(r.status).toBe(409);
    const j = (await r.json()) as any;
    expect(j.error.code).toBe("pricing_changed");
    expect(j.pricing.estimate.totalCents).toBe(21500);
    expect(j.pricing.pricingVersion).toBe(pricingVersionOf(config));
    expect(count("inquiries")).toBe(0);
    const again = quote({
      submissionId: q.submissionId,
      pricingVersion: j.pricing.pricingVersion,
      estimateSeen: {
        subtotalCents: j.pricing.estimate.subtotalCents,
        totalCents: j.pricing.estimate.totalCents,
      },
    });
    expect((await submit(again, "9.9.9.8")).status).toBe(201);
    expect(
      (await stored(((await (await submit(again, "9.9.9.7")).json()) as any).reference)).pricing
        .totalCents,
    ).toBe(21500);
  });

  it("a service hidden since the form loaded: pricing_changed lists the problem and no estimate", async () => {
    const q = quote();
    config = baseConfig({
      services: config.services.map((s) =>
        s.id === "interior-refresh" ? { ...s, visible: false } : s,
      ),
    });
    _setPricingForTests(config);
    const j = (await (await submit(q)).json()) as any;
    expect(j.error.code).toBe("pricing_changed");
    expect(j.pricing.estimate).toBeNull();
    expect(j.pricing.problems).toEqual([{ code: "service_hidden", id: "interior-refresh" }]);
    expect(count("inquiries")).toBe(0);
  });

  it("an extra no longer included/applicable is reported as removed", async () => {
    const q = quote();
    config = baseConfig({
      extras: config.extras.map((e) => (e.id === "pet" ? { ...e, active: false } : e)),
    });
    _setPricingForTests(config);
    const j = (await (await submit(q)).json()) as any;
    expect(j.pricing.removedExtras).toEqual([{ id: "pet", reason: "inactive" }]);
    expect(j.pricing.estimate.extrasCents).toBe(0);
  });

  describe("tampering with the current version is a plain invalid_input (nothing stored)", () => {
    const bad = async (over: Record<string, unknown>, fields: string[], sel?: object) => {
      const base = quote(over);
      if (sel) {
        const est = computeEstimate(config, {
          vehicle: "suv",
          serviceId: "interior-refresh",
          extraIds: [],
          ...sel,
        });
        base.estimateSeen = { subtotalCents: est.subtotalCents, totalCents: est.totalCents };
      }
      const r = await submit(base);
      expect(r.status).toBe(400);
      const j = (await r.json()) as any;
      expect(j.error.code).toBe("invalid_input");
      expect(j.error.fields).toEqual(fields);
      expect(count("inquiries")).toBe(0);
    };
    it("hidden service", () => bad({ serviceId: "hidden-svc", extras: [] }, ["serviceId"]));
    it("unknown service", () => bad({ serviceId: "ghost", extras: [] }, ["serviceId"]));
    it("vehicle the service is not offered for", () =>
      bad({ serviceId: "no-car", vehicle: "car", extras: [] }, ["serviceId"]));
    it("extra that does not apply to the service", () =>
      bad({ serviceId: "exterior-shine", extras: ["pet"] }, ["extras"]));
    it("extra already included in the service (never double charged)", () =>
      bad({ serviceId: "thorough-clean", extras: ["wax"] }, ["extras"]));
    it("unknown extra", () => bad({ extras: ["ghost"] }, ["extras"]));
    it("pricing fields without a pricingVersion", () =>
      bad({ pricingVersion: undefined }, ["pricingVersion"]));
  });

  it("help-me-choose and 'other' vehicles are accepted and carry no invented price", async () => {
    const q = quote({ serviceId: "help-me-choose", extras: [], vehicle: "other" });
    const est = computeEstimate(config, {
      vehicle: "other",
      serviceId: "help-me-choose",
      extraIds: [],
    });
    q.estimateSeen = { subtotalCents: est.subtotalCents, totalCents: est.totalCents };
    const r = await submit(q);
    expect(r.status).toBe(201);
    const i = await stored(((await r.json()) as any).reference);
    expect(i.pricing).toMatchObject({
      serviceId: "",
      serviceCents: null,
      totalCents: null,
      complete: false,
    });
    expect(i.pricing.unknown).toContain("service");
    expect(i.details.service).toBe("Help me choose");
  });

  it("when prices are not shown the snapshot holds no money and the browser's numbers must say so too", async () => {
    config = baseConfig({ showPrices: false });
    _setPricingForTests(config);
    const r = await submit(
      quote({ extras: [], estimateSeen: { subtotalCents: 14500, totalCents: null } }),
    );
    // the browser claimed a total the server will not show: a mismatch, not a price
    expect(r.status).toBe(409);
    const q = quote({ extras: [], estimateSeen: { subtotalCents: 0, totalCents: null } });
    const ok = await submit(q, "9.9.9.5");
    expect(ok.status).toBe(201);
    const i = await stored(((await ok.json()) as any).reference);
    expect(i.pricing).toMatchObject({ pricesShown: false, serviceCents: null, totalCents: null });
  });

  it("idempotent replay returns the original reference, even after a price change; changed content conflicts", async () => {
    const q = quote();
    const a = (await (await submit(q)).json()) as any;
    config = baseConfig({ travel: { kind: "flat", cents: 9900 } });
    _setPricingForTests(config);
    const r2 = await submit(q, "9.9.9.4");
    expect(r2.status).toBe(200);
    expect(((await r2.json()) as any).reference).toBe(a.reference);
    expect(count("inquiries")).toBe(1);
    const r3 = await submit({ ...q, notes: "different" }, "9.9.9.3");
    expect(r3.status).toBe(409);
    expect(((await r3.json()) as any).error.code).toBe("conflict");
  });

  it("a rename between the original and a retry is not a conflict", async () => {
    const q = quote();
    await submit(q);
    config = baseConfig({
      services: config.services.map((s) =>
        s.id === "interior-refresh" ? { ...s, name: "Renamed" } : s,
      ),
    });
    _setPricingForTests(config);
    expect((await submit(q, "9.9.9.2")).status).toBe(200);
  });

  it("stays closed unless SUBMISSIONS_ENABLED=true", async () => {
    env.SUBMISSIONS_ENABLED = "false";
    expect((await submit(quote())).status).toBe(503);
    expect(count("inquiries")).toBe(0);
  });

  it("success is reported only after the durable write (a storage failure is a 503, nothing claimed)", async () => {
    const real = env.DB.prepare.bind(env.DB);
    env.DB.prepare = ((sql: string) => {
      if (/INSERT OR IGNORE INTO inquiries/.test(sql)) throw new Error("disk");
      return real(sql);
    }) as any;
    const r = await submit(quote());
    expect(r.status).toBe(503);
    expect(((await r.json()) as any).ok).toBe(false);
  });
});

describe("contact preference and an absent email", () => {
  it("text / call without an email is accepted; nothing is invented", async () => {
    for (const pref of ["text", "call"]) {
      const r = await submit(
        quote({ email: undefined, contactPreference: pref }),
        `8.8.8.${pref.length}`,
      );
      expect(r.status, pref).toBe(201);
    }
    const rows = raw().prepare("select email, email_norm, details from inquiries").all() as any[];
    for (const row of rows) {
      expect(row.email).toBe("");
      expect(row.email_norm).toBe("");
      expect(row.details).not.toMatch(/@/);
    }
  });
  it("email preference requires an email; an invalid email is refused even when optional", async () => {
    const r = await submit(quote({ email: undefined, contactPreference: "email" }));
    expect(r.status).toBe(400);
    expect(((await r.json()) as any).error.fields).toEqual(["email"]);
    const r2 = await submit(quote({ email: "", contactPreference: "email" }), "8.8.8.9");
    expect(r2.status).toBe(400);
    const r3 = await submit(quote({ email: "nope", contactPreference: "text" }), "8.8.8.10");
    expect(r3.status).toBe(400);
    expect(count("inquiries")).toBe(0);
  });
  it("a form built before this change (single concern, email + location, no pricing fields) still works", async () => {
    const r = await submit({
      kind: "quote",
      submissionId: crypto.randomUUID(),
      firstName: "Old",
      phone: "(770) 555-0100",
      email: "old@example.com",
      vehicle: "truck",
      concern: "exterior",
      location: "Dallas, GA",
      service: "Exterior Shine",
    });
    expect(r.status).toBe(201);
    const i = await stored(((await r.json()) as any).reference);
    expect(i.pricing).toBeNull();
    expect(i.location).toBe("Dallas, GA");
    expect(i.details.service).toBe("Exterior Shine");
  });
  it("contact-less records work through search, history, export and the customer list", async () => {
    const a = (await (
      await submit(quote({ email: undefined, contactPreference: "text" }), "7.7.7.1")
    ).json()) as any;
    const b = (await (
      await submit(quote({ email: undefined, contactPreference: "call" }), "7.7.7.2")
    ).json()) as any;
    const list = await owner("GET", "/api/owner/inquiries?q=sam&limit=25");
    expect(list.json.inquiries).toHaveLength(2);
    const hist = await owner("GET", `/api/owner/inquiries/${a.reference}/history`);
    expect(hist.json.matches.map((m: any) => m.inquiry.id)).toEqual([b.reference]);
    expect(hist.json.matches[0].matchedBy).toEqual(["phone"]); // never by an empty email
    const res = await handle(new Request(`${ORIGIN}/api/owner/export.csv`), env, deps);
    const csv = await res.text();
    expect(csv).toContain("Preferred contact");
    expect(csv).toContain('"text"');
    expect(csv).toContain("210.00");
  });
});

describe("public pricing endpoint", () => {
  it("returns the version and config; amounts are stripped when prices are not shown", async () => {
    const live = await fetchLivePricing(bridge, "");
    expect(live?.pricingVersion).toBe(pricingVersionOf(config));
    expect(live?.showPrices).toBe(true);
    expect(live?.config.services[0]!.prices.car).toEqual({ status: "priced", cents: 7500 });
    config = baseConfig({ showPrices: false });
    _setPricingForTests(config);
    const hid = await fetchLivePricing(bridge, "");
    expect(hid?.pricingVersion).toBe(pricingVersionOf(config));
    expect(JSON.stringify(hid?.config)).not.toMatch(/"cents":\d/);
    expect(hid?.config.travel).toEqual({ kind: "flat", cents: null });
  });
  it("production content ships no prices and no sample; staging serves the sample matrix", () => {
    _setPricingForTests(null);
    const prod = canonicalPricing({ ENVIRONMENT: "production" });
    expect(prod.config.showPrices).toBe(false);
    expect(prod.config.sample).toBe(false);
    expect(prod.config.services.every((s) => Object.keys(s.prices).length === 0)).toBe(true);
    expect(prod.issues).toEqual([]);
    const stg = canonicalPricing({ ENVIRONMENT: "staging" });
    expect(stg.config.sample).toBe(true);
    expect(stg.config.showPrices).toBe(true);
    expect(
      canonicalPricing({ ENVIRONMENT: "staging", STAGING_SHOW_PRICES: "false" }).config.showPrices,
    ).toBe(false);
    expect(stg.version).not.toBe(prod.version);
  });
  it("the Worker and the static site build the same config from the same files (parity)", async () => {
    const { fillFile } = await import("../../scripts/content-shapes.mjs");
    const s = (await import("../../src/content/services.json")).default;
    const e = (await import("../../src/content/extras.json")).default;
    const t = (await import("../../src/content/travel.json")).default;
    const z = (await import("../../src/content/zip-miles.json")).default;
    const site = buildPricingConfig({
      zipMiles: z,
      services: fillFile("services", s),
      extras: fillFile("extras", e),
      travel: fillFile("travel", t),
      showPrices: true,
      sample: true,
    }).config;
    _setPricingForTests(null);
    expect(canonicalPricing({ ENVIRONMENT: "staging" }).version).toBe(pricingVersionOf(site));
  });
});

/* ------------------------------------------------------------------- owner quote */

async function makeInquiry(over: Record<string, unknown> = {}) {
  const r = await submit(quote(over), `6.6.${++ipn % 250}.${ipn % 200}`);
  return ((await r.json()) as any).reference as string;
}
const P = (id: string) => `/api/owner/inquiries/${id}/quote`;

describe("owner quote API", () => {
  it("GET: no quote yet → the immutable website snapshot and defaults from it", async () => {
    const id = await makeInquiry();
    const r = await owner("GET", P(id));
    expect(r.status).toBe(200);
    expect(r.json.ok).toBe(true);
    expect(r.json.quote).toBeNull();
    expect(r.json.website.totalCents).toBe(21000);
    expect(r.json.defaults).toMatchObject({
      serviceId: "interior-refresh",
      serviceCents: 14500,
      extras: [{ id: "pet", cents: 4000 }],
    });
    expect(r.json.appointmentPriceCents).toBeNull();
  });

  const full = (o: Record<string, unknown> = {}) => ({
    serviceId: "interior-refresh",
    serviceCents: 14500,
    extras: [{ id: "pet", name: "Pet hair", cents: 4000 }],
    additional: { label: "Heavy stains", cents: 2000 },
    travel: { cents: 2500 },
    ...o,
  });

  it("draft → complete total computed server-side; communicate records it and moves the inquiry to quoted", async () => {
    const id = await makeInquiry();
    const put = await owner("PUT", P(id), full({ customerNote: "See you Friday" }));
    expect(put.status).toBe(200);
    const q = put.json.quote;
    expect(q).toMatchObject({
      status: "draft",
      revision: 1,
      service: { id: "interior-refresh", name: "INTERIOR-REFRESH", cents: 14500 },
      additional: { label: "Heavy stains", cents: 2000 },
      computed: { subtotalCents: 23000, totalCents: 23000, complete: true, unknown: [] },
      finalCents: 23000,
      finalExplicit: false,
      customerNote: "See you Friday",
      communicatedAt: null,
    });
    expect(put.json.appointmentPriceCents).toBeNull(); // a draft is not communicated
    const done = await owner("POST", `${P(id)}/communicate`, {});
    expect(done.status).toBe(200);
    expect(done.json.quote).toMatchObject({ status: "communicated", finalCents: 23000 });
    expect(done.json.quote.history).toEqual([
      { revision: 1, finalCents: 23000, communicatedAt: NOW.toISOString() },
    ]);
    expect(done.json.appointmentPriceCents).toBe(23000);
    expect((await stored(id)).status).toBe("quoted");
    // idempotent
    const again = await owner("POST", `${P(id)}/communicate`, {});
    expect(again.json.quote.history).toHaveLength(1);
    // the website estimate is untouched
    expect((await stored(id)).pricing.totalCents).toBe(21000);
  });

  it("an unknown mandatory component blocks 'complete' unless the owner sets an explicit all-inclusive amount", async () => {
    const id = await makeInquiry();
    const put = await owner("PUT", P(id), full({ travel: {} })); // travel unknown (policy flat, nothing entered)
    expect(put.json.quote.computed).toMatchObject({
      subtotalCents: 20500,
      totalCents: null,
      complete: false,
      unknown: ["travel"],
    });
    expect(put.json.quote.finalCents).toBeNull();
    const blocked = await owner("POST", `${P(id)}/communicate`, {});
    expect(blocked.status).toBe(422);
    expect(blocked.json.error.code).toBe("incomplete_quote");
    expect((await stored(id)).status).toBe("new");
    // explicit final without a number is invalid
    expect((await owner("PUT", P(id), full({ travel: {}, finalExplicit: true }))).status).toBe(422);
    const ex = await owner(
      "PUT",
      P(id),
      full({ travel: {}, finalExplicit: true, finalCents: 22000 }),
    );
    expect(ex.json.quote).toMatchObject({
      finalCents: 22000,
      finalExplicit: true,
      computed: { complete: false },
    });
    expect((await owner("POST", `${P(id)}/communicate`, {})).status).toBe(200);
  });

  it("unknown service/extra/additional prices are unknown, never 0", async () => {
    const id = await makeInquiry();
    const r = await owner("PUT", P(id), {
      serviceId: "interior-refresh",
      extras: [{ id: "pet", name: "Pet", cents: null }],
      additional: { label: "x", cents: null },
      travel: { waived: true },
    });
    expect(r.json.quote.computed.unknown).toEqual(["service", "extra:pet", "additional"]);
    expect(r.json.quote.computed.totalCents).toBeNull();
    expect(r.json.quote.travel).toMatchObject({ cents: 0, waived: true });
  });

  it("mileage fee is computed server-side with the shared helper; override and waive work", async () => {
    _setPricingForTests({
      ...config,
      travel: { kind: "mileage", perMileCents: 100, includedMiles: 10, basis: "one-way" },
    });
    const id = await makeInquiry({
      zip: "30132",
      estimateSeen: undefined,
      pricingVersion: pricingVersionOf({
        ...config,
        travel: { kind: "mileage", perMileCents: 100, includedMiles: 10, basis: "one-way" },
      }),
    });
    const a = await owner("PUT", P(id), full({ travel: { mileage: { oneWayMiles: 12.1 } } }));
    expect(a.json.quote.travel).toMatchObject({
      cents: 300,
      override: false,
      mileage: {
        oneWayMiles: 12.1,
        basis: "one-way",
        includedMiles: 10,
        extraMiles: 3,
        ratePerMileCents: 100,
      },
    });
    const rt = await owner(
      "PUT",
      P(id),
      full({ travel: { mileage: { oneWayMiles: 12.1, basis: "round-trip" } } }),
    );
    expect(rt.json.quote.travel.cents).toBe(1500); // ceil(24.2)=25 miles - 10 included = 15 x $1
    const ov = await owner(
      "PUT",
      P(id),
      full({ travel: { cents: 500, override: true, mileage: { oneWayMiles: 12.1 } } }),
    );
    expect(ov.json.quote.travel).toMatchObject({ cents: 500, override: true });
    const wv = await owner(
      "PUT",
      P(id),
      full({ travel: { waived: true, mileage: { oneWayMiles: 12.1 } } }),
    );
    expect(wv.json.quote.travel).toMatchObject({ cents: 0, waived: true, override: false });
    const below = await owner("PUT", P(id), full({ travel: { mileage: { oneWayMiles: 4 } } }));
    expect(below.json.quote.travel.cents).toBe(0);
    expect(below.json.quote.computed.complete).toBe(true);
    // invalid
    expect(
      (await owner("PUT", P(id), full({ travel: { mileage: { oneWayMiles: -1 } } }))).status,
    ).toBe(422);
    expect(
      (await owner("PUT", P(id), full({ travel: { cents: 5, override: true, waived: true } })))
        .status,
    ).toBe(422);
    expect(
      (await owner("PUT", P(id), full({ travel: { override: true, mileage: { oneWayMiles: 3 } } })))
        .status,
    ).toBe(422);
  });

  it("mileage needs a policy: with no mileage policy the owner supplies the terms, else it is invalid", async () => {
    const id = await makeInquiry();
    expect(
      (await owner("PUT", P(id), full({ travel: { mileage: { oneWayMiles: 20 } } }))).status,
    ).toBe(422);
    const r = await owner(
      "PUT",
      P(id),
      full({
        travel: {
          mileage: { oneWayMiles: 20, basis: "one-way", includedMiles: 5, ratePerMileCents: 50 },
        },
      }),
    );
    expect(r.json.quote.travel.cents).toBe(750);
  });

  it("revising a communicated quote: revision + 1, back to draft, history keeps the previous amount", async () => {
    const id = await makeInquiry();
    await owner("PUT", P(id), full());
    await owner("POST", `${P(id)}/communicate`, {});
    const rev = await owner("PUT", P(id), full({ serviceCents: 15000, expectedRevision: 1 }));
    expect(rev.json.quote).toMatchObject({ status: "draft", revision: 2, finalCents: 23500 });
    expect(rev.json.quote.history.map((h: any) => h.finalCents)).toEqual([23000]);
    expect(rev.json.appointmentPriceCents).toBeNull();
    const c = await owner("POST", `${P(id)}/communicate`, {});
    expect(c.json.quote.history.map((h: any) => [h.revision, h.finalCents])).toEqual([
      [1, 23000],
      [2, 23500],
    ]);
    // stale editor
    const stale = await owner("PUT", P(id), full({ expectedRevision: 1 }));
    expect(stale.status).toBe(409);
    expect(stale.json.error.code).toBe("conflict");
    // history stays small
    for (let n = 0; n < 12; n++) {
      await owner("PUT", P(id), full({ serviceCents: 15000 + n }));
      await owner("POST", `${P(id)}/communicate`, {});
    }
    expect((await owner("GET", P(id))).json.quote.history.length).toBe(10);
  });

  it("validates input and refuses bad targets", async () => {
    const id = await makeInquiry();
    for (const bad of [
      { serviceCents: -1 },
      { serviceCents: 1.5 },
      { serviceCents: "100" },
      { extras: [{ id: "A B", name: "x", cents: 1 }] },
      { nope: 1 },
      { customerNote: "x".repeat(1001) },
    ])
      expect((await owner("PUT", P(id), full(bad))).status, JSON.stringify(bad)).toBe(422);
    expect((await owner("POST", `${P("Q-ZZZZZZZZ")}/communicate`, {})).status).toBe(404);
    expect((await owner("GET", "/api/owner/inquiries/bogus/quote")).status).toBe(404);
    // communicate before saving
    expect((await owner("POST", `${P(id)}/communicate`, {})).status).toBe(404);
    // partnerships have no quote
    raw().exec(
      `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, created_at, updated_at) VALUES ('P-AAAAAAAA','sp','partnership','new','Pat','(770) 555-0100','p@example.com','GA','{"org":"Acme"}','t','t')`,
    );
    expect((await owner("GET", P("P-AAAAAAAA"))).status).toBe(404);
  });

  it("is owner-only: no sign-in is 401, no CSRF header is 403, a reviewer session is 401", async () => {
    const id = await makeInquiry();
    const { DEV_OWNER_EMAIL: _d, ...rest } = env;
    const noAuth = { ...rest, ENVIRONMENT: "production" } as Env;
    expect((await owner("GET", P(id), undefined, noAuth)).status).toBe(401);
    const res = await handle(
      new Request(`${ORIGIN}${P(id)}`, {
        method: "PUT",
        headers: { "content-type": "application/json", origin: ORIGIN },
        body: JSON.stringify(full()),
      }),
      env,
      deps,
    );
    expect(res.status).toBe(403);
    const res2 = await handle(
      new Request(`${ORIGIN}${P(id)}`, {
        method: "PUT",
        headers: {
          "content-type": "application/json",
          origin: "https://evil.example",
          "x-requested-with": "manager",
        },
        body: JSON.stringify(full()),
      }),
      env,
      deps,
    );
    expect(res2.status).toBe(403);
    expect(count("quotes")).toBe(0);

    // staging session auth: reviewer is isolated, owner is not
    const secret = "s".repeat(40);
    const { DEV_OWNER_EMAIL: _o, ...envNoDev } = env;
    const stg: Env = {
      ...envNoDev,
      ENVIRONMENT: "staging",
      AUTH_MODE: "session",
      SESSION_SECRET: secret,
      OWNER_KEY_HASH: await hmacHex(secret, "owner-key"),
      REVIEWER_KEY_HASH: await hmacHex(secret, "reviewer-key"),
    };
    const sess = async (role: "owner" | "reviewer", key: string) => {
      const tag = (await hmacHex(secret, key)).slice(0, 12);
      return (await createSession(stg, role, tag, Math.floor(Date.now() / 1000))).token;
    };
    const call = async (token: string, method: string, body?: unknown) =>
      handle(
        new Request(`${ORIGIN}${P(id)}${method === "POST" ? "/communicate" : ""}`, {
          method,
          headers: {
            cookie: `__Host-bobs_session=${token}`,
            origin: ORIGIN,
            "x-requested-with": "manager",
            "content-type": "application/json",
          },
          ...(method !== "GET" ? { body: JSON.stringify(body ?? {}) } : {}),
        }),
        stg,
        deps,
      );
    const reviewer = await sess("reviewer", "reviewer-key");
    for (const m of ["GET", "PUT", "POST"])
      expect((await call(reviewer, m, full())).status, m).toBe(401);
    expect(count("quotes")).toBe(0);
    const ownerTok = await sess("owner", "owner-key");
    expect((await call(ownerTok, "GET")).status).toBe(200);
    expect((await call(ownerTok, "PUT", full())).status).toBe(200);
  });

  it("is audited without customer data", async () => {
    const id = await makeInquiry();
    await owner("PUT", P(id), full({ customerNote: "SECRET-NOTE" }));
    await owner("POST", `${P(id)}/communicate`, {});
    const rows = raw()
      .prepare("select action, ref, detail from audit_log order by id")
      .all() as any[];
    expect(rows).toEqual([
      { action: "quote_save", ref: id, detail: "rev=1" },
      { action: "quote_communicate", ref: id, detail: "rev=1" },
    ]);
  });

  it("deleting the inquiry deletes its quote", async () => {
    const id = await makeInquiry();
    await owner("PUT", P(id), full());
    expect(count("quotes")).toBe(1);
    expect((await owner("DELETE", `/api/owner/inquiries/${id}`)).status).toBe(200);
    expect(count("quotes")).toBe(0);
  });
});

describe("appointments: price types stay apart", () => {
  const appt = (inquiryId: string, over: Record<string, unknown> = {}) => ({
    inquiryId,
    localDate: "2026-12-10",
    startTime: "10:00",
    durationMin: 90,
    vehicle: "SUV",
    service: "Interior Refresh",
    idempotencyKey: crypto.randomUUID(),
    ...over,
  });
  it("prefills the agreed amount from the COMMUNICATED quote only; an explicit price wins; nothing becomes revenue", async () => {
    const id = await makeInquiry();
    await owner("PUT", P(id), {
      serviceId: "interior-refresh",
      serviceCents: 14500,
      travel: { cents: 0 },
    });
    const draftAppt = await owner("POST", "/api/owner/appointments", appt(id));
    expect(draftAppt.status).toBe(201);
    expect(draftAppt.json.appointment.priceCents).toBeNull(); // a draft quote is not an agreement
    await owner("POST", `${P(id)}/communicate`, {});
    const a = await owner("POST", "/api/owner/appointments", appt(id, { localDate: "2026-12-11" }));
    expect(a.json.appointment.priceCents).toBe(14500);
    const b = await owner(
      "POST",
      "/api/owner/appointments",
      appt(id, { localDate: "2026-12-12", priceCents: 12000 }),
    );
    expect(b.json.appointment.priceCents).toBe(12000);
    const c = await owner(
      "POST",
      "/api/owner/appointments",
      appt(id, { localDate: "2026-12-13", priceCents: null }),
    );
    expect(c.json.appointment.priceCents).toBeNull();
    // estimate / quote / agreed amounts are not revenue
    const i = await stored(id);
    expect(i.completion).toBeNull();
    expect(
      (raw().prepare("select completed_amount_cents c from inquiries where id=?").get(id) as any).c,
    ).toBeNull();
  });
  it("completing an appointment keeps the existing rules (actual amount only)", async () => {
    const id = await makeInquiry();
    await owner("PUT", P(id), {
      serviceId: "interior-refresh",
      serviceCents: 14500,
      travel: { cents: 0 },
    });
    await owner("POST", `${P(id)}/communicate`, {});
    const a = (await owner("POST", "/api/owner/appointments", appt(id))).json.appointment;
    const done = await owner("POST", `/api/owner/appointments/${a.id}/complete`, {
      amountCents: null,
      idempotencyKey: crypto.randomUUID(),
    });
    expect(done.status).toBe(200);
    expect(done.json.appointment.amountCents).toBeNull(); // never defaulted to the agreed or quoted price
  });
});

describe("community visit pricing is untouched by ordinary price/travel/extras changes", () => {
  it("visit price and duration come from the community service, whatever the quote pricing does", async () => {
    raw().exec(
      `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, created_at, updated_at, phone_norm, org_norm, origin, partner_stage)
       VALUES ('PM-AAAAAAAA','s1','partnership','agreed','Pat','(770) 555-0100','pat@example.com','Dallas, GA','{"org":"Maple Court"}','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z','7705550100','maple court','manual','active')`,
    );
    const o = createLiveOwnerScheduling({ fetcher: bridge, base: "" });
    const svcInput = {
      name: "Community wash",
      description: "d",
      suitability: "s",
      priceCents: 6500,
      durationMin: 45,
      bufferMin: 15,
      setupMin: 0,
      packMin: 0,
    };
    await o.saveCommunityService(svcInput);
    await o.activateCommunity("PM-AAAAAAAA");
    const visit = await o.createVisit({
      partnerId: "PM-AAAAAAAA",
      localDate: "2026-12-11",
      startTime: "12:00",
      endTime: "16:00",
      deadlineLocalDate: "2026-12-09",
      deadlineTime: "18:00",
      service: svcInput,
      publicArrival: "x",
      idempotencyKey: "idem-1-abcdef12",
    } as any);
    const snap = JSON.stringify(
      raw().prepare("select service_json s, slots_json sl from visits").get(),
    );
    // change everything pricing-related, including a quote for a customer
    config = baseConfig({
      services: config.services.map((s) => ({
        ...s,
        prices: prices({ car: 1, suv: 2, truck: 3, "large-suv": 4 }),
      })),
      extras: [],
      travel: { kind: "included" },
    });
    _setPricingForTests(config);
    const id = await makeInquiry({
      pricingVersion: pricingVersionOf(config),
      extras: [],
      estimateSeen: undefined,
    });
    await owner("PUT", P(id), {
      serviceId: "interior-refresh",
      serviceCents: 1,
      travel: { cents: 1 },
    });
    await owner("POST", `${P(id)}/communicate`, {});
    expect(
      JSON.stringify(raw().prepare("select service_json s, slots_json sl from visits").get()),
    ).toBe(snap);
    const v = await o.getVisit(visit.id);
    expect((v as any).service.priceCents).toBe(6500);
    expect((v as any).service.durationMin).toBe(45);
  });
  it("scheduling/community code does not import the pricing or quote modules", () => {
    for (const f of [
      "worker/src/community.ts",
      "worker/src/scheduling.ts",
      "worker/src/scheduling-routes.ts",
      "src/shared/scheduling.ts",
      "src/shared/scheduling-input.ts",
    ]) {
      const s = readFileSync(f, "utf8");
      expect(s, f).not.toMatch(/from "[^"]*(\/pricing|\/quotes|quote-pricing|shared\/quote)[^"]*"/);
    }
  });
});

describe("live clients against the real handler (contract)", () => {
  it("owner quote client and public pricing accessor parse every response shape", async () => {
    const id = await makeInquiry();
    const c = createLiveOwnerQuotes({ fetcher: bridge, base: "" });
    const v0 = await c.get(id);
    expect(v0.quote).toBeNull();
    expect(v0.website?.totalCents).toBe(21000);
    const v1 = await c.save(id, {
      serviceId: "interior-refresh",
      serviceCents: 14500,
      travel: { cents: 2500 },
    });
    expect(v1.quote?.finalCents).toBe(17000);
    await expect(c.save(id, { serviceCents: -5 })).rejects.toMatchObject({
      code: "invalid",
      fields: ["serviceCents"],
    });
    await expect(c.save(id, { serviceCents: 1, expectedRevision: 9 })).rejects.toMatchObject({
      code: "conflict",
    });
    const v2 = await c.communicate(id);
    expect(v2.quote?.status).toBe("communicated");
    expect(v2.appointmentPriceCents).toBe(17000);
    const inc = await makeInquiry();
    await c.save(inc, { serviceId: "interior-refresh", serviceCents: null });
    await expect(c.communicate(inc)).rejects.toMatchObject({ code: "incomplete_quote" });
    await expect(c.get("Q-ZZZZZZZZ")).rejects.toThrow();
    const pub = await fetchLivePricing(bridge, "");
    expect(pub?.config.services.map((s) => s.id)).toContain("interior-refresh");
  });
  it("the public submitter surfaces pricing_changed with the updated estimate", async () => {
    const sub = liveInquirySubmitter("", bridge);
    const stale = quote({ pricingVersion: "p1-00000000000000" });
    const out = await sub.submit(stale as any, "tok");
    expect(out).toMatchObject({
      ok: false,
      error: "pricing_changed",
      pricing: { pricingVersion: pricingVersionOf(config) },
    });
    expect((out as any).pricing.estimate.totalCents).toBe(21000);
    expect(count("inquiries")).toBe(0);
    const ok = await sub.submit(quote() as any, "tok");
    expect(ok).toMatchObject({ ok: true, mode: "live" });
    expect(classifyFailure(409, { code: "pricing_changed", fields: [] }, null).error).toBe(
      "pricing_changed",
    );
  });
});

describe("owner/server-only quote code stays out of the public side", () => {
  const walk = (d: string): string[] =>
    readdirSync(d).flatMap((f) => {
      const p = join(d, f);
      return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
    });
  it("no site file imports the Worker modules, and only Manager code may import the owner quote client", () => {
    const files = walk("src").filter((f) => !f.startsWith("src/test"));
    for (const f of files) {
      const s = readFileSync(f, "utf8");
      expect(s, f).not.toMatch(/from "[^"]*worker\/src/);
      const importsOwner = /features\/quote\/owner-quote|from "\.\/owner-quote"/.test(s);
      if (importsOwner)
        expect(
          /^src\/(components\/manager|features\/manager|routes\/manager)/.test(f),
          `${f} imports the owner quote client`,
        ).toBe(true);
    }
    // nothing public-facing under src/components/site or the public routes touches the owner client or quote-logic
    const publicFiles = files.filter((f) =>
      /^src\/(components\/(site|community)|routes\/(?!manager))/.test(f),
    );
    for (const f of publicFiles)
      expect(readFileSync(f, "utf8"), f).not.toMatch(/owner-quote|quote-logic|shared\/quote"/);
  });
  it("the public output scan treats the Worker-only quote SQL as forbidden", () => {
    const s = readFileSync("scripts/scan-public-output.mjs", "utf8");
    for (const m of ["INSERT INTO quotes", "FROM quotes WHERE", "pricing_snapshot"])
      expect(s).toContain(m);
  });
});
