// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { handle } from "../src/index";
import { purgeExpired } from "../src/inquiries";
import { stagingFetch } from "../src/staging-entry";
import { hmacHex } from "../src/staging-auth";
import { todayInGeorgia } from "../../src/shared/inquiry";
import { effectiveStage, statusForStage } from "../../src/shared/outbound";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

// All data below is fictional.
const ORIGIN = "https://bobs.example";
type Raw = {
  exec(s: string): void;
  prepare(s: string): { all(...a: unknown[]): unknown[]; get(...a: unknown[]): unknown };
};
let env: Env;
const raw = () => (env.DB as unknown as { raw: Raw }).raw;
/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any;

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

const api = (path: string, init: RequestInit = {}, e: Env = env) => {
  const method = init.method ?? "GET";
  const headers: Record<string, string> = {};
  if (method !== "GET")
    Object.assign(headers, {
      origin: ORIGIN,
      "x-requested-with": "manager",
      "content-type": "application/json",
    });
  return handle(
    new Request(`${ORIGIN}${path}`, {
      ...init,
      method,
      headers: { ...headers, ...(init.headers as object) },
    }),
    e,
    { fetcher },
  );
};
const getJson = async (path: string): Promise<Json> => (await api(path)).json();
const send = (method: string, path: string, body?: unknown): Promise<Response> =>
  api(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

let seq = 0;
const manual = (over: Record<string, unknown> = {}) => ({
  kind: "quote",
  submissionId: crypto.randomUUID(),
  name: `Walk-up ${seq++}`,
  phone: "(770) 555-0150",
  email: `walkup${seq}@example.com`,
  vehicle: "2019 Honda Civic",
  leadSource: "walk-up",
  ...over,
});
async function create(over: Record<string, unknown> = {}): Promise<Json> {
  const res = await send("POST", "/api/owner/inquiries", manual(over));
  const body = (await res.json()) as Json;
  if (!res.ok) throw new Error(`create failed ${res.status} ${JSON.stringify(body)}`);
  return body.inquiry;
}
const createPartner = (over: Record<string, unknown> = {}) =>
  create({
    kind: "partnership",
    org: "Sample Oaks Apartments",
    name: "Morgan Sample",
    phone: "(404) 555-0111",
    email: `morgan${seq++}@example.com`,
    leadSource: "referral",
    vehicle: undefined,
    ...over,
  });

/** A website submission through the real public endpoint. */
const publicQuote = (over: Record<string, unknown> = {}) =>
  handle(
    new Request(`${ORIGIN}/api/inquiries`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: ORIGIN,
        "cf-connecting-ip": `10.0.${Math.floor(seq / 200)}.${seq++ % 200}`,
      },
      body: JSON.stringify({
        turnstileToken: "tok",
        inquiry: {
          kind: "quote",
          submissionId: crypto.randomUUID(),
          firstName: "Pat",
          phone: "(678) 555-0123",
          email: `pat${seq++}@example.com`,
          vehicle: "suv",
          concern: "pet-hair",
          location: "Dallas, GA",
          ...over,
        },
      }),
    }),
    env,
    { fetcher },
  );
const publicPartnership = (over: Record<string, unknown> = {}) =>
  handle(
    new Request(`${ORIGIN}/api/inquiries`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: ORIGIN,
        "cf-connecting-ip": `10.0.${Math.floor(seq / 200)}.${seq++ % 200}`,
      },
      body: JSON.stringify({
        turnstileToken: "tok",
        inquiry: {
          kind: "partnership",
          submissionId: crypto.randomUUID(),
          name: "Riley Web",
          phone: "(770) 555-0188",
          email: `riley${seq++}@example.com`,
          org: "Web Oaks HOA",
          location: "Hiram, GA",
          ...over,
        },
      }),
    }),
    env,
    { fetcher },
  );
const setStatus = (id: string, status: string) =>
  send("PATCH", `/api/owner/inquiries/${id}`, { status });

