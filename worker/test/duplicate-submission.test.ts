// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { liveInquirySubmitter } from "../../src/features/inquiry/submit";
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
 * Duplicate-inquiry safety (directive section 14), through the REAL Worker `handle` and the REAL browser
 * submitter. A write can be committed while its answer is lost; the customer then resends, possibly with edits.
 * The outcomes we require: an unchanged resend is recognised (one record, the original reference); an edited
 * resend is refused with the earlier reference (never a silent second record); a deliberate new request (new
 * id) is stored separately; nothing is deduplicated by phone or email. All data fictional.
 */
const ORIGIN = "https://bobs.example";
const NOW = new Date("2026-12-07T15:00:00.000Z");
let env: Env;
const raw = () => (env.DB as any).raw;
const count = () => (raw().prepare("select count(*) n from inquiries").get() as any).n as number;
const rows = () =>
  raw().prepare("select id, name, details from inquiries order by created_at, rowid").all();

const tfetch = (async (u: string | URL | Request) =>
  String(u).includes("turnstile")
    ? new Response(JSON.stringify({ success: true }))
    : new Response("", { status: 201 })) as typeof fetch;
const deps = { fetcher: tfetch, now: () => NOW };

let ipn = 0;
/** When true, the Worker commits the write but the browser never gets the answer (a dropped connection). */
let dropAnswers = 0;
const bridge = (async (url: string, init: RequestInit = {}) => {
  const headers = new Headers(init.headers);
  headers.set("origin", ORIGIN);
  headers.set("cf-connecting-ip", `10.4.${Math.floor(ipn / 250)}.${++ipn % 250}`);
  const res = await handle(new Request(`${ORIGIN}${url}`, { ...init, headers }), env, deps);
  if (dropAnswers > 0) {
    dropAnswers -= 1;
    throw new TypeError("network lost after the Worker committed");
  }
  return res;
}) as unknown as typeof fetch;
const submitter = liveInquirySubmitter("", bridge);

const prices = (r: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(r).map(([k, v]) => [k, { status: "priced", cents: v }]),
  ) as PricingService["prices"];
const svc = (id: string, p: PricingService["prices"]) =>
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
  }) as PricingService;
const config: PricingConfig = {
  services: [svc("interior-refresh", prices(SAMPLE_PRICES["interior-refresh"]!))],
  extras: [],
  travel: { kind: "flat", cents: 2500 },
  showPrices: true,
  sample: false,
};

