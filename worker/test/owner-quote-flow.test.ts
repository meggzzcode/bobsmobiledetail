// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { dtoToInquiry } from "../../src/features/manager/source";
import {
  buildQuoteMessage,
  listPreview,
  mileageExample,
  snapshotLines,
} from "../../src/features/manager/quote-display";
import { searchLocal } from "../../src/features/manager/search";
import { createLiveOwnerQuotes } from "../../src/features/quote/owner-quote";
import { createLiveOwnerScheduling } from "../../src/features/scheduling/live";
import {
  computeEstimate,
  pricingVersionOf,
  type PricingConfig,
  type PricingService,
} from "../../src/shared/pricing";
import { handle } from "../src/index";
import { _setPricingForTests } from "../src/pricing";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

// All data fictional. Drives the REAL owner clients through the REAL Worker handler (d1 shim).
const ORIGIN = "https://bobs.example";
const NOW = new Date("2026-12-07T15:00:00.000Z");
const TODAY = "2026-12-07";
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
  headers.set("cf-connecting-ip", `10.3.${(++ipn / 200) | 0}.${ipn % 200}`);
  return handle(new Request(`${ORIGIN}${url}`, { ...init, headers }), env, deps);
}) as unknown as typeof fetch;

const svc = (id: string, name: string, p: Record<string, number>): PricingService => ({
  id,
  name,
  visible: true,
  available: true,
  customQuote: true,
  hidePrice: false,
  order: 1,
  upgradeTo: "",
  prices: Object.fromEntries(
    Object.entries(p).map(([k, v]) => [k, { status: "priced", cents: v }]),
  ) as PricingService["prices"],
});
const cfg = (travel: PricingConfig["travel"], o: Partial<PricingConfig> = {}): PricingConfig => ({
  services: [
    svc("exterior-shine", "Exterior Shine", {
      car: 7500,
      suv: 8500,
      truck: 9500,
      "large-suv": 10500,
    }),
    svc("interior-refresh", "Interior Refresh", {
      car: 12500,
      suv: 14500,
      truck: 15000,
      "large-suv": 17500,
    }),
    svc("thorough-clean", "Thorough Clean", {
      car: 17500,
      suv: 20000,
      truck: 22500,
      "large-suv": 25000,
    }),
  ],
  extras: [
    {
      id: "pet",
      name: "Pet hair",
      description: "",
      active: true,
      cents: 4000,
      byVehicle: {},
      appliesTo: ["interior-refresh", "thorough-clean"],
      includedIn: [],
    },
    {
      id: "lights",
      name: "Headlights",
      description: "",
      active: true,
      cents: 6000,
      byVehicle: {},
      appliesTo: ["exterior-shine", "thorough-clean"],
      includedIn: [],
    },
  ],
  travel,
  showPrices: true,
  sample: false,
  ...o,
});
const FLAT: PricingConfig["travel"] = { kind: "flat", cents: 2500 };
const ZIP: PricingConfig["travel"] = {
  kind: "zip",
  zones: [{ name: "Zone A", zips: ["30101"], fee: 2000 }],
};
const MILE: PricingConfig["travel"] = {
  kind: "mileage",
  perMileCents: 100,
  includedMiles: 15,
  basis: "one-way",
};
let config: PricingConfig;

beforeEach(() => {
  config = cfg(FLAT);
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

const body = (over: Record<string, unknown> = {}) => {
  const sel = {
    vehicle: (over["vehicle"] as string) ?? "suv",
    serviceId: (over["serviceId"] as string) ?? "interior-refresh",
    extraIds: (over["extras"] as string[]) ?? [],
    zip: (over["zip"] as string) ?? "30132",
  };
  const est = computeEstimate(config, sel);
  return {
    kind: "quote",
    submissionId: crypto.randomUUID(),
    firstName: "Sam",
    phone: "(770) 555-0100",
    email: "sam@example.com",
    contactPreference: "email",
    vehicle: "suv",
    makeModel: "Honda Pilot",
    concerns: ["interior"],
    conditionChoice: "everyday",
    serviceId: "interior-refresh",
    extras: [],
    city: "Dallas",
    zip: "30132",
    additionalVehicle: false,
    recurring: false,
    pricingVersion: pricingVersionOf(config),
    estimateSeen: { subtotalCents: est.subtotalCents, totalCents: est.totalCents },
    ...over,
  };
};
const submit = async (over: Record<string, unknown> = {}) => {
  const r = await bridge("/api/inquiries", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ turnstileToken: "tok", inquiry: body(over) }),
  });
  const j = (await r.json()) as any;
  expect(r.status, JSON.stringify(j)).toBe(201);
  return j.reference as string;
};
const ownerGet = async (path: string) =>
  (await (await bridge(path)).json()) as any as Record<string, any>;
