// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Final backend audit (docs/AUDIT-BACKEND.md): inquiry filters, customer history, deletion cascade,
 * owner/reviewer isolation over EVERY owner route, and invalid pricing configuration at runtime.
 * All people, phones and addresses are fictional.
 */
import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { handle } from "../src/index";
import { parseInquiry, storeInquiry } from "../src/inquiries";
import { _setPricingForTests } from "../src/pricing";
import { stagingFetch } from "../src/staging-entry";
import { hmacHex } from "../src/staging-auth";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";
import { matchesInquiryFilter } from "../../src/features/manager/types";
import { INQUIRY_FILTER_IDS } from "../../src/shared/settings";
import { inquiryMatches, isInquiryFilterId } from "../../src/shared/inquiry-filters";
import { buildPricingConfig } from "../../src/shared/pricing-content";
import { pricingVersionOf } from "../../src/shared/pricing";

const ORIGIN = "https://bobs.example";
const TODAY = "2026-12-07";
let NOW = new Date(`${TODAY}T15:00:00.000Z`);
let env: Env;
const raw = () => (env.DB as unknown as { raw: any }).raw;
const rows = (sql: string, ...a: unknown[]) =>
  raw()
    .prepare(sql)
    .all(...a) as any[];
const one = (sql: string, ...a: unknown[]) =>
  raw()
    .prepare(sql)
    .get(...a) as any;

const tfetch = (async (u: string | URL | Request) =>
  String(u).includes("turnstile")
    ? new Response(JSON.stringify({ success: true }))
    : new Response("", { status: 201 })) as typeof fetch;

beforeEach(() => {
  NOW = new Date(`${TODAY}T15:00:00.000Z`);
  _setPricingForTests(null);
  env = {
    DB: makeDb(),
    ALLOWED_ORIGIN: ORIGIN,
    ENVIRONMENT: "local",
    DEV_OWNER_EMAIL: "owner@example.com",
    SUBMISSIONS_ENABLED: "true",
    TURNSTILE_SECRET: "t",
  };
});

async function api(method: string, path: string, body?: unknown, e: Env = env) {
  const headers: Record<string, string> = { "cf-connecting-ip": "10.9.0.1" };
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
    { fetcher: tfetch, now: () => NOW },
  );
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* csv */
  }
  return { status: res.status, text, json, headers: res.headers };
}