beforeEach(() => {
  _setPricingForTests(config);
  dropAnswers = 0;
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
  const est = computeEstimate(config, {
    vehicle: "suv",
    serviceId: "interior-refresh",
    extraIds: [],
    zip: "30132",
  });
  return {
    kind: "quote",
    submissionId: crypto.randomUUID(),
    firstName: "Sam",
    phone: "(770) 555-0100",
    email: "",
    contactPreference: "text",
    vehicle: "suv",
    makeModel: "",
    concerns: ["interior"],
    serviceId: "interior-refresh",
    extras: [],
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

describe("a committed write whose answer was lost", () => {
  it("the unchanged resend is the same request: one record, and the original reference comes back", async () => {
    const q = good();
    dropAnswers = 1;
    const lost = await submitter.submit(q, "tok");
    expect(lost).toMatchObject({ ok: false, error: "network" });
    expect(count()).toBe(1); // the write WAS committed
    const stored = rows()[0].id as string;
    const again = await submitter.submit(q, "tok");
    expect(again).toMatchObject({ ok: true, mode: "live", reference: stored });
    expect(count()).toBe(1);
  });

  it("repeated resends stay one record with one reference", async () => {
    const q = good();
    dropAnswers = 1;
    await submitter.submit(q, "tok");
    const refs = new Set<string>();
    for (let i = 0; i < 4; i++) {
      const r = await submitter.submit(q, "tok");
      if (r.ok && r.mode === "live") refs.add(r.reference ?? "");
    }
    expect(refs.size).toBe(1);
    expect(count()).toBe(1);
  });

  it("simultaneous taps (parallel requests with one id) store exactly one", async () => {
    const q = good();
    const rs = await Promise.all([1, 2, 3, 4, 5].map(() => submitter.submit(q, "tok")));
    expect(rs.every((r) => r.ok)).toBe(true);
    expect(new Set(rs.map((r) => (r.ok && r.mode === "live" ? r.reference : ""))).size).toBe(1);
    expect(count()).toBe(1);
  });

  it("the resend still succeeds after the prices changed (the original is acknowledged, not re-priced)", async () => {
    const q = good();
    dropAnswers = 1;
    await submitter.submit(q, "tok");
    _setPricingForTests({ ...config, travel: { kind: "flat", cents: 9900 } });
    expect(await submitter.submit(q, "tok")).toMatchObject({ ok: true });
    expect(count()).toBe(1);
  });
});

describe("an edited resend after an uncertain result", () => {
  it("is refused as a conflict; nothing is created or changed", async () => {
    const id = crypto.randomUUID();
    dropAnswers = 1;
    await submitter.submit(good({ submissionId: id }), "tok");
    const earlier = rows()[0];
    const edited = await submitter.submit(
      good({ submissionId: id, firstName: "Samuel", notes: "Gate code 1234" }),
      "tok",
    );
    expect(edited).toMatchObject({ ok: false, error: "conflict" });
    expect(count()).toBe(1);
    const after = rows()[0];
    expect(after.name).toBe("Sam"); // the earlier record is untouched
    expect(after.details).toBe(earlier.details);
  });

  it("the customer who keeps the earlier request recovers ITS reference by replaying the original answers", async () => {
    const id = crypto.randomUUID();
    const original = good({ submissionId: id });
    dropAnswers = 1;
    await submitter.submit(original, "tok"); // committed, answer lost
    const stored = rows()[0].id as string;
    expect(
      await submitter.submit(good({ submissionId: id, firstName: "Samuel" }), "tok"),
    ).toMatchObject({
      ok: false,
      error: "conflict",
    });
    // "Keep the earlier request": the browser sends the original again; the server's idempotent replay answers.
    const replay = await submitter.submit(original, "tok");
    expect(replay).toMatchObject({ ok: true, mode: "live", reference: stored });
    expect(count()).toBe(1);
  });

  it("the raw 409 body reveals nothing: no reference and no customer detail", async () => {
    const id = crypto.randomUUID();
    await submitter.submit(good({ submissionId: id }), "tok");
    const res = await handle(
      new Request(`${ORIGIN}/api/inquiries`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          "cf-connecting-ip": "10.9.9.9",
        },
        body: JSON.stringify({
          turnstileToken: "tok",
          inquiry: good({ submissionId: id, firstName: "Other" }),
        }),
      }),
      env,
      deps,
    );
    expect(res.status).toBe(409);
    const body = (await res.json()) as any;
    expect(Object.keys(body).sort()).toEqual(["error", "ok"]);
    expect(body.error.code).toBe("conflict");
    expect(JSON.stringify(body)).not.toMatch(/Q-[A-Z0-9]{8}|Sam|555|Dallas|30132/);
  });

  it("an id the server has never seen reveals nothing, whatever else is sent", async () => {
    await submitter.submit(good(), "tok");
    const fresh = await submitter.submit(good({ firstName: "Someone else" }), "tok");
    expect(fresh).toMatchObject({ ok: true });
    if (fresh.ok && fresh.mode === "live") expect(fresh.reference).not.toBe(rows()[0].id);
    expect(count()).toBe(2);
  });

  it("the edit is applied normally when the first send never arrived (nothing stored, no conflict)", async () => {
    const id = crypto.randomUUID();
    // Refused before storing (the id is reused for the corrected, edited retry).
    await submitter.submit(good({ submissionId: id, zip: "1" }), "tok");
    expect(count()).toBe(0);
    const edited = await submitter.submit(good({ submissionId: id, firstName: "Samuel" }), "tok");
    expect(edited).toMatchObject({ ok: true });
    expect(count()).toBe(1);
    expect(rows()[0].name).toBe("Samuel");
  });
});

describe("a deliberately separate request", () => {
  it("a new id stores a second, separate inquiry with its own reference", async () => {
    const id = crypto.randomUUID();
    dropAnswers = 1;
    await submitter.submit(good({ submissionId: id }), "tok");
    const earlier = rows()[0].id as string;
    const second = await submitter.submit(
      good({ submissionId: crypto.randomUUID(), firstName: "Samuel" }),
      "tok",
    );
    expect(second).toMatchObject({ ok: true, mode: "live" });
    if (second.ok && second.mode === "live") expect(second.reference).not.toBe(earlier);
    expect(count()).toBe(2);
  });

  it("is never merged because phone or email match", async () => {
    const same = { phone: "(770) 555-0100", email: "sam@example.com", contactPreference: "email" };
    await submitter.submit(good({ ...same }), "tok");
    await submitter.submit(good({ ...same }), "tok");
    await submitter.submit(good({ ...same, firstName: "Sam" }), "tok");
    expect(count()).toBe(3);
  });
});

describe("references are not a way to read records", () => {
  it("there is no public route that returns an inquiry for a reference", async () => {
    await submitter.submit(good(), "tok");
    const ref = rows()[0].id as string;
    for (const path of [
      `/api/inquiries/${ref}`,
      `/api/public/inquiries/${ref}`,
      `/api/receipt/${ref}`,
    ]) {
      const res = await handle(
        new Request(`${ORIGIN}${path}`, {
          headers: { origin: ORIGIN, "cf-connecting-ip": "10.8.8.8" },
        }),
        env,
        deps,
      );
      expect([401, 403, 404, 405]).toContain(res.status);
      expect(await res.text()).not.toMatch(/Sam|555/);
    }
  });
});
