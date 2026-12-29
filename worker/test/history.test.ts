// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { handle } from "../src/index";
import { purgeExpired, storeInquiry, parseInquiry } from "../src/inquiries";
import { stagingFetch } from "../src/staging-entry";
import { hmacHex } from "../src/staging-auth";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

// All data below is fictional.
const ORIGIN = "https://bobs.example";
type Raw = { exec(s: string): void; prepare(s: string): { all(...a: unknown[]): unknown[] } };
let env: Env;
const raw = () => (env.DB as unknown as { raw: Raw }).raw;

beforeEach(() => {
  env = {
    DB: makeDb(),
    ALLOWED_ORIGIN: ORIGIN,
    ENVIRONMENT: "local",
    DEV_OWNER_EMAIL: "owner@example.com",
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
  );
};
const getJson = async (path: string) => (await api(path)).json() as Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any

let seq = 0;
async function addQuote(over: Record<string, unknown> = {}, when?: string) {
  const parsed = parseInquiry({
    kind: "quote",
    submissionId: crypto.randomUUID(),
    firstName: `Customer${seq++}`,
    phone: "(770) 555-0100",
    email: `c${seq}@example.com`,
    vehicle: "suv",
    concern: "pet-hair",
    location: "Dallas, GA",
    ...over,
  });
  if (!parsed.ok) throw new Error(`bad fixture ${parsed.fields}`);
  const { id } = await storeInquiry(env, parsed.value);
  if (when)
    raw().exec(`update inquiries set created_at='${when}', updated_at='${when}' where id='${id}'`);
  return id;
}
async function addPartner(over: Record<string, unknown> = {}) {
  const parsed = parseInquiry({
    kind: "partnership",
    submissionId: crypto.randomUUID(),
    name: `Contact${seq++}`,
    phone: "(404) 555-0111",
    email: `p${seq}@example.com`,
    org: "Sample Oaks Apartments",
    location: "Hiram, GA",
    ...over,
  });
  if (!parsed.ok) throw new Error(`bad fixture ${parsed.fields}`);
  return (await storeInquiry(env, parsed.value)).id;
}
const ids = (r: { inquiries: { id: string }[] }) => r.inquiries.map((i) => i.id);

describe("owner search", () => {
  it("finds by name, email, reference and partnership organization", async () => {
    const q1 = await addQuote({ firstName: "Jordan", email: "Jordan.Test@Example.com" });
    await addQuote({ firstName: "Taylor" });
    const p1 = await addPartner({ org: "  Sample   OAKS Apartments " });
    expect(ids(await getJson("/api/owner/inquiries?q=jord"))).toEqual([q1]);
    expect(ids(await getJson("/api/owner/inquiries?q=JORDAN.test@example"))).toEqual([q1]);
    expect(ids(await getJson(`/api/owner/inquiries?q=${q1.toLowerCase()}`))).toEqual([q1]);
    expect(ids(await getJson(`/api/owner/inquiries?q=${p1}`))).toEqual([p1]);
    expect(ids(await getJson("/api/owner/inquiries?q=sample%20oaks"))).toEqual([p1]);
    expect(ids(await getJson("/api/owner/inquiries?q=nobody-by-this-name"))).toEqual([]);
  });

  it("matches phone numbers however they are typed", async () => {
    const a = await addQuote({ phone: "(770) 555-0100" });
    await addQuote({ phone: "404-555-0199" });
    for (const q of [
      "(770) 555-0100",
      "770.555.0100",
      "+1 770 555 0100",
      "17705550100",
      "770555",
      "555-0100",
    ])
      expect(ids(await getJson(`/api/owner/inquiries?q=${encodeURIComponent(q)}`)), q).toEqual([a]);
    // stored values are normalized, with the country code removed
    const row = raw().prepare("select phone_norm, email_norm from inquiries where id=?").all(a)[0];
    expect(row).toMatchObject({ phone_norm: "7705550100" });
    await addQuote({ phone: "+1 (678) 555-0123", email: "Mixed.Case@Example.COM" });
    const rows = raw().prepare("select phone_norm, email_norm from inquiries").all() as {
      phone_norm: string;
      email_norm: string;
    }[];
    expect(
      rows.some((r) => r.phone_norm === "6785550123" && r.email_norm === "mixed.case@example.com"),
    ).toBe(true);
  });

  it("treats % and _ and \\ as plain characters (LIKE escaping) and never as SQL", async () => {
    await addQuote({ firstName: "Anna" });
    await addQuote({ firstName: "100% Real", email: "pct@example.com" });
    await addQuote({ firstName: "Under_score", email: "us@example.com" });
    expect(
      (await getJson("/api/owner/inquiries?q=%25")).inquiries.map((i: { name: string }) => i.name),
    ).toEqual(["100% Real"]);
    expect(
      (await getJson("/api/owner/inquiries?q=_")).inquiries.map((i: { name: string }) => i.name),
    ).toEqual(["Under_score"]);
    expect((await getJson("/api/owner/inquiries?q=An_a")).total).toBe(0);
    expect((await getJson("/api/owner/inquiries?q=%5C")).total).toBe(0);
    const evil = await getJson(
      `/api/owner/inquiries?q=${encodeURIComponent("x'; DROP TABLE inquiries;--")}`,
    );
    expect(evil.total).toBe(0);
    expect((await getJson("/api/owner/inquiries?limit=100")).total).toBe(3); // table intact
  });

  it("searches ALL records, not just the 200 most recent, and paginates", async () => {
    const t0 = Date.UTC(2026, 0, 1);
    const stmts: string[] = [];
    for (let n = 0; n < 260; n++) {
      const at = new Date(t0 + n * 60_000).toISOString();
      stmts.push(
        `insert into inquiries (id, submission_id, kind, status, name, phone, email, location, details, owner_note, created_at, updated_at, phone_norm, email_norm, org_norm)
         values ('Q-BULK${String(n).padStart(4, "0")}','s${n}','quote','${n % 2 ? "new" : "closed"}','Bulk ${n}','(770) 555-${String(1000 + n)}','bulk${n}@example.com','GA','{}','','${at}','${at}','770555${1000 + n}','bulk${n}@example.com','')`,
      );
    }
    raw().exec(stmts.join(";\n"));
    const oldest = await getJson("/api/owner/inquiries?q=Q-BULK0000");
    expect(oldest.total).toBe(1); // oldest of 260: outside the newest 200
    const byPhone = await getJson(`/api/owner/inquiries?q=${encodeURIComponent("(770) 555-1000")}`);
    expect(ids(byPhone)).toEqual(["Q-BULK0000"]);

    const p1 = await getJson("/api/owner/inquiries?q=bulk&limit=100&offset=0");
    const p2 = await getJson("/api/owner/inquiries?q=bulk&limit=100&offset=100");
    const p3 = await getJson("/api/owner/inquiries?q=bulk&limit=100&offset=200");
    expect([p1.inquiries.length, p2.inquiries.length, p3.inquiries.length]).toEqual([100, 100, 60]);
    expect([p1.hasMore, p2.hasMore, p3.hasMore]).toEqual([true, true, false]);
    expect(p1.total).toBe(260);
    const all = [...ids(p1), ...ids(p2), ...ids(p3)];
    expect(new Set(all).size).toBe(260);
    expect(all[0]).toBe("Q-BULK0259"); // newest first
    expect(all.at(-1)).toBe("Q-BULK0000");
    // page size is capped
    expect((await getJson("/api/owner/inquiries?limit=5000")).inquiries.length).toBe(100);
    // the legacy un-paged list is unchanged (newest 200)
    expect((await getJson("/api/owner/inquiries")).inquiries.length).toBe(200);
  });

  it("combines search with the status chip and the type filter, with chip counts", async () => {
    const a = await addQuote({ firstName: "Sam" });
    const b = await addQuote({ firstName: "Sam" });
    await addPartner({ name: "Sam Partner" });
    raw().exec(`update inquiries set status='completed' where id='${b}'`);
    const r = await getJson("/api/owner/inquiries?q=sam&filter=new&kind=quote&limit=25");
    expect(ids(r)).toEqual([a]);
    expect(r.counts).toEqual({
      all: 2,
      new: 1,
      open: 1,
      "follow-up": 0,
      arranged: 0,
      completed: 1,
      closed: 0,
      finished: 1,
      dated: 0,
      due: 0,
    });
    const all = await getJson("/api/owner/inquiries?q=sam&limit=25");
    expect(all.total).toBe(3);
    expect(all.counts.all).toBe(3);
    expect((await getJson("/api/owner/inquiries?kind=partnership&limit=25")).total).toBe(1);
  });
});

describe("possible returning customer", () => {
  it("matches the same phone (any format) or email (any case), never a name alone", async () => {
    const cur = await addQuote({
      firstName: "Jordan",
      phone: "(770) 555-0142",
      email: "jordan@example.com",
    });
    const byPhone = await addQuote({
      firstName: "Someone",
      phone: "+1 770.555.0142",
      email: "other1@example.com",
    });
    const byEmail = await addQuote({
      firstName: "Else",
      phone: "(404) 555-0000",
      email: "JORDAN@Example.com",
    });
    const sameNameOnly = await addQuote({
      firstName: "Jordan",
      phone: "(678) 555-0001",
      email: "jordan2@example.com",
    });
    const h = await getJson(`/api/owner/inquiries/${cur}/history`);
    const got = Object.fromEntries(
      h.matches.map((m: { inquiry: { id: string }; matchedBy: string[] }) => [
        m.inquiry.id,
        m.matchedBy,
      ]),
    );
    expect(got[byPhone]).toEqual(["phone"]);
    expect(got[byEmail]).toEqual(["email"]);
    expect(got[sameNameOnly]).toBeUndefined();
    expect(got[cur]).toBeUndefined(); // not itself
    expect(h.matches).toHaveLength(2);
  });

  it("includes the owner's private note and completion details of the earlier inquiry", async () => {
    const old = await addQuote(
      { phone: "(770) 555-0142", email: "a@example.com" },
      "2026-01-01T00:00:00.000Z",
    );
    const cur = await addQuote({ phone: "(770) 555-0142", email: "b@example.com" });
    await api(`/api/owner/inquiries/${old}`, {
      method: "PATCH",
      body: JSON.stringify({
        status: "completed",
        note: "Prefers mornings",
        completion: { service: "Full detail", amount: 185 },
      }),
    });
    const h = await getJson(`/api/owner/inquiries/${cur}/history`);
    expect(h.matches[0].inquiry.note).toBe("Prefers mornings");
    expect(h.matches[0].inquiry.completion.amountCents).toBe(18500);
    expect(h.matches[0].inquiry.id).toBe(old);
  });

  it("matches partnerships by organization (case/space-insensitive) or contact, but not quotes by org", async () => {
    const a = await addPartner({
      org: "Sample Oaks Apartments",
      phone: "(404) 555-0111",
      email: "a@example.com",
    });
    const b = await addPartner({
      org: "  sample   OAKS apartments ",
      phone: "(404) 555-0222",
      email: "b@example.com",
      name: "Different Person",
    });
    const c = await addPartner({
      org: "Another Place",
      phone: "(404) 555-0111",
      email: "c@example.com",
    });
    const d = await addPartner({
      org: "Another Place",
      phone: "(404) 555-0333",
      email: "d@example.com",
    });
    const q = await addQuote({ phone: "(404) 555-0444", email: "q@example.com" });
    const h = await getJson(`/api/owner/inquiries/${a}/history`);
    const by = Object.fromEntries(
      h.matches.map((m: { inquiry: { id: string; kind: string }; matchedBy: string[] }) => [
        m.inquiry.id,
        m.matchedBy,
      ]),
    );
    expect(by[b]).toEqual(["organization"]);
    expect(by[c]).toEqual(["phone"]);
    expect(by[d]).toBeUndefined();
    expect(by[q]).toBeUndefined();
    // a quote never matches by the same-named organization
    const qh = await getJson(`/api/owner/inquiries/${q}/history`);
    expect(qh.matches).toEqual([]);
  });

  it("404s for an unknown or malformed reference", async () => {
    expect((await api("/api/owner/inquiries/Q-ZZZZZZZZ/history")).status).toBe(404);
    expect((await api("/api/owner/inquiries/nope/history")).status).toBe(404);
  });
});

describe("service completion details", () => {
  const patch = (id: string, body: unknown) =>
    api(`/api/owner/inquiries/${id}`, { method: "PATCH", body: JSON.stringify(body) });

  it("persists optional details and leaves the original request untouched", async () => {
    const id = await addQuote({ notes: "Customer said hi", service: "Interior Refresh" });
    const before = await getJson(`/api/owner/inquiries/${id}`);
    const r = await patch(id, {
      status: "completed",
      completion: {
        service: "Thorough Clean",
        amount: 185.5,
        completedOn: "2026-11-20",
        notes: "Extra pet hair",
      },
    });
    expect(r.status).toBe(200);
    const after = (await r.json()).inquiry;
    expect(after.completion).toEqual({
      service: "Thorough Clean",
      amountCents: 18550,
      completedOn: "2026-11-20",
      notes: "Extra pet hair",
    });
    const { completion: _c, status: _s, updatedAt: _u, ...restAfter } = after;
    const { completion: _c2, status: _s2, updatedAt: _u2, ...restBefore } = before.inquiry;
    expect(restAfter).toEqual(restBefore);
    expect(before.inquiry.completion).toBeNull();
    // reload from storage
    expect((await getJson(`/api/owner/inquiries/${id}`)).inquiry.completion.amountCents).toBe(
      18550,
    );
  });

  it("accepts partial details (all fields optional) and can clear them", async () => {
    const id = await addQuote();
    await patch(id, { status: "completed", completion: { amount: 1 } });
    expect((await patch(id, { completion: { amount: 0 } })).status).toBe(200);
    expect((await getJson(`/api/owner/inquiries/${id}`)).inquiry.completion).toEqual({
      service: "",
      amountCents: 0,
      completedOn: "",
      notes: "",
    });
    expect((await patch(id, { completion: null })).status).toBe(200);
    expect((await getJson(`/api/owner/inquiries/${id}`)).inquiry.completion).toBeNull();
    expect((await patch(id, { completion: {} })).status).toBe(200);
    expect((await getJson(`/api/owner/inquiries/${id}`)).inquiry.completion).toBeNull();
  });

  it.each([
    ["negative amount", { amount: -1 }],
    ["absurd amount", { amount: 1e9 }],
    ["too many decimals", { amount: 10.123 }],
    ["amount as text", { amount: "12" }],
    ["NaN-like", { amount: null, service: 5 }],
    ["impossible date", { completedOn: "2026-02-31" }],
    ["malformed date", { completedOn: "11/20/2026" }],
    ["future date", { completedOn: "2999-01-01" }],
    ["date before 2020", { completedOn: "2001-01-01" }],
    ["long service", { service: "x".repeat(121) }],
    ["control chars in service", { service: "a\nb" }],
    ["long notes", { notes: "x".repeat(1001) }],
    ["unknown field", { sneaky: true }],
  ])("rejects %s", async (_n, completion) => {
    const id = await addQuote();
    // Set directly: the app itself now asks for a price when it completes a job.
    raw().exec(`update inquiries set status='completed' where id='${id}'`);
    expect((await patch(id, { completion })).status).toBe(400);
    expect((await getJson(`/api/owner/inquiries/${id}`)).inquiry.completion).toBeNull();
  });

  it("only allows details on a Completed inquiry (now or in the same update)", async () => {
    const id = await addQuote();
    expect((await patch(id, { completion: { service: "x" } })).status).toBe(400);
    expect((await patch(id, { status: "contacted", completion: { service: "x" } })).status).toBe(
      400,
    );
    expect((await patch(id, { status: "completed", completion: { service: "x" } })).status).toBe(
      409, // no price
    );
    expect(
      (await patch(id, { status: "completed", completion: { service: "x", amount: 5 } })).status,
    ).toBe(200);
    expect((await patch("Q-ZZZZZZZZ", { completion: { service: "x" } })).status).toBe(404);
  });
});

describe("retention modes", () => {
  async function seedOld() {
    const old = await addQuote({}, "2000-01-01T00:00:00.000Z");
    const open = await addQuote({}, "2000-01-01T00:00:00.000Z");
    raw().exec(`update inquiries set status='closed' where id='${old}'`);
    raw().exec(
      `insert into sessions (token_hash, role, key_tag, created_at, expires_at) values ('dead','owner','t',1,2),('live','owner','t',1,9999999999)`,
    );
    raw().exec(
      `insert into rate_events (bucket, at) values ('b', 1), ('b', ${Math.floor(Date.now() / 1000)})`,
    );
    return { old, open };
  }
  const count = (t: string) =>
    (raw().prepare(`select count(*) n from ${t}`).all()[0] as { n: number }).n;

  it("days mode (default) is unchanged: old finished inquiries go, open ones stay", async () => {
    const { old, open } = await seedOld();
    await purgeExpired(env);
    const left = raw().prepare("select id from inquiries").all() as { id: string }[];
    expect(left.map((r) => r.id)).toEqual([open]);
    expect(left.some((r) => r.id === old)).toBe(false);
    expect(count("sessions")).toBe(1);
    expect(count("rate_events")).toBe(1);
  });
  it("an unrecognized RETENTION_MODE behaves like days", async () => {
    await seedOld();
    env.RETENTION_MODE = "forever-ish";
    await purgeExpired(env);
    expect(count("inquiries")).toBe(1);
  });
  it("indefinite mode keeps every inquiry but still purges sessions and rate-limit rows", async () => {
    await seedOld();
    env.RETENTION_MODE = "indefinite";
    await purgeExpired(env);
    expect(count("inquiries")).toBe(2);
    expect(count("sessions")).toBe(1);
    expect(count("rate_events")).toBe(1);
  });
  it("reports the policy to the owner app", async () => {
    expect((await getJson("/api/owner/me")).retention).toEqual({ mode: "days", days: 365 });
    env.RETENTION_MODE = "indefinite";
    expect((await getJson("/api/owner/me")).retention.mode).toBe("indefinite");
  });
});

describe("manual deletion", () => {
  it("requires origin and the manager header, deletes the record, and leaves a PII-free audit entry", async () => {
    const id = await addQuote({
      firstName: "Delete Me",
      phone: "(770) 555-0188",
      email: "gone@example.com",
    });
    const noHeader = await api(`/api/owner/inquiries/${id}`, {
      method: "DELETE",
      headers: { "x-requested-with": "" },
    });
    expect(noHeader.status).toBe(403);
    const badOrigin = await api(`/api/owner/inquiries/${id}`, {
      method: "DELETE",
      headers: { origin: "https://evil.example" },
    });
    expect(badOrigin.status).toBe(403);
    expect((await api(`/api/owner/inquiries/${id}`)).status).toBe(200); // still there
    expect((await api(`/api/owner/inquiries/${id}`, { method: "DELETE" })).status).toBe(200);
    expect((await api(`/api/owner/inquiries/${id}`)).status).toBe(404);
    expect((await api(`/api/owner/inquiries/${id}`, { method: "DELETE" })).status).toBe(404);
    const log = raw().prepare("select * from audit_log").all() as {
      action: string;
      ref: string;
      detail: string;
    }[];
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ action: "delete_inquiry", ref: id, detail: "quote/new" });
    expect(JSON.stringify(log)).not.toMatch(/Delete Me|555-0188|gone@example/);
  });
});