const inquiry = async (id: string) =>
  dtoToInquiry((await ownerGet(`/api/owner/inquiries/${id}`))["inquiry"]);
const quotes = () => createLiveOwnerQuotes({ fetcher: bridge, base: "" });
const sched = () => createLiveOwnerScheduling({ fetcher: bridge, base: "" });

/* ------------------------------------------------------------------------ sample inquiries */

describe("owner detail data for the sample inquiry shapes (live DTO -> Manager model)", () => {
  it("sedan exterior, SUV interior with pet hair + extras + another vehicle, pickup complete detail", async () => {
    const sedan = await inquiry(
      await submit({
        vehicle: "car",
        makeModel: "Corolla",
        serviceId: "exterior-shine",
        concerns: ["exterior"],
      }),
    );
    expect(sedan.kind === "quote" && sedan.pricing?.serviceCents).toBe(7500);
    expect(sedan.kind === "quote" && sedan.vehicle).toBe("Car / Sedan / Coupe");

    const suv = await inquiry(
      await submit({
        concerns: ["interior", "pet-hair"],
        extras: ["pet"],
        additionalVehicle: true,
        recurring: true,
        contactPreference: "text",
      }),
    );
    if (suv.kind !== "quote") throw new Error("kind");
    expect(suv.concerns).toEqual(["Dirty interior or everyday mess", "Pet hair"]);
    expect(suv.extraIds).toEqual(["pet"]);
    expect(suv.additionalVehicle).toBe(true);
    expect(suv.recurring).toBe(true);
    expect(suv.contactPreference).toBe("text");
    expect(listPreview(suv).another).toBe(true);
    const lines = snapshotLines(suv.pricing!);
    expect(lines.lines.map((l) => l.amount)).toEqual(["$145.00", "$40.00", "$25.00"]);
    expect(lines.total).toBe("$210.00");

    const truck = await inquiry(
      await submit({
        vehicle: "truck",
        makeModel: "Silverado",
        serviceId: "thorough-clean",
        extras: ["pet", "lights"],
        concerns: ["both"],
      }),
    );
    expect(truck.kind === "quote" && truck.pricing?.totalCents).toBe(22500 + 4000 + 6000 + 2500);
  });

  it("flat, ZIP and mileage-unknown travel; help-me-choose; no email", async () => {
    const flat = await inquiry(await submit({}));
    expect(flat.kind === "quote" && flat.pricing?.travel).toMatchObject({
      policy: "flat",
      cents: 2500,
    });

    config = cfg(ZIP);
    _setPricingForTests(config);
    const zip = await inquiry(await submit({ zip: "30101" }));
    expect(zip.kind === "quote" && zip.pricing?.travel).toMatchObject({
      policy: "zip",
      cents: 2000,
    });
    expect(zip.kind === "quote" && zip.zip).toBe("30101");

    config = cfg(MILE);
    _setPricingForTests(config);
    const mile = await inquiry(await submit({}));
    if (mile.kind !== "quote") throw new Error("kind");
    const l = snapshotLines(mile.pricing!);
    expect(l.lines.at(-1)).toMatchObject({ amount: "To be confirmed", unknown: true });
    // travel unknown: Bob sees the subtotal the customer saw, labelled as one
    expect(l.total).toBe("$145.00");
    expect(l.totalLabel).toBe("Estimated subtotal");
    expect(l.totalUnknown).toBe(true);

    const help = await inquiry(
      await submit({
        serviceId: "help-me-choose",
        concerns: ["unsure"],
        conditionChoice: "unsure",
      }),
    );
    if (help.kind !== "quote") throw new Error("kind");
    expect(help.service).toBe("Help me choose");
    expect(snapshotLines(help.pricing!).lines[0]).toMatchObject({
      amount: "To be confirmed",
      unknown: true,
    });

    const noMail = await inquiry(
      await submit({ email: "", phone: "(770) 555-0199", contactPreference: "text" }),
    );
    expect(noMail.email).toBe("");
    // search, history, export and CSV all tolerate "no email"
    const id = noMail.id;
    expect((await ownerGet(`/api/owner/inquiries?q=${id}&limit=25`))["total"]).toBe(1);
    expect((await ownerGet(`/api/owner/inquiries/${id}/history`))["matches"]).toEqual([]);
    const csv = await (await bridge("/api/owner/export.csv")).text();
    expect(csv).toContain(id);
  });

  it("snapshot is unchanged by a later price change, rename or hide", async () => {
    const id = await submit({ extras: ["pet"] });
    const before = (await ownerGet(`/api/owner/inquiries/${id}`))["inquiry"].pricing;
    const viewBefore = await quotes().get(id);
    config = cfg(FLAT);
    config.services = config.services.map((s) =>
      s.id === "interior-refresh"
        ? {
            ...s,
            name: "Renamed",
            visible: false,
            prices: { suv: { status: "priced", cents: 99900 } } as any,
          }
        : s,
    );
    _setPricingForTests(config);
    const after = (await ownerGet(`/api/owner/inquiries/${id}`))["inquiry"].pricing;
    expect(after).toEqual(before);
    expect(snapshotLines(after).lines[0]).toMatchObject({
      label: "Interior Refresh",
      amount: "$145.00",
    });
    const viewAfter = await quotes().get(id);
    expect(viewAfter.website).toEqual(viewBefore.website);
    expect(viewAfter.defaults.serviceName).toBe("Interior Refresh");
  });
});