describe("manual records", () => {
  it("creates a customer and a partnership without Turnstile, distinguishable and audited", async () => {
    const q = await create({ note: "Met at the car wash", followUpDate: "" });
    const p = await createPartner();
    expect(q.id).toMatch(/^QM-[A-Z0-9]{8}$/);
    expect(p.id).toMatch(/^PM-[A-Z0-9]{8}$/);
    expect(q).toMatchObject({
      kind: "quote",
      origin: "manual",
      status: "contacted",
      leadSource: "walk-up",
      note: "Met at the car wash",
      followUpDate: "",
      referredBy: null,
      partner: null,
    });
    expect(q.details.makeModel).toBe("2019 Honda Civic");
    expect(p).toMatchObject({ kind: "partnership", origin: "manual", status: "contacted" });
    expect(p.partner).toMatchObject({
      stage: "prospect",
      effectiveStage: "prospect",
      linkCode: null,
    });
    // submissions made through the website keep their own format and origin
    const web = (await (await publicQuote()).json()) as Json;
    expect(web.reference).toMatch(/^Q-[A-Z0-9]{8}$/);
    expect((await getJson(`/api/owner/inquiries/${web.reference}`)).inquiry.origin).toBe("website");
    // both owner-created records reach the audit log with NO personal data
    const audit = raw()
      .prepare("select * from audit_log where action = 'create_inquiry'")
      .all() as Json[];
    expect(audit.map((a) => a.ref).sort()).toEqual([q.id, p.id].sort());
    const text = JSON.stringify(audit);
    expect(text).not.toMatch(/Walk-up|Morgan|Sample Oaks|example\.com|555/);
    expect(audit[0]).toMatchObject({
      detail: expect.stringMatching(/^(quote|partnership)\/manual$/),
    });
  });

  it("does not raise a New alert: manual records are never counted as New", async () => {
    await create();
    await createPartner();
    expect((await getJson("/api/owner/summary")).new).toBe(0);
    expect((await getJson("/api/owner/inquiries?filter=new&limit=25")).total).toBe(0);
    expect((await getJson("/api/owner/inquiries?filter=follow-up&limit=25")).total).toBe(2);
  });

  it("requires a name or an organization but allows everything else to be left out", async () => {
    const bare = { kind: "quote", submissionId: crypto.randomUUID() };
    expect((await send("POST", "/api/owner/inquiries", bare)).status).toBe(422);
    const r = await send("POST", "/api/owner/inquiries", { ...bare, org: "Corner Garage LLC" });
    expect(r.status).toBe(201);
    const only = ((await r.json()) as Json).inquiry;
    expect(only).toMatchObject({ name: "", phone: "", email: "", location: "" });
    expect(only.details.org).toBe("Corner Garage LLC");
    const n = await send("POST", "/api/owner/inquiries", {
      kind: "partnership",
      submissionId: crypto.randomUUID(),
      name: "Just A Name",
    });
    expect(n.status).toBe(201);
  });

  it("validates with the shared rules and reports field names only", async () => {
    const bad: [Record<string, unknown>, string][] = [
      [{ phone: "12345" }, "phone"],
      [{ email: "not an email" }, "email"],
      [{ leadSource: "billboard" }, "leadSource"],
      [{ leadSourceNote: "x".repeat(81) }, "leadSourceNote"],
      [{ name: "bad\nname" }, "name"],
      [{ note: "x".repeat(1001) }, "note"],
      [{ followUpDate: "2026-02-30" }, "followUpDate"],
      [{ followUpDate: "1999-01-01" }, "followUpDate"],
      [{ followUpDate: "2999-01-01" }, "followUpDate"],
      [{ submissionId: "nope" }, "submissionId"],
      [{ partnerId: "Q-ABCDEFGH" }, "partnerId"],
      [{ extra: "field" }, "request"],
    ];
    for (const [over, field] of bad) {
      const res = await send("POST", "/api/owner/inquiries", manual(over));
      expect(res.status, JSON.stringify(over)).toBe(422);
      const body = (await res.json()) as Json;
      expect(body.error.fields).toContain(field);
      expect(JSON.stringify(body)).not.toMatch(/bad\\nname|not an email|billboard|12345/);
    }
    expect((await getJson("/api/owner/summary")).total).toBe(0);
  });

  it("is idempotent for a retried submission id (one record, one audit row)", async () => {
    const body = manual();
    const a = await send("POST", "/api/owner/inquiries", body);
    const b = await send("POST", "/api/owner/inquiries", body);
    expect(a.status).toBe(201);
    expect(b.status).toBe(200);
    expect(((await b.json()) as Json).inquiry.id).toBe(((await a.json()) as Json).inquiry.id);
    expect((await getJson("/api/owner/summary")).total).toBe(1);
    expect(raw().prepare("select count(*) n from audit_log").get()).toMatchObject({ n: 1 });
  });

  it("refuses a partner link that does not point at a partnership", async () => {
    const other = await create();
    const res = await send("POST", "/api/owner/inquiries", manual({ partnerId: other.id }));
    expect(res.status).toBe(422);
    const missing = await send(
      "POST",
      "/api/owner/inquiries",
      manual({ partnerId: "PM-ZZZZZZZZ" }),
    );
    expect(missing.status).toBe(422);
    const p = await createPartner();
    const ok = await create({ partnerId: p.id });
    expect(ok.referredBy).toEqual({ id: p.id, label: "Sample Oaks Apartments" });
  });
});