describe("CSV export", () => {
  it("is a protected, no-store attachment with a header row and no internal ids", async () => {
    const id = await addQuote({ firstName: "Sam", location: "Dallas, GA" });
    const res = await api("/api/owner/export.csv");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/^text\/csv/);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-disposition")).toMatch(
      /^attachment; filename="bobs-inquiries-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    const text = await res.text();
    expect(text).toContain('"Reference","Type","Status"');
    expect(text).toContain(`"${id}"`);
    expect(text).not.toMatch(/submission/i);
    const sub = raw().prepare("select submission_id s from inquiries").all()[0] as { s: string };
    expect(text).not.toContain(sub.s);
    const log = raw().prepare("select action, ref, detail from audit_log").all();
    expect(log).toEqual([{ action: "export_csv", ref: "", detail: "1 rows" }]);
  });

  it("neutralizes spreadsheet formulas and quotes cells correctly", async () => {
    const id = await addQuote({
      firstName: '=HYPERLINK("http://evil")',
      notes: 'line1\nline2, with "quotes"',
      location: "@SUM(A1)",
    });
    raw().exec(`update inquiries set owner_note='-2+3' where id='${id}'`);
    await api(`/api/owner/inquiries/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "completed", completion: { amount: 5 } }),
    });
    raw().exec(
      `update inquiries set completion_notes=char(9)||'TAB', completed_service=char(13)||'CR||' where id='${id}'`,
    );
    const text = await (await api("/api/owner/export.csv")).text();
    expect(text).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(text).toContain(`"'@SUM(A1)"`);
    expect(text).toContain(`"'-2+3"`);
    expect(text).toContain(`"'\tTAB"`);
    expect(text).toContain(`"'\rCR||"`);
    expect(text).toContain(`"line1\nline2, with ""quotes"""`);
    // no cell starts with a bare formula character
    expect(text).not.toMatch(/(^|,)"[=+\-@]/m);
  });

  it("exports more than one page of records", async () => {
    raw().exec(
      Array.from(
        { length: 1200 },
        (_, n) =>
          `insert into inquiries (id, submission_id, kind, status, name, phone, email, location, details, owner_note, created_at, updated_at) values ('Q-EXP${String(n).padStart(4, "0")}','e${n}','quote','new','N${n}','(770) 555-0100','e${n}@example.com','GA','{}','','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z')`,
      ).join(";\n"),
    );
    const text = await (await api("/api/owner/export.csv")).text();
    expect(text.trim().split("\r\n")).toHaveLength(1201);
  });

  it("refuses cross-site fetches", async () => {
    const res = await api("/api/owner/export.csv", { headers: { "sec-fetch-site": "cross-site" } });
    expect(res.status).toBe(403);
  });
});

describe("owner authorization", () => {
  const signedOut = (): Env => ({ DB: env.DB, ALLOWED_ORIGIN: ORIGIN, ENVIRONMENT: "local" });
  it("refuses unauthenticated callers on every new owner endpoint", async () => {
    const id = await addQuote();
    const e = signedOut();
    const calls: [string, RequestInit][] = [
      ["/api/owner/inquiries?q=a&limit=10", {}],
      [`/api/owner/inquiries/${id}/history`, {}],
      [`/api/owner/inquiries/${id}`, {}],
      ["/api/owner/export.csv", {}],
      [
        `/api/owner/inquiries/${id}`,
        { method: "PATCH", body: JSON.stringify({ status: "completed" }) },
      ],
      [`/api/owner/inquiries/${id}`, { method: "DELETE" }],
      ["/api/owner/me", {}],
    ];
    for (const [p, init] of calls) {
      const res = await api(p, init, e);
      expect(res.status, p).toBe(401);
      expect(await res.text()).not.toMatch(/example\.com|Customer/);
    }
    expect((await api(`/api/owner/inquiries/${id}`)).status).toBe(200); // not deleted
  });

  it("refuses a staging reviewer session (owner role required)", async () => {
    const secret = "s".repeat(40);
    const staging: Env = {
      DB: env.DB,
      ENVIRONMENT: "staging",
      AUTH_MODE: "session",
      ALLOWED_ORIGIN: "https://stage.example.workers.dev",
      SESSION_SECRET: secret,
      OWNER_KEY_HASH: await hmacHex(secret, "o".repeat(40)),
      REVIEWER_KEY_HASH: await hmacHex(secret, "r".repeat(40)),
      ASSETS: { fetch: async () => new Response("x") },
    };
    const stage = "https://stage.example.workers.dev";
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
    const id = await addQuote();
    for (const p of [
      "/api/owner/export.csv",
      "/api/owner/inquiries?q=a&limit=5",
      `/api/owner/inquiries/${id}/history`,
    ]) {
      const asReviewer = await stagingFetch(
        new Request(`${stage}${p}`, { headers: { cookie: reviewer } }),
        staging,
      );
      expect(asReviewer.status, p).toBe(401);
      const asOwner = await stagingFetch(
        new Request(`${stage}${p}`, { headers: { cookie: owner } }),
        staging,
      );
      expect(asOwner.status, p).toBe(200);
    }
  });
});

describe("migration 0003 on existing data", () => {
  it("preserves rows and backfills normalized columns", () => {
    const db = makeDb("0002");
    const r = (db as unknown as { raw: Raw }).raw;
    const ins = (id: string, kind: string, phone: string, email: string, details: string) =>
      `insert into inquiries (id, submission_id, kind, status, name, phone, email, location, details, owner_note, created_at, updated_at) values ('${id}','s-${id}','${kind}','completed','N','${phone}','${email}','GA','${details}','keep me','2026-01-01T00:00:00Z','2026-01-02T00:00:00Z')`;
    r.exec(ins("Q-OLD00001", "quote", "+1 (770) 555-0100", "  Mixed@Example.COM ", "{}"));
    r.exec(
      ins(
        "P-OLD00001",
        "partnership",
        "770.555.0101",
        "p@example.com",
        '{"org":" Sample   Oaks  Apartments "}',
      ),
    );
    r.exec(
      readFileSync(join(process.cwd(), "worker/migrations/0003_customer_history.sql"), "utf8"),
    );
    const rows = r
      .prepare(
        "select id, status, owner_note, phone_norm, email_norm, org_norm, completed_service from inquiries order by id",
      )
      .all();
    expect(rows).toEqual([
      {
        id: "P-OLD00001",
        status: "completed",
        owner_note: "keep me",
        phone_norm: "7705550101",
        email_norm: "p@example.com",
        org_norm: "sample oaks apartments",
        completed_service: null,
      },
      {
        id: "Q-OLD00001",
        status: "completed",
        owner_note: "keep me",
        phone_norm: "7705550100",
        email_norm: "mixed@example.com",
        org_norm: "",
        completed_service: null,
      },
    ]);
  });
});