/* -------------------------------------------------------------- prepare / revise / communicate */

describe("prepare, revise, communicate", () => {
  it("draft, communicate, revise keeps the previous communicated amount; no message auto-send", async () => {
    const id = await submit({ extras: ["pet"] });
    const q = quotes();
    const v0 = await q.get(id);
    expect(v0.defaults.extras).toEqual([{ id: "pet", name: "Pet hair", cents: 4000 }]);
    // direct final price (default path): explicit all-inclusive amount, nothing else known
    const v1 = await q.save(id, {
      serviceId: "interior-refresh",
      finalExplicit: true,
      finalCents: 19000,
    });
    expect(v1.quote).toMatchObject({ status: "draft", finalCents: 19000, finalExplicit: true });
    expect(v1.appointmentPriceCents).toBeNull(); // a draft prefills nothing
    expect((await inquiry(id)).status).toBe("new");
    const v2 = await q.communicate(id);
    expect(v2.quote?.status).toBe("communicated");
    expect((await inquiry(id)).status).toBe("quoted");
    expect(v2.appointmentPriceCents).toBe(19000);
    // revise
    const v3 = await q.save(id, {
      serviceId: "interior-refresh",
      finalExplicit: true,
      finalCents: 18000,
      expectedRevision: 1,
    });
    expect(v3.quote).toMatchObject({ status: "draft", revision: 2 });
    expect(v3.quote?.history.map((h) => h.finalCents)).toEqual([19000]);
    const msg = buildQuoteMessage({
      customerName: "Sam",
      vehicle: "Honda Pilot",
      quote: v3.quote!,
      ownerName: "Bob",
    });
    expect(msg).toContain("$180");
    const v4 = await q.communicate(id);
    expect(v4.quote?.history.map((h) => h.finalCents)).toEqual([19000, 18000]);
  });

  it("an unresolved mandatory component cannot be completed unless an explicit all-inclusive amount is given", async () => {
    config = cfg(MILE);
    _setPricingForTests(config);
    const id = await submit({});
    const q = quotes();
    await q.save(id, { serviceId: "interior-refresh", serviceCents: 14500 }); // travel unknown
    await expect(q.communicate(id)).rejects.toMatchObject({ code: "incomplete_quote" });
    const v = await q.get(id);
    expect(v.quote?.computed).toMatchObject({ totalCents: null, complete: false });
    expect(v.quote?.computed.unknown).toContain("travel");
    await q.save(id, {
      serviceId: "interior-refresh",
      serviceCents: 14500,
      finalExplicit: true,
      finalCents: 16000,
    });
    expect((await q.communicate(id)).quote?.finalCents).toBe(16000);
  });
});