describe("owner-only access", () => {
  const payload = () => manual();
  it("rejects unauthenticated create / update / link-code / activity requests", async () => {
    const anon: Env = { DB: env.DB, ALLOWED_ORIGIN: ORIGIN, SUBMISSIONS_ENABLED: "true" };
    const p = await createPartner();
    const calls: [string, string, unknown?][] = [
      ["POST", "/api/owner/inquiries", payload()],
      ["PATCH", `/api/owner/inquiries/${p.id}`, { followUpDate: "" }],
      ["POST", `/api/owner/inquiries/${p.id}/link-code`],
      ["DELETE", `/api/owner/inquiries/${p.id}/link-code`],
      ["GET", `/api/owner/inquiries/${p.id}/partner`],
    ];
    for (const [m, path, body] of calls) {
      const res = await api(
        path,
        { method: m, ...(body ? { body: JSON.stringify(body) } : {}) },
        anon,
      );
      expect(res.status, `${m} ${path}`).toBe(401);
    }
    expect((await getJson("/api/owner/summary")).total).toBe(1);
  });

  it("refuses cross-site and header-less mutations even for the signed-in owner", async () => {
    const p = await createPartner();
    const attempts: [string, string, RequestInit][] = [
      ["POST", "/api/owner/inquiries", { headers: { origin: "https://evil.example" } }],
      ["POST", "/api/owner/inquiries", { headers: { "x-requested-with": "" } }],
      [
        "POST",
        `/api/owner/inquiries/${p.id}/link-code`,
        { headers: { origin: "https://evil.example" } },
      ],
      ["PATCH", `/api/owner/inquiries/${p.id}`, { headers: { origin: "https://evil.example" } }],
    ];
    for (const [m, path, init] of attempts) {
      const res = await api(path, {
        method: m,
        body: JSON.stringify(m === "POST" ? payload() : { followUpDate: "2030-01-01" }),
        ...init,
      });
      expect(res.status, `${m} ${path}`).toBe(403);
    }
    expect(await getJson(`/api/owner/inquiries/${p.id}`)).toMatchObject({
      inquiry: { followUpDate: "" },
    });
    expect((await getJson("/api/owner/summary")).total).toBe(1);
  });

  it("refuses a staging reviewer session for create, update and link codes", async () => {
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
    const owner = await login("o".repeat(40));
    const p = await createPartner();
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
          ...(body ? { body: JSON.stringify(body) } : {}),
        }),
        staging,
      );
    for (const [m, path, body] of [
      ["POST", "/api/owner/inquiries", manual()],
      ["PATCH", `/api/owner/inquiries/${p.id}`, { partnerStage: "active" }],
      ["POST", `/api/owner/inquiries/${p.id}/link-code`, undefined],
    ] as const) {
      expect((await call(reviewer, m, path, body)).status, `${m} ${path}`).toBe(401);
    }
    expect((await call(owner, "POST", "/api/owner/inquiries", manual())).status).toBe(201);
    expect((await call(owner, "POST", `/api/owner/inquiries/${p.id}/link-code`)).status).toBe(200);
  });
});

describe("partnership stages", () => {
  it("maps stage -> status so existing filters and counts stay truthful", () => {
    expect(statusForStage("prospect", "new")).toBe("contacted");
    expect(statusForStage("outreach_sent", "contacted")).toBe("contacted");
    expect(statusForStage("in_conversation", "quoted")).toBe("quoted");
    expect(statusForStage("interested", "closed")).toBe("contacted"); // reopens
    expect(statusForStage("service_day_agreed", "contacted")).toBe("agreed");
    expect(statusForStage("service_day_agreed", "completed")).toBe("completed");
    expect(statusForStage("active", "new")).toBe("contacted");
    expect(statusForStage("not_proceeding", "contacted")).toBe("closed");
    expect(statusForStage("not_proceeding", "completed")).toBe("completed");
    // displayed default for a partnership whose stage was never set
    expect(effectiveStage(null, "new")).toBe("in_conversation");
    expect(effectiveStage(null, "contacted")).toBe("in_conversation");
    expect(effectiveStage(null, "agreed")).toBe("service_day_agreed");
    expect(effectiveStage(null, "closed")).toBe("not_proceeding");
    expect(effectiveStage("prospect", "closed")).toBe("prospect"); // explicit stage always wins
  });

  it("shows a website partnership as In conversation without writing anything", async () => {
    const ref = (await (await publicPartnership()).json()).reference as string;
    const dto = (await getJson(`/api/owner/inquiries/${ref}`)).inquiry;
    expect(dto.status).toBe("new");
    expect(dto.partner).toMatchObject({ stage: null, effectiveStage: "in_conversation" });
    expect(raw().prepare("select partner_stage from inquiries where id = ?").get(ref)).toEqual({
      partner_stage: null,
    });
    expect((await getJson("/api/owner/summary")).new).toBe(1); // still counted as a New request
  });

  it("changes stage and moves status with it; every stage is accepted, unknown ones refused", async () => {
    const ref = (await (await publicPartnership()).json()).reference as string;
    const patch = async (body: unknown) => send("PATCH", `/api/owner/inquiries/${ref}`, body);
    let r = await patch({ partnerStage: "outreach_sent" });
    expect(r.status).toBe(200);
    expect(((await r.json()) as Json).inquiry).toMatchObject({
      status: "contacted",
      partner: { stage: "outreach_sent" },
    });
    expect((await getJson("/api/owner/summary")).new).toBe(0);
    for (const stage of ["prospect", "in_conversation", "interested", "active"])
      expect((await patch({ partnerStage: stage })).status).toBe(200);
    r = await patch({ partnerStage: "service_day_agreed" });
    expect(((await r.json()) as Json).inquiry.status).toBe("agreed");
    r = await patch({ partnerStage: "not_proceeding" });
    expect(((await r.json()) as Json).inquiry).toMatchObject({ status: "closed" });
    expect((await getJson("/api/owner/inquiries?filter=closed&limit=25")).total).toBe(1);
    // reopening leaves Closed
    r = await patch({ partnerStage: "interested" });
    expect(((await r.json()) as Json).inquiry.status).toBe("contacted");
    // an explicit status in the same update wins over the mapping
    r = await patch({ partnerStage: "not_proceeding", status: "quoted" });
    expect(((await r.json()) as Json).inquiry.status).toBe("quoted");
    expect((await patch({ partnerStage: "bogus" })).status).toBe(400);
    // clearing returns to the displayed default
    r = await patch({ partnerStage: null });
    expect(((await r.json()) as Json).inquiry.partner).toMatchObject({ stage: null });
  });

  it("refuses partnership-only fields on customer records and vice versa", async () => {
    const q = await create();
    const p = await createPartner();
    for (const body of [
      { partnerStage: "active" },
      { arrangement: "x" },
      { addNote: "x" },
      { serviceDays: [] },
    ])
      expect((await send("PATCH", `/api/owner/inquiries/${q.id}`, body)).status).toBe(400);
    expect((await send("PATCH", `/api/owner/inquiries/${p.id}`, { partnerId: p.id })).status).toBe(
      400,
    );
  });

  it("keeps agreed arrangements, timestamped conversation notes and previous service days (capped)", async () => {
    const p = await createPartner();
    const patch = (body: unknown) => send("PATCH", `/api/owner/inquiries/${p.id}`, body);
    const r1 = await patch({
      arrangement: "One Saturday per quarter, lot B",
      addNote: "Called the manager",
    });
    const d1 = ((await r1.json()) as Json).inquiry.partner;
    expect(d1.arrangement).toBe("One Saturday per quarter, lot B");
    expect(d1.log).toHaveLength(1);
    expect(d1.log[0].text).toBe("Called the manager");
    expect(new Date(d1.log[0].at).toString()).not.toBe("Invalid Date");
    const r2 = await patch({ addNote: "Sent flyer" });
    expect(((await r2.json()) as Json).inquiry.partner.log).toHaveLength(2);
    const r3 = await patch({ deleteNote: d1.log[0].at });
    expect(((await r3.json()) as Json).inquiry.partner.log.map((e: Json) => e.text)).toEqual([
      "Sent flyer",
    ]);
    // caps
    expect((await patch({ arrangement: "x".repeat(501) })).status).toBe(400);
    expect((await patch({ addNote: "x".repeat(501) })).status).toBe(400);
    expect((await patch({ addNote: "" })).status).toBe(400);
    const today = todayInGeorgia();
    const days = (await patch({
      serviceDays: [
        { date: "2026-03-01", note: "first day" },
        { date: today, note: "" },
      ],
    }).then((r) => r.json())) as Json;
    expect(days.inquiry.partner.serviceDays.map((d: Json) => d.date)).toEqual([
      today,
      "2026-03-01",
    ]);
    expect((await patch({ serviceDays: [{ date: "2999-01-01", note: "" }] })).status).toBe(400);
    expect((await patch({ serviceDays: [{ date: "2019-01-01", note: "" }] })).status).toBe(400);
    expect(
      (await patch({ serviceDays: Array.from({ length: 21 }, () => ({ date: today, note: "" })) }))
        .status,
    ).toBe(400);
    // the note list stops growing at its cap
    for (let n = 0; n < 29; n++) expect((await patch({ addNote: `n${n}` })).status).toBe(200);
    expect((await patch({ addNote: "one too many" })).status).toBe(400);
  });
});