let seq = 0;
async function addQuote(over: Record<string, unknown> = {}, when?: string) {
  const parsed = parseInquiry({
    kind: "quote",
    submissionId: crypto.randomUUID(),
    firstName: `Customer${seq++}`,
    phone: `(770) 555-${String(1000 + seq).slice(-4)}`,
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
  return id as string;
}

/* =============================================================================== (66) inquiry filters */

describe("inquiry filters: one definition for the list, the counts and Home", () => {
  const STATUSES = ["new", "contacted", "quoted", "agreed", "completed", "closed"] as const;
  const FOLLOW = ["2026-12-01", "2026-12-20", ""] as const; // due, dated-not-due, none
  const seeded: {
    id: string;
    kind: string;
    status: string;
    followUpDate: string;
    completedOn?: string;
  }[] = [];

  beforeEach(async () => {
    seeded.length = 0;
    let n = 0;
    for (const status of STATUSES)
      for (const fu of FOLLOW) {
        const id = await addQuote({}, `2026-11-${String(10 + n++).padStart(2, "0")}T12:00:00.000Z`);
        raw().exec(
          `update inquiries set status='${status}', follow_up_date=${fu ? `'${fu}'` : "NULL"} where id='${id}'`,
        );
        seeded.push({ id, kind: "quote", status, followUpDate: fu });
      }
    // "Next wash" reminders: a finished job with a date on or after it counts; an older date does not.
    for (const [status, completedOn] of [
      ["completed", "2026-11-15"],
      ["completed", "2026-12-05"],
      ["closed", "2026-11-15"],
    ] as const) {
      const id = await addQuote({}, `2026-11-${String(10 + n++).padStart(2, "0")}T12:00:00.000Z`);
      raw().exec(
        `update inquiries set status='${status}', follow_up_date='2026-12-01', completed_on='${completedOn}' where id='${id}'`,
      );
      seeded.push({ id, kind: "quote", status, followUpDate: "2026-12-01", completedOn });
    }
  });

  const expected = (f: (typeof INQUIRY_FILTER_IDS)[number]) =>
    seeded
      .filter((i) => inquiryMatches(i, f, TODAY))
      .map((i) => i.id)
      .sort();

  it("every filter returns exactly its records, across every page, and its count equals the list total", async () => {
    for (const f of INQUIRY_FILTER_IDS) {
      const got: string[] = [];
      let total = -1;
      let counts: any;
      for (let off = 0; off < 100; off += 4) {
        const r = await api(
          "GET",
          `/api/owner/inquiries?filter=${f}&limit=4&offset=${off}&today=${TODAY}`,
        );
        expect(r.status, f).toBe(200);
        got.push(...r.json.inquiries.map((i: any) => i.id));
        total = r.json.total;
        counts = r.json.counts;
        if (!r.json.hasMore) break;
      }
      expect(new Set(got).size, `${f}: no record on two pages`).toBe(got.length);
      expect([...got].sort(), f).toEqual(expected(f));
      expect(total, f).toBe(expected(f).length);
      // the chip count for the same filter (where there is one) is the list total
      if (f !== "all" && f in counts) expect(counts[f], f).toBe(total);
      if (f === "all") expect(counts.all).toBe(seeded.length);
    }
  });

  it("the non-paged list answers the same filter the same way (never 'everything' for dated/due)", async () => {
    for (const f of INQUIRY_FILTER_IDS) {
      const r = await api("GET", `/api/owner/inquiries?filter=${f}&today=${TODAY}`);
      expect(r.status, f).toBe(200);
      expect(r.json.inquiries.map((i: any) => i.id).sort(), f).toEqual(expected(f));
    }
  });

  it("Home counts (summary) equal the list counts", async () => {
    const s = (await api("GET", "/api/owner/summary")).json;
    const c = (await api("GET", `/api/owner/inquiries?limit=1&today=${TODAY}`)).json.counts;
    expect(s.new).toBe(c.new);
    expect(s.followUp).toBe(c["follow-up"]);
    expect(s.arranged).toBe(c.arranged);
    expect(s.completed).toBe(c.completed);
    expect(s.finished).toBe(c.finished);
    expect(s.total).toBe(c.all);
    expect(c.due).toBe(expected("due").length);
  });

  it("an unsupported filter, type or source is a 400 on both list shapes, never everything", async () => {
    for (const bad of [
      "bogus",
      "",
      "ALL",
      "New",
      "__proto__",
      "constructor",
      "toString",
      "new,closed",
      "due ",
    ]) {
      for (const suffix of ["", "&limit=5"]) {
        const r = await api(
          "GET",
          `/api/owner/inquiries?filter=${encodeURIComponent(bad)}${suffix}`,
        );
        expect(r.status, `filter="${bad}"${suffix}`).toBe(400);
        expect(r.json.error.code).toBe("invalid_filter");
        expect(r.json.inquiries).toBeUndefined();
      }
    }
    expect((await api("GET", "/api/owner/inquiries?kind=bogus&limit=5")).status).toBe(400);
    expect((await api("GET", "/api/owner/inquiries?origin=bogus&limit=5")).status).toBe(400);
    for (const ok of [
      "kind=all",
      "origin=all",
      "kind=quote",
      "kind=partnership",
      "origin=manual",
      "origin=website",
    ])
      expect((await api("GET", `/api/owner/inquiries?${ok}&limit=5`)).status, ok).toBe(200);
  });

  it("the Manager's own (demo/offline) filter logic means the same as the Worker's", () => {
    for (const status of STATUSES)
      for (const followUpDate of ["", "2026-12-01", "2026-12-07", "2026-12-20"])
        for (const kind of ["quote", "partnership"])
          for (const f of INQUIRY_FILTER_IDS)
            expect(
              matchesInquiryFilter({ status, kind, followUpDate }, f as any, TODAY),
              `${kind}/${status}/${followUpDate || "-"}/${f}`,
            ).toBe(inquiryMatches({ status, kind, followUpDate }, f, TODAY));
    expect(isInquiryFilterId("due")).toBe(true);
    expect(isInquiryFilterId("constructor")).toBe(false);
  });
});

/* ============================================================================ (64) customer history */

describe("customer history: quote -> manual add -> return, with optional email", () => {
  const manual = (over: Record<string, unknown> = {}) => ({
    kind: "quote",
    submissionId: crypto.randomUUID(),
    name: "Riley Fictional",
    phone: "770-555-0188",
    ...over,
  });

  it("a manual customer without an email stores no placeholder anywhere (record, search, history, CSV)", async () => {
    const r = await api("POST", "/api/owner/inquiries", manual());
    expect(r.status).toBe(201);
    const id = r.json.inquiry.id as string;
    expect(r.json.inquiry.email).toBe("");
    expect(one("select email, email_norm from inquiries where id=?", id)).toEqual({
      email: "",
      email_norm: "",
    });
    // a second contact-less record never matches the first through the empty email
    const other = await api(
      "POST",
      "/api/owner/inquiries",
      manual({ name: "Sam Other", phone: "404-555-0111" }),
    );
    expect(
      (await api("GET", `/api/owner/inquiries/${other.json.inquiry.id}/history`)).json.matches,
    ).toEqual([]);
    // a record with neither phone nor email has no history at all (and never matches by name)
    const bare = await api(
      "POST",
      "/api/owner/inquiries",
      manual({ name: "Riley Fictional", phone: "" }),
    );
    expect(bare.status).toBe(201);
    expect(
      (await api("GET", `/api/owner/inquiries/${bare.json.inquiry.id}/history`)).json.matches,
    ).toEqual([]);
    const csv = (await api("GET", "/api/owner/export.csv")).text;
    for (const placeholder of [
      "no-email",
      "noemail",
      "none@",
      "n/a",
      "unknown@",
      "null",
      "undefined",
      "example.invalid",
    ])
      expect(csv.toLowerCase(), placeholder).not.toContain(placeholder);
    // an empty search term fragment of an email never selects the contact-less rows
    expect((await api("GET", "/api/owner/inquiries?q=%40&limit=10")).json.total).toBe(0);
  });

  it("matches a returning customer by normalized phone (any format) or email, never by name alone", async () => {
    const first = (await api("POST", "/api/owner/inquiries", manual())).json.inquiry.id as string;
    const web = await addQuote({
      firstName: "Riley",
      phone: "(770) 555-0188",
      email: undefined,
      contactPreference: "text",
    });
    const hist = (await api("GET", `/api/owner/inquiries/${web}/history`)).json.matches;
    expect(hist.map((h: any) => h.inquiry.id)).toEqual([first]);
    expect(hist[0].matchedBy).toEqual(["phone"]);
    // same NAME, different phone and no email: NOT the same customer
    const namesake = await addQuote({
      firstName: "Riley",
      phone: "(678) 555-0199",
      email: undefined,
      contactPreference: "text",
    });
    expect((await api("GET", `/api/owner/inquiries/${namesake}/history`)).json.matches).toEqual([]);
    // every typed form of the phone finds the record
    for (const q of ["770-555-0188", "(770) 555-0188", "+1 770 555 0188", "7705550188", "555-0188"])
      expect(
        (
          await api("GET", `/api/owner/inquiries?q=${encodeURIComponent(q)}&limit=10`)
        ).json.inquiries.map((i: any) => i.id),
        q,
      ).toContain(first);
  });

  it("agreed/estimated amounts are never revenue; only the actual completion amount is exported", async () => {
    const id = await addQuote();
    raw().exec(
      `update inquiries set pricing_snapshot='{"version":1,"serviceId":"x","serviceName":"Detail","vehicle":"suv","totalCents":45000}' where id='${id}'`,
    );
    const csvFor = async () => (await api("GET", "/api/owner/export.csv")).text;
    const amountCol = (csv: string) => {
      const [head, line] = csv
        .replace(/^\uFEFF/, "")
        .trim()
        .split("\r\n");
      const h = head!.split('","').map((x) => x.replace(/"/g, ""));
      const cells = line!.split('","').map((x) => x.replace(/"/g, ""));
      return cells[h.indexOf("Amount charged (USD)")];
    };
    expect(amountCol(await csvFor())).toBe(""); // estimate only
    for (const status of ["quoted", "agreed"]) {
      raw().exec(`update inquiries set status='${status}' where id='${id}'`);
      expect(amountCol(await csvFor()), status).toBe(""); // quoted/agreed: still not revenue
    }
    raw().exec(`update inquiries set status='completed' where id='${id}'`);
    expect(amountCol(await csvFor())).toBe(""); // completed without an amount: unknown, not the estimate
    const done = await api("PATCH", `/api/owner/inquiries/${id}`, {
      completion: { service: "Full detail", amount: 123.45, completedOn: "2026-12-01", notes: "" },
    });
    expect(done.status).toBe(200);
    expect(amountCol(await csvFor())).toBe("123.45");
  });

  it("the CSV neutralizes formulas in every text field and keeps the owner's notes private to the export", async () => {
    const r = await api(
      "POST",
      "/api/owner/inquiries",
      manual({ name: '=HYPERLINK("http://x")', note: "+1+1", location: "@SUM(A1)" }),
    );
    expect(r.status).toBe(201);
    const csv = (await api("GET", "/api/owner/export.csv")).text;
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(csv).toContain(`"'+1+1"`);
    expect(csv).toContain(`"'@SUM(A1)"`);
    expect(csv).not.toMatch(/(^|,)"[=+@]/m);
  });
});

/* ============================================================================== deletion cascade */

describe("deleting an inquiry: exactly what is removed and what is kept", () => {
  const seed = async () => {
    const partnerId = (
      await api("POST", "/api/owner/inquiries", {
        kind: "partnership",
        submissionId: crypto.randomUUID(),
        name: "Pat Manager",
        org: "Maple Court Apartments",
        phone: "770-555-0100",
      })
    ).json.inquiry.id as string;
    const returning = await addQuote(
      { phone: "(770) 555-0150", email: "ret@example.com" },
      "2026-01-01T00:00:00.000Z",
    );
    const again = await addQuote(
      { phone: "(770) 555-0150", email: "ret@example.com" },
      "2026-02-01T00:00:00.000Z",
    );
    const referred = await addQuote({}, "2026-03-01T00:00:00.000Z");
    raw().exec(
      `update inquiries set partner_id='${partnerId}', updated_at=updated_at where id='${referred}'`,
    );
    raw().exec(
      `insert into quotes (inquiry_id, created_at, updated_at) values ('${returning}','2026-01-01','2026-01-01')`,
    );
    raw().exec(
      `insert into appointments (id, kind, status, inquiry_id, start_at, end_at, local_date, public_ref, created_at, updated_at)
       values ('A-DELETE01','private','completed','${returning}','2026-01-05T15:00:00.000Z','2026-01-05T16:00:00.000Z','2026-01-05','BMD-DEL01','2026-01-05','2026-01-05'),
              ('A-KEEPKEEP','private','confirmed','${again}','2027-01-05T15:00:00.000Z','2027-01-05T16:00:00.000Z','2027-01-05','BMD-KEEP1','2026-01-05','2026-01-05')`,
    );
    raw().exec(
      `insert into notification_log (inquiry_id, channel, outcome, at) values ('${returning}','push','sent','2026-01-01')`,
    );
    return { partnerId, returning, again, referred };
  };

  it("removes the record, its appointments, quote draft and notification rows; keeps the customer's OTHER records", async () => {
    const { returning, again, referred } = await seed();
    expect((await api("DELETE", `/api/owner/inquiries/${returning}`)).status).toBe(200);
    expect(one("select count(*) n from inquiries where id=?", returning).n).toBe(0);
    expect(one("select count(*) n from appointments where inquiry_id=?", returning).n).toBe(0);
    expect(one("select count(*) n from quotes where inquiry_id=?", returning).n).toBe(0);
    expect(one("select count(*) n from notification_log where inquiry_id=?", returning).n).toBe(0);
    // kept: the same customer's later record and its appointment; an unrelated referred customer
    expect(one("select count(*) n from inquiries where id in (?,?)", again, referred).n).toBe(2);
    expect(one("select count(*) n from appointments where id='A-KEEPKEEP'").n).toBe(1);
    expect((await api("GET", `/api/owner/inquiries/${again}/history`)).json.matches).toEqual([]);
    // the audit row carries a reference and kind/status only
    const a = one("select * from audit_log where action='delete_inquiry'");
    expect(a.ref).toBe(returning);
    expect(a.detail).toMatch(/^quote\/\w+$/);
    expect(JSON.stringify(a)).not.toMatch(/Customer|555|example\.com/);
  });

  it("deleting a partnership keeps the customers it referred (link cleared) and removes its visits", async () => {
    const { partnerId, referred } = await seed();
    expect((await api("DELETE", `/api/owner/inquiries/${partnerId}`)).status).toBe(200);
    expect(one("select partner_id p from inquiries where id=?", referred).p).toBeNull();
    expect(one("select count(*) n from inquiries where id=?", referred).n).toBe(1);
  });

  it("is all-or-nothing: a failure part-way leaves the record AND its appointments untouched", async () => {
    const { returning } = await seed();
    raw().exec(
      "create trigger boom before delete on inquiries begin select raise(abort,'boom'); end",
    );
    const r = await api("DELETE", `/api/owner/inquiries/${returning}`);
    expect(r.status).toBe(500);
    expect(r.text).not.toContain("boom");
    expect(one("select count(*) n from inquiries where id=?", returning).n).toBe(1);
    expect(one("select count(*) n from appointments where inquiry_id=?", returning).n).toBe(1);
    expect(one("select count(*) n from quotes where inquiry_id=?", returning).n).toBe(1);
    expect(one("select count(*) n from notification_log where inquiry_id=?", returning).n).toBe(1);
    expect(one("select count(*) n from audit_log where action='delete_inquiry'").n).toBe(0);
  });
});

/* =============================================================== (71) owner / reviewer isolation */

describe("every /api/owner route is closed to the staging reviewer and to anonymous callers", () => {
  const S = "https://stage.example.workers.dev";
  const SECRET = "s".repeat(40);
  const OWNER_KEY = "o".repeat(40);
  const REVIEWER_KEY = "r".repeat(40);
  let senv: Env;
  beforeEach(async () => {
    senv = {
      DB: env.DB,
      ENVIRONMENT: "staging",
      AUTH_MODE: "session",
      ALLOWED_ORIGIN: S,
      SUBMISSIONS_ENABLED: "true",
      TURNSTILE_SECRET: "t",
      RATE_SALT: "salt",
      SESSION_SECRET: SECRET,
      OWNER_KEY_HASH: await hmacHex(SECRET, OWNER_KEY),
      REVIEWER_KEY_HASH: await hmacHex(SECRET, REVIEWER_KEY),
      ASSETS: { fetch: async () => new Response("<html></html>") },
    };
  });
  const login = async (key: string) => {
    const r = await stagingFetch(
      new Request(`${S}/staging/login`, {
        method: "POST",
        headers: {
          origin: S,
          "content-type": "application/x-www-form-urlencoded",
          "cf-connecting-ip": "9.9.9.9",
        },
        body: new URLSearchParams({ password: key, next: "/" }),
      }),
      senv,
      { fetcher: tfetch },
    );
    return (r.headers.get("set-cookie") ?? "").split(";")[0]!;
  };

  const Q = "Q-AAAAAAAA";
  const A = "A-AAAAAAAA";
  const V = "V-AAAAAAAA";
  const PM = "PM-AAAAAAAA";
  /** Every owner route in the Worker (method, path). A new route must be added here (checked below). */
  const ROUTES: [string, string][] = [
    ["GET", "/api/owner/me"],
    ["GET", "/api/owner/nudges"],
    ["POST", "/api/owner/nudges"],
    ["DELETE", `/api/owner/nudges/${Q}`],
    ["GET", `/api/owner/referrals/${Q}`],
    ["PUT", `/api/owner/referrals/${Q}`],
    ["GET", `/api/owner/receipts/${Q}`],
    ["PUT", `/api/owner/receipts/${Q}`],
    ["DELETE", `/api/owner/receipts/${Q}`],
    ["GET", "/api/owner/toolkit"],
    ["GET", "/api/owner/health"],
    ["GET", "/api/owner/settings"],
    ["PUT", "/api/owner/settings"],
    ["GET", "/api/owner/export.csv"],
    ["GET", "/api/owner/summary"],
    ["GET", "/api/owner/inquiries"],
    ["GET", "/api/owner/inquiries?q=a&limit=5"],
    ["POST", "/api/owner/inquiries"],
    ["GET", `/api/owner/inquiries/${Q}`],
    ["PATCH", `/api/owner/inquiries/${Q}`],
    ["DELETE", `/api/owner/inquiries/${Q}`],
    ["GET", `/api/owner/inquiries/${Q}/history`],
    ["GET", `/api/owner/inquiries/${PM}/partner`],
    ["POST", `/api/owner/inquiries/${PM}/link-code`],
    ["DELETE", `/api/owner/inquiries/${PM}/link-code`],
    ["GET", `/api/owner/inquiries/${Q}/quote`],
    ["PUT", `/api/owner/inquiries/${Q}/quote`],
    ["POST", `/api/owner/inquiries/${Q}/quote/communicate`],
    ["GET", "/api/owner/push/config"],
    ["POST", "/api/owner/push/test"],
    ["GET", "/api/owner/start-address"],
    ["PUT", "/api/owner/start-address"],
    ["POST", "/api/owner/travel-miles"],
    ["POST", "/api/owner/push/subscription"],
    ["DELETE", "/api/owner/push/subscription"],
    ["GET", "/api/owner/schedule"],
    ["POST", "/api/owner/appointments"],
    ["PATCH", `/api/owner/appointments/${A}`],
    ["POST", `/api/owner/appointments/${A}/cancel`],
    ["POST", `/api/owner/appointments/${A}/complete`],
    ["POST", `/api/owner/appointments/${A}/move`],
    ["POST", "/api/owner/blocks"],
    ["GET", "/api/owner/visits"],
    ["POST", "/api/owner/visits"],
    ["POST", "/api/owner/visits/preview"],
    ["GET", `/api/owner/visits/${V}`],
    ["PATCH", `/api/owner/visits/${V}`],
    ["POST", `/api/owner/visits/${V}/confirm`],
    ["POST", `/api/owner/visits/${V}/close`],
    ["POST", `/api/owner/visits/${V}/cancel`],
    ["POST", `/api/owner/visits/${V}/reservations`],
    ["GET", `/api/owner/partners/${PM}/community`],
    ["PUT", `/api/owner/partners/${PM}/community`],
    ["POST", `/api/owner/partners/${PM}/community/activate`],
    ["GET", "/api/owner/community-service"],
    ["PUT", "/api/owner/community-service"],
    ["GET", "/api/owner/members/Q-AAAAAAAA"],
    ["PUT", "/api/owner/members/Q-AAAAAAAA"],
    ["DELETE", "/api/owner/members/Q-AAAAAAAA"],
    ["GET", "/api/owner/opportunities"],
    ["GET", "/api/owner/opportunities/summary"],
    ["POST", "/api/owner/opportunities/action"],
    ["GET", "/api/owner/opportunities/restriction?inquiryId=Q-AAAAAAAA"],
    ["POST", "/api/owner/opportunities/restriction"],
    ["GET", "/api/owner/opportunities/settings"],
    ["PUT", "/api/owner/opportunities/settings"],
    ["GET", "/api/owner/not-a-route"],
    ["POST", "/api/owner"],
  ];

  const call = (method: string, path: string, cookie?: string) =>
    stagingFetch(
      new Request(`${S}${path}`, {
        method,
        headers: {
          "cf-connecting-ip": "8.8.8.8",
          ...(cookie ? { cookie } : {}),
          ...(method !== "GET"
            ? { origin: S, "x-requested-with": "manager", "content-type": "application/json" }
            : {}),
        },
        ...(method !== "GET" && method !== "DELETE" ? { body: "{}" } : {}),
      }),
      senv,
      { fetcher: tfetch },
    );

  it("anonymous and reviewer get 401 on every route (with valid CSRF headers), and no customer data", async () => {
    await addQuote({ firstName: "Zelda" });
    const reviewer = await login(REVIEWER_KEY);
    expect(reviewer).toMatch(/^__Host-bobs_session=/);
    for (const [m, p] of ROUTES) {
      for (const cookie of [undefined, reviewer]) {
        const r = await call(m, p, cookie);
        const body = await r.text();
        expect(r.status, `${cookie ? "reviewer" : "anonymous"} ${m} ${p}`).toBe(401);
        expect(body).not.toMatch(/Zelda|example\.com|555/);
      }
    }
    expect(one("select count(*) n from audit_log").n).toBe(0); // nothing was written by the refused calls
  });

  it("the owner can reach them (sanity: the 401s above are about the role, not the routes)", async () => {
    const owner = await login(OWNER_KEY);
    for (const [m, p] of ROUTES.filter(([m]) => m === "GET")) {
      const r = await call(m, p, owner);
      expect(r.status, p).not.toBe(401);
    }
  });

  it("the list covers every owner route literal in the Worker source", () => {
    const covered = new Set(
      ROUTES.map(([, p]) => p.split("?")[0]!.split("/").slice(0, 4).join("/")),
    );
    const found = new Set<string>();
    for (const f of readdirSync("worker/src").filter((x) => x.endsWith(".ts")))
      for (const m of readFileSync(`worker/src/${f}`, "utf8").matchAll(/\/api\/owner\/([a-z.-]+)/g))
        found.add(`/api/owner/${m[1]}`);
    for (const seg of found)
      expect(covered, `route ${seg} is not in the isolation list`).toContain(seg);
  });

  it("the Worker never serves owner routes through the public /api/public prefix", async () => {
    const r = await call("GET", "/api/public/../owner/summary", await login(REVIEWER_KEY));
    expect([401, 404]).toContain(r.status);
  });
});

/* ================================================================== (34) invalid pricing configuration */

describe("an invalid pricing configuration fails closed at runtime", () => {
  const svc = (over: Record<string, unknown>) => ({
    id: "svc-aaaaaaaaaaaa",
    name: "Interior refresh",
    visible: true,
    prices: { samePrice: "100" },
    ...over,
  });
  const build = (services: unknown[], extras: unknown[], travel: unknown) =>
    buildPricingConfig({
      services: { services },
      extras: { extras },
      travel,
      showPrices: true,
      sample: false,
    });

  it("bad amounts, duplicate ids, overlapping ZIPs and unknown references never throw and never become $0", () => {
    const { config, issues } = build(
      [
        svc({
          prices: {
            samePrice: "100",
            suv: { amount: "-5" },
            truck: { amount: "NaN" },
            car: { amount: "9999999999" },
          },
        }),
        svc({ name: "Copy with the same id" }),
        svc({ id: "svc-bbbbbbbbbbbb", name: "Other", prices: { samePrice: "1e3" } }),
      ],
      [
        { id: "e1", name: "Wax", active: true, amount: "-1", appliesTo: ["ghost"], includedIn: [] },
        { id: "e1", name: "Duplicate", active: true, amount: "10", appliesTo: [], includedIn: [] },
        {
          id: "e2",
          name: "Huge",
          active: true,
          amount: "1000000000",
          appliesTo: [],
          includedIn: [],
        },
      ],
      {
        policy: "zip",
        zones: [
          { name: "A", zips: ["30132", "30157"], amount: "20" },
          { name: "B", zips: ["30157"], amount: "30" },
        ],
      },
    );
    expect(config.services.map((s) => s.id)).toEqual(["svc-aaaaaaaaaaaa", "svc-bbbbbbbbbbbb"]);
    const a = config.services[0]!;
    expect(a.prices.suv).toEqual({ status: "unpriced" });
    expect(a.prices.truck).toEqual({ status: "unpriced" });
    expect(a.prices.car).toEqual({ status: "unpriced" });
    expect(a.prices["large-suv"]).toEqual({ status: "priced", cents: 10000 });
    expect(config.services[1]!.prices.car).toEqual({ status: "unpriced" });
    expect(config.extras.map((e) => e.id)).toEqual(["e1", "e2"]);
    expect(config.extras.every((e) => e.cents === null)).toBe(true);
    expect(config.travel).toEqual({ kind: "confirm" }); // an invalid ZIP table never guesses
    expect(issues.length).toBeGreaterThanOrEqual(7);
  });

  it("the Worker still accepts a quote against it: travel and unknown prices are 'to confirm', total not claimed", async () => {
    const { config } = build([svc({ prices: { samePrice: "100", suv: { amount: "oops" } } })], [], {
      policy: "zip",
      zones: [
        { name: "A", zips: ["30132"], amount: "20" },
        { name: "B", zips: ["30132"], amount: "30" },
      ],
    });
    _setPricingForTests(config);
    const version = pricingVersionOf(config);
    const body = (vehicle: string) => ({
      turnstileToken: "tok",
      inquiry: {
        kind: "quote",
        submissionId: crypto.randomUUID(),
        firstName: "Sam",
        phone: "(770) 555-0100",
        email: "sam@example.com",
        vehicle,
        concern: "pet-hair",
        location: "Dallas, GA",
        serviceId: "svc-aaaaaaaaaaaa",
        extras: [],
        zip: "30132",
        pricingVersion: version,
      },
    });
    const send = (vehicle: string) =>
      handle(
        new Request(`${ORIGIN}/api/inquiries`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: ORIGIN,
            "cf-connecting-ip": "10.8.0.1",
          },
          body: JSON.stringify(body(vehicle)),
        }),
        { ...env, RATE_SALT: "x" } as Env,
        { fetcher: tfetch },
      );
    // a vehicle with an invalid price: the service cannot be priced for it, so the request is refused (400), not charged 0
    const bad = await send("suv");
    expect(bad.status).toBe(400); // invalid_input (serviceId): "needs a price" for this vehicle, nothing stored
    // a vehicle with a valid price: stored; travel is to-confirm (conflicting zones), the total is not complete
    const ok = await send("car");
    expect(ok.status).toBe(201);
    const snap = JSON.parse(one("select pricing_snapshot s from inquiries").s);
    expect(snap.travel.status).toBe("to-confirm");
    expect(snap.travel.cents).toBeNull();
    expect(snap.complete).toBe(false);
    expect(snap.totalCents).toBeNull();
    expect(snap.serviceCents).toBe(10000); // the service's own price is still shown; only the unknown part is open
  });
});

/* ================================================================== (65) scheduling integrity (additions) */

describe("scheduling: interval math across the clock changes, and idempotency keys", () => {
  const priv = (over: Record<string, unknown> = {}) => ({
    newCustomer: { name: "Pat Private", phone: "(770) 555-3001" },
    localDate: "2026-11-01",
    startTime: "00:30",
    durationMin: 180,
    vehicle: "Ford F-150",
    service: "Full detail",
    idempotencyKey: `idem-${Math.random().toString(36).slice(2, 12)}`,
    ...over,
  });
  const other = (n: number) => ({ name: `Cust ${n}`, phone: `(770) 555-30${10 + n}` });

  it("fall back (2026-11-01): a 3h job across the repeated hour ends 02:30 EST; adjacent is allowed, overlap is refused", async () => {
    NOW = new Date("2026-10-20T12:00:00.000Z");
    const a = await api("POST", "/api/owner/appointments", priv());
    expect(a.status).toBe(201);
    expect(a.json.appointment.startAt).toBe("2026-11-01T04:30:00.000Z"); // 00:30 EDT
    expect(a.json.appointment.endAt).toBe("2026-11-01T07:30:00.000Z"); // 02:30 EST (3 real hours later)
    const adjacent = await api(
      "POST",
      "/api/owner/appointments",
      priv({ startTime: "02:30", durationMin: 60, newCustomer: other(1) }),
    );
    expect(adjacent.status).toBe(201);
    const overlap = await api(
      "POST",
      "/api/owner/appointments",
      priv({ startTime: "02:00", durationMin: 30, newCustomer: other(2) }),
    );
    expect(overlap.status).toBe(409);
    // a wall-clock time inside the repeated hour is ambiguous and is refused rather than guessed
    const amb = await api(
      "POST",
      "/api/owner/appointments",
      priv({ startTime: "01:30", newCustomer: other(3) }),
    );
    expect(amb.status).toBe(422);
    expect(one("select count(*) n from appointments").n).toBe(2);
  });

  it("spring forward (2027-03-14): 01:00 + 60 min ends at 03:00 EDT; adjacent allowed; 02:00 and 02:30 do not exist", async () => {
    NOW = new Date("2027-03-01T12:00:00.000Z");
    const day = { localDate: "2027-03-14" };
    const a = await api(
      "POST",
      "/api/owner/appointments",
      priv({ ...day, startTime: "01:00", durationMin: 60 }),
    );
    expect(a.status).toBe(201);
    expect(a.json.appointment.endAt).toBe("2027-03-14T07:00:00.000Z"); // 03:00 EDT
    expect(
      (
        await api(
          "POST",
          "/api/owner/appointments",
          priv({ ...day, startTime: "03:00", durationMin: 60, newCustomer: other(4) }),
        )
      ).status,
    ).toBe(201);
    for (const t of ["02:00", "02:30"]) {
      const r = await api(
        "POST",
        "/api/owner/appointments",
        priv({ ...day, startTime: t, newCustomer: other(5) }),
      );
      expect(r.status, t).toBe(422);
      expect(r.json.message).toMatch(/does not exist/);
    }
    expect(one("select count(*) n from appointments").n).toBe(2);
  });

  it("an idempotency key reused for a DIFFERENT appointment is a conflict, never a silent replay; the same body replays", async () => {
    NOW = new Date("2026-10-20T12:00:00.000Z");
    const body = priv({ localDate: "2026-11-10", startTime: "10:00", durationMin: 60 });
    const first = await api("POST", "/api/owner/appointments", body);
    expect(first.status).toBe(201);
    const replay = await api("POST", "/api/owner/appointments", body);
    expect(replay.json.appointment.id).toBe(first.json.appointment.id);
    const different = await api("POST", "/api/owner/appointments", { ...body, startTime: "14:00" });
    expect(different.status).toBe(409);
    expect(different.json.code).toBe("conflict");
    expect(one("select count(*) n from appointments").n).toBe(1);
    // blocked time: same rule
    const blk = {
      localDate: "2026-11-11",
      startTime: "09:00",
      endTime: "10:00",
      idempotencyKey: "blk-key-12345",
    };
    expect((await api("POST", "/api/owner/blocks", blk)).status).toBe(201);
    expect((await api("POST", "/api/owner/blocks", blk)).status).toBe(201);
    expect(
      (await api("POST", "/api/owner/blocks", { ...blk, startTime: "12:00", endTime: "13:00" }))
        .status,
    ).toBe(409);
    expect(one("select count(*) n from appointments where kind='block'").n).toBe(1);
  });
});

/* ========================================================================== (71) rate limiting fails closed */

describe("rate limiting never silently turns off on a hosted Worker", () => {
  const post = (e: Env) =>
    handle(
      new Request(`${ORIGIN}/api/inquiries`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          "cf-connecting-ip": "10.7.0.1",
        },
        body: JSON.stringify({
          turnstileToken: "tok",
          inquiry: {
            kind: "quote",
            submissionId: crypto.randomUUID(),
            firstName: "Sam",
            phone: "(770) 555-0100",
            email: "sam@example.com",
            vehicle: "suv",
            concern: "pet-hair",
            location: "Dallas, GA",
          },
        }),
      }),
      e,
      { fetcher: tfetch },
    );
  it("production/staging without the binding AND without RATE_SALT refuse (429) instead of running unthrottled", async () => {
    for (const environment of ["production", "staging"]) {
      const r = await post({
        ...env,
        ENVIRONMENT: environment,
        DEV_OWNER_EMAIL: undefined as never,
      });
      expect(r.status, environment).toBe(429);
    }
  });
  it("with the salt (or a local run) it works as before", async () => {
    expect((await post({ ...env, ENVIRONMENT: "production", RATE_SALT: "salt" })).status).toBe(201);
    expect((await post(env)).status).toBe(201);
  });
});
