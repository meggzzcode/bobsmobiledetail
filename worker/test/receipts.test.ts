// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { handle } from "../src/index";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

// All data below is fictional.
const ORIGIN = "https://bobs.example";
let now: Date;
let env: Env;
let ip = 0;
const raw = () => (env.DB as any).raw;
const fetcher = (async (u: string | URL | Request) =>
  String(u).includes("turnstile")
    ? new Response(JSON.stringify({ success: true }))
    : new Response("", { status: 201 })) as typeof fetch;

beforeEach(() => {
  now = new Date("2026-12-15T15:00:00.000Z");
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
    { fetcher, now: () => now },
  );
  const text = await res.text();
  return { status: res.status, text, json: JSON.parse(text) as any };
}

/** A customer record made directly, so each test says exactly what it needs. */
function customer(
  id: string,
  name: string,
  phone: string,
  completedOn: string | null,
  cents = 9000,
) {
  raw()
    .prepare(
      `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, phone_norm, email, location, details,
         created_at, updated_at, completed_on, completed_service, completed_amount_cents)
       VALUES (?, ?, 'quote', ?, ?, ?, ?, 'x@example.com', '12 Sample Way', '{"vehicle":"suv"}', ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      `sub-${id}`,
      completedOn ? "completed" : "new",
      name,
      phone,
      phone.replace(/\D/g, ""),
      "2026-09-01T00:00:00.000Z",
      "2026-09-01T00:00:00.000Z",
      completedOn,
      completedOn ? "Interior Refresh" : null,
      completedOn ? cents : null,
    );
}
const KEY = "abcdefghijklmnopqrstuvwx";
const link = (id: string, token = KEY, replace = false) =>
  call("PUT", `/api/owner/receipts/${id}`, { token, replace });
const visit = (token = KEY) =>
  call("GET", "/api/public/visit", undefined, { "x-visit-key": token });

describe("visit receipts", () => {
  it("shows the job and price, stores only a hash, and no private details", async () => {
    customer("Q-AAAAAAAA", "Sam Sample", "(770) 555-0100", "2026-12-14");
    expect((await link("Q-AAAAAAAA")).status).toBe(200);
    const r = await visit();
    expect(r.json.visit).toMatchObject({ firstName: "Sam", priceCents: 9000, plan: null });
    for (const secret of ["Sample Way", "555", "x@example.com", "Sam Sample"])
      expect(r.text).not.toContain(secret);
    expect(JSON.stringify(raw().prepare("SELECT * FROM receipt_links").all())).not.toContain(KEY);
  });

  it("needs a price, and can be replaced and switched off", async () => {
    customer("Q-AAAAAAAA", "Sam Sample", "(770) 555-0100", null);
    await link("Q-AAAAAAAA");
    expect((await visit()).status).toBe(404);
    raw().exec(
      "UPDATE inquiries SET status='completed', completed_on='2026-12-14', completed_amount_cents=100",
    );
    await link("Q-AAAAAAAA");
    await link("Q-AAAAAAAA", "ZYXWVUTSRQPONMLKJIHGFEDC", true);
    expect((await visit()).status).toBe(404);
    expect((await visit("ZYXWVUTSRQPONMLKJIHGFEDC")).status).toBe(200);
    await call("DELETE", "/api/owner/receipts/Q-AAAAAAAA");
    expect((await visit("ZYXWVUTSRQPONMLKJIHGFEDC")).status).toBe(404);
  });

  it("completing a request by hand needs a price", async () => {
    customer("Q-AAAAAAAA", "Sam Sample", "(770) 555-0100", null);
    const r = await call("PATCH", "/api/owner/inquiries/Q-AAAAAAAA", { status: "completed" });
    expect(r.status).toBe(409);
  });
});

describe("send a friend", () => {
  const book = (friendCode: string, phone: string) =>
    call("POST", "/api/inquiries", {
      turnstileToken: "tok",
      inquiry: {
        kind: "quote",
        submissionId: crypto.randomUUID(),
        firstName: "Fran",
        phone,
        email: "",
        contactPreference: "text",
        vehicle: "suv",
        location: "30141",
        concern: "pet-hair",
        friendCode,
      },
    });
  const reward = async (id: string) =>
    (await call("GET", `/api/owner/referrals/${id}`)).json.reward;
  const code = async () => {
    customer("Q-AAAAAAAA", "Sam Sample", "(770) 555-0100", "2026-12-01");
    await link("Q-AAAAAAAA");
    return (await visit()).json.visit.friendCode as string;
  };

  it("gives the friend their first job, then the referrer one job, each once", async () => {
    const c = await code();
    const booked = await book(c, "(770) 555-0123");
    expect(booked.text).toContain("Q-");
    const friend = booked.json.reference as string;
    expect(await reward(friend)).toMatchObject({ kind: "friend", otherFirstName: "Sam" });
    expect(await reward("Q-AAAAAAAA")).toBeNull(); // not until the friend's job is done
    raw().exec(
      `UPDATE inquiries SET status='completed', completed_on='2026-12-14', completed_amount_cents=8500 WHERE id='${friend}'`,
    );
    const use = (id: string, friendId: string) =>
      call("PUT", `/api/owner/referrals/${id}`, { friendId });
    expect((await use(friend, friend)).status).toBe(200);
    expect(await reward(friend)).toBeNull();
    expect(await reward("Q-AAAAAAAA")).toMatchObject({ kind: "referrer", otherFirstName: "Fran" });
    expect((await use("Q-AAAAAAAA", friend)).status).toBe(200);
    expect(await reward("Q-AAAAAAAA")).toBeNull();
    expect((await use("Q-AAAAAAAA", friend)).status).toBe(409);
  });

  it("ignores a self-referral by phone number", async () => {
    const c = await code();
    await book(c, "770-555-0100");
    expect(raw().prepare("SELECT COUNT(*) n FROM referrals").get().n).toBe(0);
  });
});

describe("due for a text", () => {
  const due = async () => (await call("GET", "/api/owner/nudges")).json.due;
  const text = (inquiryId: string) => call("POST", "/api/owner/nudges", { inquiryId });
  const at = (iso: string) => (now = new Date(iso));

  it("lists at 90 days, once more at 180, then not until a new job", async () => {
    customer("Q-AAAAAAAA", "Sam Sample", "(770) 555-0100", "2026-09-16"); // 90 days ago
    expect(await due()).toMatchObject([{ days: 90, due: true, textedOn: null }]);
    await text("Q-AAAAAAAA");
    await text("Q-AAAAAAAA"); // a double tap counts once
    expect(raw().prepare("SELECT COUNT(*) n FROM text_nudges").get().n).toBe(1);
    expect(await due()).toMatchObject([{ due: false, textedOn: "2026-12-15" }]);
    await call("DELETE", "/api/owner/nudges/Q-AAAAAAAA"); // did not send
    expect(await due()).toMatchObject([{ due: true }]);
    await text("Q-AAAAAAAA");
    at("2027-03-15T15:00:00.000Z"); // 180 days
    expect(await due()).toMatchObject([{ days: 180, due: true }]);
    await text("Q-AAAAAAAA");
    at("2027-09-15T15:00:00.000Z");
    expect(await due()).toEqual([]);
    customer("Q-BBBBBBBB", "Sam Sample", "(770) 555-0100", "2027-06-01");
    expect(await due()).toMatchObject([{ inquiryId: "Q-BBBBBBBB", due: true }]);
  });

  it("leaves alone anyone with something booked or marked Don't text", async () => {
    customer("Q-AAAAAAAA", "Sam Sample", "(770) 555-0100", "2026-09-01");
    customer("Q-BBBBBBBB", "Sam Sample", "(770) 555-0100", null);
    customer("Q-CCCCCCCC", "Pat Sample", "(770) 555-0111", "2026-09-01");
    await call("POST", "/api/owner/opportunities/restriction", {
      inquiryId: "Q-CCCCCCCC",
      restricted: true,
    });
    expect(await due()).toEqual([]);
  });
});