describe("follow-up dates", () => {
  const day = (offset: number) => todayInGeorgia(new Date(Date.now() + offset * 86_400_000));
  it("lists open records with a follow-up date, soonest first, and excludes finished ones", async () => {
    const a = await create({ followUpDate: day(3) });
    const b = await createPartner({ followUpDate: day(-2) });
    const c = await create({ followUpDate: day(0) });
    const d = await create({ followUpDate: day(1) });
    await create(); // no date
    await setStatus(d.id, "closed");
    const r = await getJson("/api/owner/inquiries?filter=dated&limit=25");
    expect(r.inquiries.map((i: Json) => i.id)).toEqual([b.id, c.id, a.id]);
    expect(r.inquiries.map((i: Json) => i.followUpDate)).toEqual([day(-2), day(0), day(3)]);
    expect(r.total).toBe(3);
    expect(r.counts.dated).toBe(3);
    expect(
      (await getJson("/api/owner/inquiries?filter=dated&kind=partnership&limit=25")).total,
    ).toBe(1);
  });

  it("sets, changes and clears the date; refuses impossible and out-of-range dates", async () => {
    const q = await create();
    const patch = (body: unknown) => send("PATCH", `/api/owner/inquiries/${q.id}`, body);
    expect(
      ((await (await patch({ followUpDate: day(5) })).json()) as Json).inquiry.followUpDate,
    ).toBe(day(5));
    expect(((await (await patch({ followUpDate: "" })).json()) as Json).inquiry.followUpDate).toBe(
      "",
    );
    await patch({ followUpDate: day(5) });
    expect(
      ((await (await patch({ followUpDate: null })).json()) as Json).inquiry.followUpDate,
    ).toBe("");
    for (const bad of ["2026-13-01", "tomorrow", "2999-01-01", "2001-01-01"])
      expect((await patch({ followUpDate: bad })).status, bad).toBe(400);
    expect(raw().prepare("select follow_up_date f from inquiries where id=?").get(q.id)).toEqual({
      f: null,
    });
  });

  it("a completed or closed record drops out of the follow-up list", async () => {
    const q = await create({ followUpDate: day(-1) });
    expect((await getJson("/api/owner/inquiries?filter=dated&limit=5")).total).toBe(1);
    raw().exec(`update inquiries set status='completed' where id='${q.id}'`);
    expect((await getJson("/api/owner/inquiries?filter=dated&limit=5")).total).toBe(0);
  });
});

