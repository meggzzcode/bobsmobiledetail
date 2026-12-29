// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { handle } from "../src/index";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

// All data below is fictional.
const ORIGIN = "https://bobs.example";
let env: Env;
let ip = 0;
const fetcher = (async (u: string | URL | Request) =>
  String(u).includes("turnstile")
    ? new Response(JSON.stringify({ success: true }))
    : new Response("", { status: 201 })) as typeof fetch;

beforeEach(() => {
  env = {
    DB: makeDb(),
    ALLOWED_ORIGIN: ORIGIN,
    ENVIRONMENT: "local",
    SUBMISSIONS_ENABLED: "true",
    TURNSTILE_SECRET: "t",
    RATE_SALT: "salt",
  };
});

async function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  const res = await handle(
    new Request(`${ORIGIN}${path}`, {
      method: "POST",
      headers: {
        origin: ORIGIN,
        "content-type": "application/json",
        "cf-connecting-ip": `10.1.0.${++ip}`,
        ...headers,
      },
      body: JSON.stringify(body),
    }),
    env,
    { fetcher },
  );
  const text = await res.text();
  return { status: res.status, text, json: JSON.parse(text) as any };
}

const earlier = (name: string) =>
  post("/api/returning", {
    turnstileToken: "tok",
    submissionId: crypto.randomUUID(),
    name,
    phone: "(770) 555-0100",
    want: "Interior Refresh",
    serviceId: "interior-refresh",
    extraIds: ["sample-pet-hair"],
    vehicle: "suv",
    date: "",
    window: "flexible",
    note: "Gate code 9999",
    location: "12 Sample Way, 30141",
  });

const find = (over: Record<string, string> = {}, headers: Record<string, string> = {}) =>
  post(
    "/api/returning/lookup",
    { turnstileToken: "tok", phone: "770-555-0100", firstName: "Sam", lastName: "Sample", ...over },
    headers,
  );

describe("returning customer lookup", () => {
  it("matches phone, first and last name, and returns nothing else about the person", async () => {
    env.ENVIRONMENT = "staging";
    expect((await earlier("Sam Sample")).status).toBe(201);
    const r = await find({ phone: "+1 770.555.0100", firstName: " sam ", lastName: "SAMPLE" });
    expect(r.json).toEqual({
      ok: true,
      match: {
        firstName: "Sam",
        last: { service: "Interior Refresh", vehicle: "suv", extraIds: ["sample-pet-hair"] },
      },
    });
    for (const secret of ["Sample Way", "30141", "Gate", "555", 'Sample"'])
      expect(r.text).not.toContain(secret);
  });

  it("answers identically when the phone, first name or last name is wrong", async () => {
    await earlier("Sam Sample");
    const wrong = [
      await find({ phone: "(770) 555-0199" }),
      await find({ firstName: "Pat" }),
      await find({ lastName: "Other" }),
    ];
    for (const r of wrong) expect([r.status, r.text]).toEqual([200, '{"ok":true,"match":null}']);
  });

  it("never matches a record without a last name on the phone alone", async () => {
    await earlier("Sam");
    expect((await find()).json.match).toBeNull();
    expect((await find({ lastName: "" })).status).toBe(400);
  });

  it("reads only the records under that name, not everything on the number", async () => {
    await earlier("Sam Sample");
    await post("/api/returning", {
      turnstileToken: "tok",
      submissionId: crypto.randomUUID(),
      name: "Pat Person",
      phone: "7705550100",
      want: "Something else",
      date: "",
      window: "",
    });
    expect((await find({ firstName: "Pat", lastName: "Person" })).json.match).toEqual({
      firstName: "Pat",
      last: null,
    });
  });

  it("limits tries per address and per phone number", async () => {
    const same = { "cf-connecting-ip": "10.2.0.1" };
    for (let i = 0; i < 5; i++)
      expect((await find({ phone: `770555020${i}` }, same)).status).toBe(200);
    expect((await find({ phone: "7705550209" }, same)).status).toBe(429);
    // A new address every time: the number itself runs out.
    for (let i = 0; i < 5; i++) expect((await find({ lastName: `Guess${i}` })).status).toBe(200);
    expect((await find()).status).toBe(429);
  });

  it("has the same gates as the request: submissions switch, origin, spam check, POST only", async () => {
    expect((await find({}, { origin: "https://evil.example" })).status).toBe(403);
    expect((await find({ turnstileToken: "" })).status).toBe(403);
    env.AUTH_MODE = "session";
    expect((await find()).status).toBe(401);
    env.SUBMISSIONS_ENABLED = "false";
    expect((await find()).status).toBe(503);
    const get = await handle(new Request(`${ORIGIN}/api/returning/lookup`), env, { fetcher });
    expect(get.status).toBe(404);
  });
});