/* ------------------------------------------------------------------------------- mileage */

describe("mileage worked example matches the Worker for every case", () => {
  const cases: [string, number, "one-way" | "round-trip", number][] = [
    ["below included", 10, "one-way", 0],
    ["equal to included", 15, "one-way", 0],
    ["above included", 25, "one-way", 1000],
    ["round trip counts twice", 12, "round-trip", 900],
    ["round trip rounds up", 6.1, "round-trip", 0],
  ];
  for (const [name, miles, basis, fee] of cases)
    it(name, async () => {
      config = cfg({ ...MILE, basis } as any);
      _setPricingForTests(config);
      const id = await submit({});
      const v = await quotes().save(id, {
        serviceId: "interior-refresh",
        serviceCents: 14500,
        travel: { mileage: { oneWayMiles: miles } },
      });
      expect(v.quote?.travel.cents).toBe(fee);
      expect(v.quote?.finalCents).toBe(14500 + fee);
      const ex = mileageExample({ oneWayMiles: miles, policy: { ...MILE, basis } as any });
      expect(ex?.feeCents).toBe(fee);
    });
  it("override and waive", async () => {
    config = cfg(MILE);
    _setPricingForTests(config);
    const id = await submit({});
    const q = quotes();
    const o = await q.save(id, {
      serviceId: "interior-refresh",
      serviceCents: 14500,
      travel: { mileage: { oneWayMiles: 25 }, override: true, cents: 500 },
    });
    expect(o.quote?.travel).toMatchObject({ cents: 500, override: true });
    const w = await q.save(id, {
      serviceId: "interior-refresh",
      serviceCents: 14500,
      travel: { waived: true },
    });
    expect(w.quote?.travel).toMatchObject({ cents: 0, waived: true });
    expect(w.quote?.finalCents).toBe(14500);
    // the configured example text, e.g. 25 mi one-way, 15 included, 10 extra x $1.00 = $10.00
    expect(mileageExample({ oneWayMiles: 25, policy: MILE as any })?.text).toBe(
      "25 mi one way, 15 included, 10 extra × $1.00 = $10.00.",
    );
  });
});

/* ------------------------------------------------- arrange, conflict, completion, price types */