describe("search, filters and history with manual + partnership records", () => {
  it("finds manual records by organization, contact, phone (any format), email and reference", async () => {
    const q = await create({
      name: "Dana Walkup",
      org: "Corner Garage LLC",
      phone: "+1 (770) 555-0177",
      email: "Dana.W@Example.com",
    });
    const p = await createPartner({ org: "Maple Court Apartments", phone: "404.555.0123" });
    const ids = async (query: string) =>
      (await getJson(`/api/owner/inquiries?q=${encodeURIComponent(query)}`)).inquiries.map(
        (i: Json) => i.id,
      );
    expect(await ids("corner garage")).toEqual([q.id]);
    expect(await ids("dana")).toEqual([q.id]);
    expect(await ids("770-555-0177")).toEqual([q.id]);
    expect(await ids("dana.w@example")).toEqual([q.id]);
    expect(await ids(q.id.toLowerCase())).toEqual([q.id]);
    expect(await ids("maple court")).toEqual([p.id]);
    expect(await ids("(404) 555-0123")).toEqual([p.id]);
    expect(await ids(p.id)).toEqual([p.id]);
    expect(await ids("nothing-matches-this")).toEqual([]);
  });

  it("filters by where a record came from, with counts that follow", async () => {
    const m = await create({ name: "Zed" });
    const web = (await (await publicQuote({ firstName: "Zoe" })).json()).reference as string;
    const ids = (r: Json) => r.inquiries.map((i: Json) => i.id);
    expect(ids(await getJson("/api/owner/inquiries?origin=manual&limit=25"))).toEqual([m.id]);
    expect(ids(await getJson("/api/owner/inquiries?origin=website&limit=25"))).toEqual([web]);
    expect((await getJson("/api/owner/inquiries?limit=25")).total).toBe(2);
    const counts = (await getJson("/api/owner/inquiries?origin=manual&limit=25")).counts;
    expect(counts).toMatchObject({ all: 1, new: 0, "follow-up": 1 });
  });

  it("never merges organizations by name: same-name partnerships stay separate records, shown only as a possible match", async () => {
    const a = await createPartner({
      org: "Sample Oaks Apartments",
      phone: "(404) 555-0111",
      email: "a@example.com",
    });
    const b = await createPartner({
      org: "  sample   OAKS apartments ",
      phone: "(770) 555-0222",
      email: "b@example.com",
    });
    const c = await createPartner({
      org: "Sample Oaks",
      phone: "(678) 555-0333",
      email: "c@example.com",
    });
    const sameContactName = await createPartner({
      org: "Different Place",
      name: "Morgan Sample",
      phone: "(470) 555-0444",
      email: "d@example.com",
    });
    const hist = (await getJson(`/api/owner/inquiries/${a.id}/history`)).matches as Json[];
    expect(hist.map((m) => m.inquiry.id)).toEqual([b.id]);
    expect(hist[0].matchedBy).toEqual(["organization"]);
    // different name, same contact name, close-but-not-equal org: no match
    expect(hist.some((m) => [c.id, sameContactName.id].includes(m.inquiry.id))).toBe(false);
    // nothing was merged or removed
    expect((await getJson("/api/owner/summary")).total).toBe(4);
    // an organization name is never used to match a customer record
    const cust = await create({ name: "Sample Oaks Apartments", org: "Sample Oaks Apartments" });
    expect(
      ((await getJson(`/api/owner/inquiries/${cust.id}/history`)).matches as Json[]).length,
    ).toBe(0);
    expect(
      ((await getJson(`/api/owner/inquiries/${a.id}/history`)).matches as Json[]).some(
        (m) => m.inquiry.id === cust.id,
      ),
    ).toBe(false);
  });

  it("matches the same phone or email across manual, website, quote and partnership records", async () => {
    const p = await createPartner({ phone: "(404) 555-0900", email: "shared@example.com" });
    const q = await create({ phone: "404-555-0900", email: "other@example.com" });
    const web = (
      await (await publicQuote({ phone: "(555) 000-0000", email: "SHARED@example.com" })).json()
    ).reference as string;
    const hist = (await getJson(`/api/owner/inquiries/${p.id}/history`)).matches as Json[];
    const by = Object.fromEntries(hist.map((m) => [m.inquiry.id, m.matchedBy]));
    expect(by[q.id]).toEqual(["phone"]);
    expect(by[web]).toEqual(["email"]);
    expect(hist.find((m) => m.inquiry.id === q.id).inquiry.origin).toBe("manual");
  });
});

describe("customer attribution to a partnership", () => {
  const complete = (id: string, amount: number | null) =>
    send("PATCH", `/api/owner/inquiries/${id}`, {
      status: "completed",
      completion: { service: "Full detail", amount, completedOn: "2026-03-01", notes: "" },
    });

  it("links, relabels and unlinks; refuses anything that is not a partnership", async () => {
    const p = await createPartner();
    const q = await create();
    const patch = (body: unknown) => send("PATCH", `/api/owner/inquiries/${q.id}`, body);
    let r = await patch({ partnerId: p.id });
    expect(((await r.json()) as Json).inquiry.referredBy).toEqual({
      id: p.id,
      label: "Sample Oaks Apartments",
    });
    const q2 = await create();
    expect((await patch({ partnerId: q2.id })).status).toBe(400); // a customer record
    expect((await patch({ partnerId: "PM-ZZZZZZZZ" })).status).toBe(400); // nothing there
    expect((await patch({ partnerId: "not-a-ref" })).status).toBe(400);
    expect((await getJson(`/api/owner/inquiries/${q.id}`)).inquiry.referredBy.id).toBe(p.id);
    r = await patch({ partnerId: null });
    expect(((await r.json()) as Json).inquiry.referredBy).toBeNull();
  });

  it("revenue is the sum of ACTUAL amounts on COMPLETED inquiries only", async () => {
    const p = await createPartner();
    const mk = async (over: Record<string, unknown> = {}) =>
      (await create({ partnerId: p.id, ...over })).id;
    const done1 = await mk();
    const done2 = await mk();
    const doneNoAmount = await mk();
    const quoted = await mk();
    const open = await mk();
    const reverted = await mk();
    await create(); // not attributed: never counts
    await complete(done1, 125);
    await complete(done2, 80.5);
    await complete(doneNoAmount, null); // refused: no price
    // an estimate / quoted price must never count, however the record is staged
    await setStatus(quoted, "quoted");
    await send("PATCH", `/api/owner/inquiries/${quoted}`, { note: "quoted $999 estimate" });
    raw().exec(`update inquiries set details = '{"estimate":"99999"}' where id = '${open}'`);
    await complete(reverted, 5000);
    await setStatus(reverted, "contacted"); // left Completed: its amount no longer counts
    const a = (await getJson(`/api/owner/inquiries/${p.id}/partner`)).activity;
    expect(a.associatedCount).toBe(6);
    expect(a.completedCount).toBe(2);
    expect(a.revenueCents).toBe(20550);
    expect(a.inquiries).toHaveLength(6);
    const byId = Object.fromEntries(a.inquiries.map((i: Json) => [i.id, i]));
    expect(byId[done1].amountCents).toBe(12500);
    expect(byId[quoted].amountCents).toBeNull();
    expect(byId[reverted].amountCents).toBeNull();
    // the owner page carries no private contact details beyond what the owner already owns, and
    // only partnerships have an activity view
    expect((await api(`/api/owner/inquiries/${done1}/partner`)).status).toBe(404);
  });

  it("deleting a partnership keeps the customer records and clears their link", async () => {
    const p = await createPartner();
    const q = await create({ partnerId: p.id });
    expect((await send("DELETE", `/api/owner/inquiries/${p.id}`)).status).toBe(200);
    const left = (await getJson(`/api/owner/inquiries/${q.id}`)).inquiry;
    expect(left.referredBy).toBeNull();
    expect(raw().prepare("select partner_id from inquiries where id = ?").get(q.id)).toEqual({
      partner_id: null,
    });
    expect((await getJson("/api/owner/summary")).total).toBe(1);
  });

  it("retention purge of an old completed partnership also only clears links", async () => {
    const p = await createPartner();
    const q = await create({ partnerId: p.id });
    raw().exec(
      `update inquiries set status='completed', updated_at='2001-01-01T00:00:00.000Z' where id='${p.id}'`,
    );
    await purgeExpired({ ...env, RETENTION_DAYS: "30" });
    expect((await api(`/api/owner/inquiries/${p.id}`)).status).toBe(404);
    expect((await getJson(`/api/owner/inquiries/${q.id}`)).inquiry.referredBy).toBeNull();
  });
});