describe("arrange appointment and completion through the live clients", () => {
  const appt = (inquiryId: string, over: Record<string, unknown> = {}) => ({
    inquiryId,
    localDate: "2026-12-10",
    startTime: "09:00",
    endTime: "11:00",
    vehicle: "Honda Pilot",
    service: "Interior Refresh",
    idempotencyKey: crypto.randomUUID().slice(0, 16),
    ...over,
  });
  it("prefills the agreed amount from the communicated quote, skips statuses, validates conflicts, no duplicates", async () => {
    const id = await submit({});
    const q = quotes();
    await q.save(id, { serviceId: "interior-refresh", finalExplicit: true, finalCents: 17000 });
    const o = sched();
    // a draft prefills nothing
    const draftAppt = await o.createPrivate(appt(id, { localDate: "2026-12-09" }) as any);
    expect(draftAppt.priceCents).toBeNull();
    await o.cancelAppointment(draftAppt.id);
    await q.communicate(id);
    const a = await o.createPrivate(appt(id) as any);
    expect(a.priceCents).toBe(17000); // agreed amount, not revenue
    expect((await inquiry(id)).status).toBe("agreed");
    expect((await inquiry(id)).completion).toBeNull();
    // same idempotency key: still one appointment
    const key = "dup-key-123456789";
    const id2 = await submit({ email: "", contactPreference: "text", phone: "(770) 555-0177" });
    const x = await o.createPrivate(
      appt(id2, { localDate: "2026-12-11", idempotencyKey: key }) as any,
    );
    const y = await o.createPrivate(
      appt(id2, { localDate: "2026-12-11", idempotencyKey: key }) as any,
    );
    expect(y.id).toBe(x.id);
    // schedule conflict validated server-side
    await expect(
      o.createPrivate(
        appt(id2, { localDate: "2026-12-10", startTime: "10:00", endTime: "12:00" }) as any,
      ),
    ).rejects.toMatchObject({ code: "conflict" });
    // an explicit "no amount" wins over the quote
    const id3 = await submit({});
    await q.save(id3, { serviceId: "interior-refresh", finalExplicit: true, finalCents: 15000 });
    await q.communicate(id3);
    const n = await o.createPrivate(
      appt(id3, { localDate: "2026-12-12", priceCents: null }) as any,
    );
    expect(n.priceCents).toBeNull();
  });

  it("completion with and without an amount; estimate and quote never become revenue", async () => {
    const id = await submit({});
    const q = quotes();
    await q.save(id, { serviceId: "interior-refresh", finalExplicit: true, finalCents: 17000 });
    await q.communicate(id);
    const o = sched();
    const a = await o.createPrivate(appt(id) as any);
    expect(a.priceCents).toBe(17000);
    await expect(
      o.completeAppointment(a.id, { idempotencyKey: "complete-key-0000" } as any),
    ).rejects.toThrow(); // no price, no completion: never silently the quote, never 0
    const done = await o.completeAppointment(a.id, {
      amountCents: 17000,
      idempotencyKey: "complete-key-0001",
    } as any);
    expect(done.status).toBe("completed");
    const i = await inquiry(id);
    expect(i.status).toBe("completed");
    expect(i.completion?.amountCents).toBe(17000);
    expect(i.kind === "quote" && i.pricing?.totalCents).toBe(17000 - 17000 + 14500 + 2500);
    // again with the same key: no duplicate completion
    await o.completeAppointment(a.id, {
      amountCents: 17000,
      idempotencyKey: "complete-key-0001",
    } as any);
    // a second job with an actual amount
    const id2 = await submit({});
    const b = await o.createPrivate(appt(id2, { localDate: "2026-12-14" }) as any);
    await o.completeAppointment(b.id, {
      amountCents: 16500,
      idempotencyKey: "complete-key-0002",
    } as any);
    expect((await inquiry(id2)).completion?.amountCents).toBe(16500);
    expect(raw().prepare("SELECT COUNT(*) n FROM inquiries WHERE status='completed'").get().n).toBe(
      2,
    );
  });
});

/* ------------------------------------------------------------------------- Home counts */

describe("Home counts equal the filtered list results", () => {
  it("new / needs a response / follow-ups due, from the real Worker and from the demo twin", async () => {
    const a = await submit({}); // new
    const b = await submit({}); // -> contacted, follow-up yesterday (due)
    const c = await submit({}); // -> quoted, follow-up today (due)
    const d = await submit({}); // -> contacted, follow-up next week (not due)
    const e = await submit({}); // -> completed with an old follow-up date (never counted)
    const set = (id: string, status: string, fu: string | null) =>
      raw()
        .prepare("UPDATE inquiries SET status = ?, follow_up_date = ? WHERE id = ?")
        .run(status, fu, id);
    set(b, "contacted", "2026-12-06");
    set(c, "quoted", TODAY);
    set(d, "contacted", "2026-12-14");
    set(e, "completed", "2026-12-01");
    void a;
    const q = (f: string) => ownerGet(`/api/owner/inquiries?limit=100&filter=${f}&today=${TODAY}`);
    const all = await q("all");
    for (const [filter, key] of [
      ["new", "new"],
      ["follow-up", "follow-up"],
      ["due", "due"],
    ] as const) {
      const list = await q(filter);
      expect(list["total"], filter).toBe(all["counts"][key]);
      expect(list["inquiries"].length, filter).toBe(all["counts"][key]);
    }
    expect(all["counts"]).toMatchObject({ new: 1, "follow-up": 3, due: 2, dated: 3 });
    // the demo twin (searchLocal) over the same records gives the same counts and lists
    const items = (await ownerGet(`/api/owner/inquiries?limit=100`))["inquiries"].map(dtoToInquiry);
    const local = searchLocal(items, { q: "", filter: "all", kind: "all", today: TODAY }, 100, 0);
    expect(local.counts).toMatchObject({ new: 1, "follow-up": 3, due: 2, dated: 3 });
    for (const f of ["new", "follow-up", "due"] as const) {
      const l = searchLocal(items, { q: "", filter: f, kind: "all", today: TODAY }, 100, 0);
      expect(l.total).toBe(local.counts[f]);
      expect(l.inquiries.map((i) => i.id).sort()).toEqual(
        (await q(f))["inquiries"].map((i: any) => i.id).sort(),
      );
    }
  });
});