describe("partner quote link (partnerRef)", () => {
  const generate = async (id: string): Promise<string> =>
    ((await (await send("POST", `/api/owner/inquiries/${id}/link-code`)).json()) as Json).inquiry
      .partner.linkCode;
  const partnerOf = (ref: string) =>
    raw().prepare("select partner_id p, details d from inquiries where id = ?").get(ref) as Json;

  it("generates an unguessable, well-formed code on demand; revoke and regenerate work; audited without the code", async () => {
    const p = await createPartner();
    expect(p.partner.linkCode).toBeNull();
    const code = await generate(p.id);
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{10}$/);
    expect((await getJson(`/api/owner/inquiries/${p.id}`)).inquiry.partner.linkCode).toBe(code);
    const next = await generate(p.id);
    expect(next).not.toBe(code);
    const revoked = (await (
      await send("DELETE", `/api/owner/inquiries/${p.id}/link-code`)
    ).json()) as Json;
    expect(revoked.inquiry.partner.linkCode).toBeNull();
    const audit = raw()
      .prepare("select action, ref, detail from audit_log where action='partner_link_code'")
      .all() as Json[];
    expect(audit.map((a) => a.detail)).toEqual(["generated", "generated", "revoked"]);
    expect(JSON.stringify(audit)).not.toContain(code);
    // codes are unique across partnerships
    const p2 = await createPartner({ org: "Other Place" });
    expect(await generate(p2.id)).not.toBe(await generate(p.id));
    // customers have no quote link
    const q = await create();
    expect((await send("POST", `/api/owner/inquiries/${q.id}/link-code`)).status).toBe(400);
    expect((await send("POST", "/api/owner/inquiries/PM-ZZZZZZZZ/link-code")).status).toBe(404);
  });

  it("a valid code attributes the public quote to that partnership; the public reply is unchanged", async () => {
    const p = await createPartner({
      org: "Secret Org Name",
      name: "Private Person",
      email: "private@example.com",
    });
    const code = await generate(p.id);
    const withRef = await publicQuote({ partnerRef: code });
    const without = await publicQuote();
    expect(withRef.status).toBe(201);
    const a = (await withRef.json()) as Json;
    const b = (await without.json()) as Json;
    expect(Object.keys(a).sort()).toEqual(["ok", "reference"]);
    expect(Object.keys(b).sort()).toEqual(["ok", "reference"]);
    expect(a.reference).toMatch(/^Q-[A-Z0-9]{8}$/);
    expect(JSON.stringify(a)).not.toMatch(/Secret|Private|example\.com|PM-/);
    expect(partnerOf(a.reference).p).toBe(p.id);
    expect(partnerOf(b.reference).p).toBeNull();
    // the code itself is never kept in the public details
    expect(partnerOf(a.reference).d).not.toContain(code);
    const dto = (await getJson(`/api/owner/inquiries/${a.reference}`)).inquiry;
    expect(dto.referredBy).toEqual({ id: p.id, label: "Secret Org Name" });
    expect((await getJson(`/api/owner/inquiries/${p.id}/partner`)).activity.associatedCount).toBe(
      1,
    );
  });

  it("unknown, revoked and replaced codes are ignored silently (same reply, no link)", async () => {
    const p = await createPartner();
    const old = await generate(p.id);
    const fresh = await generate(p.id); // regenerate: the old code stops working
    const unknown = "ABCDEFGHJK";
    const outcomes: [string, string][] = [];
    for (const code of [unknown, old]) {
      const res = await publicQuote({ partnerRef: code });
      expect(res.status).toBe(201);
      const body = (await res.json()) as Json;
      expect(Object.keys(body).sort()).toEqual(["ok", "reference"]);
      outcomes.push([code, body.reference]);
    }
    await send("DELETE", `/api/owner/inquiries/${p.id}/link-code`); // revoke
    const res = await publicQuote({ partnerRef: fresh });
    expect(res.status).toBe(201);
    outcomes.push([fresh, ((await res.json()) as Json).reference]);
    for (const [, ref] of outcomes) expect(partnerOf(ref).p).toBeNull();
  });

  it("rejects malformed codes and refuses the field on partnership submissions", async () => {
    for (const bad of [
      "short",
      "ABCDEFGHJK1",
      "abcdefghjk",
      "ABCDEFGHIO",
      "ABC DEFGHJ",
      "A".repeat(200),
    ]) {
      const res = await publicQuote({ partnerRef: bad });
      expect(res.status, bad).toBe(400);
      expect(JSON.stringify(await res.json())).not.toContain(bad);
    }
    expect((await publicPartnership({ partnerRef: "ABCDEFGHJK" })).status).toBe(400);
    expect((await getJson("/api/owner/summary")).total).toBe(0);
  });

  it("a retried submission with the same id is still one record", async () => {
    const p = await createPartner();
    const code = await generate(p.id);
    const sid = crypto.randomUUID();
    const a = (await (
      await publicQuote({ submissionId: sid, partnerRef: code, email: "same@example.com" })
    ).json()) as Json;
    const again = await publicQuote({
      submissionId: sid,
      partnerRef: code,
      email: "same@example.com",
    });
    expect(again.status).toBe(200);
    expect(((await again.json()) as Json).reference).toBe(a.reference);
    expect((await getJson(`/api/owner/inquiries/${p.id}/partner`)).activity.associatedCount).toBe(
      1,
    );
  });
});

describe("CSV export", () => {
  it("adds origin, lead source, follow-up and stage columns and neutralises formulas", async () => {
    const day = todayInGeorgia(new Date(Date.now() + 5 * 86_400_000));
    const p = await createPartner({
      org: '=HYPERLINK("http://evil.example")',
      name: "+SUM(1)",
      leadSource: "other",
      leadSourceNote: "@flyer",
      followUpDate: day,
    });
    await create({ name: "-2+3", note: "=1+1", partnerId: p.id });
    await publicQuote({ firstName: "Web Pat" });
    const res = await api("/api/owner/export.csv");
    expect(res.status).toBe(200);
    const csv = await res.text();
    const header = csv.split("\r\n")[0]!;
    for (const h of [
      "Added by",
      "Lead source",
      "Follow-up date",
      "Partnership stage",
      "Referred by partnership (reference)",
    ])
      expect(header).toContain(`"${h}"`);
    // earlier columns keep their order
    expect(header.indexOf('"Reference"')).toBeLessThan(header.indexOf('"Completion notes"'));
    expect(header.indexOf('"Completion notes"')).toBeLessThan(header.indexOf('"Added by"'));
    expect(csv).toContain('"Owner (added manually)"');
    expect(csv).toContain('"Website form"');
    expect(csv).toContain('"Other: @flyer"');
    expect(csv).toContain(`"${day}"`);
    expect(csv).toContain('"Prospect identified"');
    expect(csv).toContain(`"${p.id}"`);
    // formula injection: every dangerous cell starts with a quote
    expect(csv).toContain(`"'=HYPERLINK(""http://evil.example"")"`);
    expect(csv).toContain(`"'+SUM(1)"`);
    expect(csv).toContain(`"'-2+3"`);
    expect(csv).toContain(`"'=1+1"`);
    expect(csv).not.toMatch(/(^|,)"[=+\-@]/m);
    // the link code is a credential-like value: never exported
    await send("POST", `/api/owner/inquiries/${p.id}/link-code`);
    const code = (await getJson(`/api/owner/inquiries/${p.id}`)).inquiry.partner.linkCode as string;
    expect(await (await api("/api/owner/export.csv")).text()).not.toContain(code);
  });
});

describe("migration 0004 on existing data", () => {
  it("preserves every existing row and audit entry; old rows become website records", () => {
    const db = makeDb("0003");
    const r = (db as unknown as { raw: Raw }).raw;
    r.exec(
      `insert into inquiries (id, submission_id, kind, status, name, phone, email, location, details, owner_note, created_at, updated_at, phone_norm, email_norm, org_norm, completed_service, completed_amount_cents, completed_on)
       values ('Q-OLD00001','s1','quote','completed','Old Customer','(770) 555-0100','old@example.com','GA','{"vehicle":"suv"}','keep me','2026-01-01T00:00:00Z','2026-01-02T00:00:00Z','7705550100','old@example.com','','Full detail',15000,'2026-01-02'),
              ('P-OLD00001','s2','partnership','new','Old Contact','(770) 555-0101','p@example.com','GA','{"org":"Old Oaks"}','','2026-01-03T00:00:00Z','2026-01-03T00:00:00Z','7705550101','p@example.com','old oaks',null,null,null);
       insert into audit_log (at, action, ref, detail) values ('2026-01-05T00:00:00Z','delete_inquiry','Q-GONE0001','quote/closed'),('2026-01-06T00:00:00Z','export_csv','','2 rows');`,
    );
    r.exec(readFileSync(join(process.cwd(), "worker/migrations/0004_outbound_leads.sql"), "utf8"));
    const rows = r
      .prepare(
        "select id, status, owner_note, completed_amount_cents, origin, lead_source, lead_source_note, follow_up_date, partner_stage, partner_arrangement, partner_log, partner_service_days, partner_link_code, partner_id from inquiries order by id",
      )
      .all();
    expect(rows).toEqual([
      {
        id: "P-OLD00001",
        status: "new",
        owner_note: "",
        completed_amount_cents: null,
        origin: "website",
        lead_source: "",
        lead_source_note: "",
        follow_up_date: null,
        partner_stage: null,
        partner_arrangement: "",
        partner_log: "[]",
        partner_service_days: "[]",
        partner_link_code: null,
        partner_id: null,
      },
      {
        id: "Q-OLD00001",
        status: "completed",
        owner_note: "keep me",
        completed_amount_cents: 15000,
        origin: "website",
        lead_source: "",
        lead_source_note: "",
        follow_up_date: null,
        partner_stage: null,
        partner_arrangement: "",
        partner_log: "[]",
        partner_service_days: "[]",
        partner_link_code: null,
        partner_id: null,
      },
    ]);
    expect(r.prepare("select at, action, ref, detail from audit_log order by id").all()).toEqual([
      {
        at: "2026-01-05T00:00:00Z",
        action: "delete_inquiry",
        ref: "Q-GONE0001",
        detail: "quote/closed",
      },
      { at: "2026-01-06T00:00:00Z", action: "export_csv", ref: "", detail: "2 rows" },
    ]);
    // the rebuilt audit table accepts the new actions and still rejects anything else
    r.exec(
      "insert into audit_log (at, action) values ('x','create_inquiry'),('x','partner_link_code')",
    );
    expect(() =>
      r.exec("insert into audit_log (at, action) values ('x','drop_everything')"),
    ).toThrow();
    // CHECK constraints guard the new columns
    expect(() => r.exec("update inquiries set origin='robot'")).toThrow();
    expect(() => r.exec("update inquiries set partner_stage='bogus'")).toThrow();
    // the link-code index is unique but allows many NULLs
    r.exec("update inquiries set partner_link_code='ABCDEFGHJK' where id='P-OLD00001'");
    expect(() =>
      r.exec("update inquiries set partner_link_code='ABCDEFGHJK' where id='Q-OLD00001'"),
    ).toThrow();
  });

  it("the Worker serves pre-migration rows (website origin, no stage, displayed default)", async () => {
    const dto = (await (await publicPartnership()).json()) as Json;
    const got = (await getJson(`/api/owner/inquiries/${dto.reference}`)).inquiry;
    expect(got).toMatchObject({
      origin: "website",
      leadSource: "",
      followUpDate: "",
      referredBy: null,
    });
    expect(got.partner.stage).toBeNull();
  });

  it("the rollback script restores the 0003 shape and keeps inquiries", () => {
    const db = makeDb();
    const r = (db as unknown as { raw: Raw }).raw;
    r.exec(
      `insert into inquiries (id, submission_id, kind, status, name, phone, email, location, details, owner_note, created_at, updated_at, origin, partner_stage, partner_id)
       values ('PM-ABCDEFGH','s','partnership','contacted','N','','','','{}','n','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z','manual','active',null);
       insert into audit_log (at, action, ref) values ('x','create_inquiry','PM-ABCDEFGH'),('y','export_csv','');`,
    );
    r.exec(readFileSync(join(process.cwd(), "worker/migrations/rollback/0004_down.sql"), "utf8"));
    const cols = (
      r.prepare("select name from pragma_table_info('inquiries')").all() as { name: string }[]
    ).map((c) => c.name);
    for (const gone of [
      "origin",
      "partner_stage",
      "partner_id",
      "follow_up_date",
      "partner_link_code",
    ])
      expect(cols).not.toContain(gone);
    expect(cols).toContain("completed_amount_cents");
    expect(r.prepare("select id, owner_note from inquiries").all()).toEqual([
      { id: "PM-ABCDEFGH", owner_note: "n" },
    ]);
    expect(r.prepare("select action from audit_log").all()).toEqual([{ action: "export_csv" }]);
  });
});