/* ------------------------------------------------------------- manager audit: lists, status, delete */

const ownerWrite = async (method: string, path: string, body?: unknown) =>
  bridge(path, {
    method,
    headers: { "content-type": "application/json", "x-requested-with": "manager" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const setSql = (id: string, status: string, fu: string | null = null) =>
  raw()
    .prepare("UPDATE inquiries SET status = ?, follow_up_date = ? WHERE id = ?")
    .run(status, fu, id);
const apptBody = (inquiryId: string, over: Record<string, unknown> = {}) => ({
  inquiryId,
  localDate: "2026-12-10",
  startTime: "09:00",
  endTime: "11:00",
  vehicle: "Honda Pilot",
  service: "Interior Refresh",
  idempotencyKey: crypto.randomUUID().slice(0, 16),
  ...over,
});

describe("inquiry lists: one definition, server-side, never 'everything'", () => {
  it("every list equals its count; the filter-only request and unknown filters never return everything", async () => {
    const ids: string[] = [];
    for (let n = 0; n < 7; n++) ids.push(await submit({}));
    setSql(ids[0]!, "new");
    setSql(ids[1]!, "contacted", "2026-12-01");
    setSql(ids[2]!, "quoted");
    setSql(ids[3]!, "agreed", TODAY);
    setSql(ids[4]!, "completed", "2026-12-01");
    setSql(ids[5]!, "closed");
    setSql(ids[6]!, "new", "2026-12-20");
    const list = (f: string, extra = "") =>
      ownerGet(`/api/owner/inquiries?filter=${f}&today=${TODAY}${extra}`);
    const all = await list("all", "&limit=100");
    for (const f of [
      "new",
      "follow-up",
      "due",
      "arranged",
      "completed",
      "closed",
      "finished",
      "dated",
    ]) {
      const r = await list(f, "&limit=100");
      expect(r["total"], f).toBe(all["counts"][f]);
      expect(r["inquiries"].length, f).toBe(all["counts"][f]);
    }
    expect(all["counts"]).toMatchObject({
      new: 2,
      "follow-up": 2,
      due: 1, // the overdue contacted one; an agreed appointment pauses the reminder, a finished record never counts
      arranged: 1,
      completed: 1,
      closed: 1,
      finished: 2,
      dated: 3,
    });
    // New is NOT inside Needs a response
    const nr = (await list("follow-up", "&limit=100"))["inquiries"].map((i: any) => i.status);
    expect(nr.sort()).toEqual(["contacted", "quoted"]);
    // legacy filter-only call (no limit/q): "due" is a real list, not everything
    const due = await ownerGet(`/api/owner/inquiries?filter=due&today=${TODAY}`);
    expect(due["inquiries"].length).toBe(1);
    // unsupported filters are refused outright
    for (const bad of ["bogus", "NEW", "new%20OR%201=1", "__proto__", "constructor"]) {
      const res = await bridge(`/api/owner/inquiries?filter=${bad}&limit=100`);
      expect(res.status, bad).toBe(400);
    }
    // the demo twin: an unknown filter matches nothing
    const items = all["inquiries"].map(dtoToInquiry);
    const local = searchLocal(
      items,
      { q: "", filter: "bogus" as never, kind: "all", today: TODAY },
      100,
      0,
    );
    expect(local.total).toBe(0);
  });
});

describe("status changes and deletion never contradict appointments", () => {
  it("an upcoming appointment blocks Completed/Closed by hand and deletion; finishing or canceling frees them", async () => {
    const id = await submit({});
    const o = sched();
    const a = await o.createPrivate(apptBody(id) as any);
    expect((await inquiry(id)).status).toBe("agreed");
    for (const status of ["completed", "closed"]) {
      const r = await ownerWrite("PATCH", `/api/owner/inquiries/${id}`, { status });
      expect(r.status, status).toBe(409);
    }
    expect((await inquiry(id)).status).toBe("agreed");
    // moving an agreed record back by hand would leave a scheduled appointment contradicting it
    const quoted = await ownerWrite("PATCH", `/api/owner/inquiries/${id}`, { status: "quoted" });
    expect(quoted.status).toBe(409);
    expect((await inquiry(id)).status).toBe("agreed");
    expect((await ownerWrite("DELETE", `/api/owner/inquiries/${id}`)).status).toBe(409);
    expect(raw().prepare("SELECT COUNT(*) n FROM appointments").get().n).toBe(1);
    // completing the JOB completes the customer: one record with its price, no duplicate on retry
    const paid = { amountCents: 15000, idempotencyKey: "audit-complete-01" } as any;
    await o.completeAppointment(a.id, paid);
    await o.completeAppointment(a.id, paid);
    const done = await inquiry(id);
    expect(done.status).toBe("completed");
    expect(done.completion?.amountCents).toBe(15000);
    expect(raw().prepare("SELECT COUNT(*) n FROM inquiries WHERE status='completed'").get().n).toBe(
      1,
    );
    // reopen and Closed are allowed once the appointment is finished
    const reopened = await ownerWrite("PATCH", `/api/owner/inquiries/${id}`, {
      status: "contacted",
    });
    expect(reopened.status).toBe(200);
    // a second appointment blocks Closed again until it is canceled
    const b = await o.createPrivate(apptBody(id, { localDate: "2026-12-12" }) as any);
    const blocked = await ownerWrite("PATCH", `/api/owner/inquiries/${id}`, { status: "closed" });
    expect(blocked.status).toBe(409);
    await o.cancelAppointment(b.id);
    const closed = await ownerWrite("PATCH", `/api/owner/inquiries/${id}`, { status: "closed" });
    expect(closed.status).toBe(200);
  });

  it("Appointment agreed needs a confirmed appointment on the schedule (server-side); other moves are free without one", async () => {
    const id = await submit({});
    const patch = (status: string) => ownerWrite("PATCH", `/api/owner/inquiries/${id}`, { status });
    // no appointment: refused with its own code, nothing changes
    const refused = await patch("agreed");
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as any).error.code).toBe("needs_appointment");
    expect((await inquiry(id)).status).toBe("new");
    // no pipeline is forced: any other status is a plain move
    for (const st of ["contacted", "new", "closed", "contacted"])
      expect((await patch(st)).status, st).toBe(200);
    // Quote provided needs a recorded price: refused with its own code until one exists
    const noPrice = await patch("quoted");
    expect(noPrice.status).toBe(409);
    expect(((await noPrice.json()) as any).error.code).toBe("needs_quote");
    expect((await inquiry(id)).status).toBe("contacted");
    // the same status again is not a transition
    expect((await patch("contacted")).status).toBe(200);
    // an appointment makes it true
    const o = sched();
    const a = await o.createPrivate(apptBody(id) as any);
    expect((await inquiry(id)).status).toBe("agreed");
    // a legacy record already agreed (no appointment) may keep its status but is not claimed to be scheduled
    const legacy = await submit({});
    raw().exec(`update inquiries set status='agreed' where id='${legacy}'`);
    expect(
      (await ownerWrite("PATCH", `/api/owner/inquiries/${legacy}`, { status: "agreed" })).status,
    ).toBe(200);
    expect(
      (await ownerWrite("PATCH", `/api/owner/inquiries/${legacy}`, { note: "kept" })).status,
    ).toBe(200);
    // work that was never scheduled can be recorded as completed straight from any status
    const walkIn = await submit({});
    const done = await ownerWrite("PATCH", `/api/owner/inquiries/${walkIn}`, {
      status: "completed",
      completion: {
        service: "Interior Refresh",
        amount: 150,
        completedOn: "2026-12-06",
        notes: "",
      },
    });
    expect(done.status).toBe(200);
    expect((await inquiry(walkIn)).completion?.amountCents).toBe(15000);
    // canceling the ONLY appointment takes "agreed" back to a status that is true (no communicated quote: Contacted)
    await o.cancelAppointment(a.id);
    expect((await inquiry(id)).status).toBe("contacted");
    // a communicated quote makes it Quote given
    const withQuote = await submit({});
    raw()
      .prepare(
        `INSERT INTO quotes (inquiry_id, status, final_cents, communicated_at, created_at, updated_at)
         VALUES (?, 'communicated', 15000, '2026-12-07T12:00:00.000Z', '2026-12-07T12:00:00.000Z', '2026-12-07T12:00:00.000Z')`,
      )
      .run(withQuote);
    const b = await o.createPrivate(apptBody(withQuote, { localDate: "2026-12-13" }) as any);
    const b2 = await o.createPrivate(apptBody(withQuote, { localDate: "2026-12-14" }) as any);
    await o.cancelAppointment(b.id);
    expect((await inquiry(withQuote)).status).toBe("agreed"); // another appointment is still on the schedule
    await o.cancelAppointment(b2.id);
    expect((await inquiry(withQuote)).status).toBe("quoted");
    // a canceled-then-retried cancel changes nothing more
    await o.cancelAppointment(b2.id);
    expect((await inquiry(withQuote)).status).toBe("quoted");
    // a finished/closed record is never rewritten by a cancel
    await ownerWrite("PATCH", `/api/owner/inquiries/${withQuote}`, { status: "closed" });
    expect((await inquiry(withQuote)).status).toBe("closed");
  });

  it("deleting a customer removes ITS appointments only; other customers and the partner stay", async () => {
    const created = (await (
      await ownerWrite("POST", "/api/owner/inquiries", {
        submissionId: crypto.randomUUID(),
        kind: "partnership",
        name: "Pat Manager",
        org: "Maple Court Apartments",
        phone: "",
        email: "",
        location: "",
        note: "",
        leadSource: "",
        leadSourceNote: "",
        followUpDate: "",
        stage: "prospect",
      })
    ).json()) as any;
    const pid = created.inquiry?.id as string;
    expect(pid, JSON.stringify(created)).toBeTruthy();
    const a = await submit({});
    const other = await submit({});
    await ownerWrite("PATCH", `/api/owner/inquiries/${a}`, { partnerId: pid });
    const o = sched();
    const job = await o.createPrivate(apptBody(a) as any);
    await o.createPrivate(apptBody(other, { localDate: "2026-12-11" }) as any);
    await o.completeAppointment(job.id, {
      amountCents: 15000,
      idempotencyKey: "audit-complete-02",
    } as any);
    expect((await ownerWrite("DELETE", `/api/owner/inquiries/${a}`)).status).toBe(200);
    // the finished job's history goes with the record (the app's confirmation says so)
    const cnt = (id: string) =>
      raw().prepare("SELECT COUNT(*) n FROM appointments WHERE inquiry_id = ?").get(id).n;
    expect(cnt(a)).toBe(0);
    expect(cnt(other)).toBe(1);
    expect((await ownerGet(`/api/owner/inquiries/${pid}`))["inquiry"]).toBeTruthy();
    expect((await ownerGet(`/api/owner/inquiries/${other}`))["inquiry"]).toBeTruthy();
  });
});

describe("a quote with a chosen service and no optional notes", () => {
  const send = async (over: Record<string, unknown>) =>
    (
      await bridge("/api/inquiries", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ turnstileToken: "tok", inquiry: body(over) }),
      })
    ).status;

  it("is accepted, with concerns left out or empty", async () => {
    expect(await send({ concerns: undefined, serviceId: "interior-refresh" })).toBe(201);
    expect(await send({ concerns: [], serviceId: "interior-refresh" })).toBe(201);
  });

  it("is accepted without concerns when Bob is asked to choose", async () => {
    expect(await send({ concerns: [], serviceId: "help-me-choose" })).toBe(201);
  });
});

describe("optional street address", () => {
  it("reaches Bob and the appointment address when the customer adds it", async () => {
    const q = await inquiry(
      await submit({ street: "12 Sample Lane", city: "Dallas", zip: "30132", location: "" }),
    );
    if (q.kind !== "quote") throw new Error("kind");
    expect(q.street).toBe("12 Sample Lane");
    expect(q.location).toBe("12 Sample Lane, Dallas 30132");
  });
});
