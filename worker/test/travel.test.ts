// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handle } from "../src/index";
import type { Env } from "../src/types";
import { geocode, roadMiles } from "../src/travel";
import { makeDb } from "./d1-shim";

// All addresses and coordinates are fictional.
const ORIGIN = "https://bobs.example";
let env: Env;
let asked: string[];
const HOME = "1 Private Rd, Hiram, GA 30141";
const match = (x: number, y: number) =>
  new Response(JSON.stringify({ result: { addressMatches: [{ coordinates: { x, y } }] } }));
const census = (async (u: string | URL | Request) => {
  const address = new URL(String(u)).searchParams.get("address")!;
  asked.push(address);
  if (address.startsWith("9 Nowhere"))
    return new Response(JSON.stringify({ result: { addressMatches: [] } }));
  // One degree of latitude north of the default start is about 86 road miles.
  return address === HOME ? match(-84.769846, 34.360444) : match(-84.769846, 34.860444);
}) as typeof fetch;

beforeEach(() => {
  asked = [];
  env = {
    DB: makeDb(),
    ALLOWED_ORIGIN: ORIGIN,
    ENVIRONMENT: "local",
    DEV_OWNER_EMAIL: "owner@example.com",
    SUBMISSIONS_ENABLED: "true",
    RATE_SALT: "salt",
  };
});

async function call(method: string, path: string, body?: unknown, ip = "10.3.0.1") {
  const res = await handle(
    new Request(`${ORIGIN}${path}`, {
      method,
      headers: {
        origin: ORIGIN,
        "x-requested-with": "manager",
        "content-type": "application/json",
        "cf-connecting-ip": ip,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }),
    env,
    { fetcher: census },
  );
  const text = await res.text();
  return { status: res.status, text, json: JSON.parse(text) as any };
}
const where = (street: string) => ({ street, city: "Sampleton", zip: "30141" });
const travel = (street = "12 Sample St", ip?: string) =>
  call("POST", "/api/public/travel", where(street), ip);

describe("travel distance from a full address", () => {
  it("answers signed miles for a matched address and stores nothing", async () => {
    const r = await travel();
    expect(r.json).toMatchObject({ ok: true, miles: 86 });
    expect(r.json.sig).toMatch(/^[0-9a-f]{32}$/);
    expect(asked).toEqual(["12 Sample St, Sampleton, GA 30141"]);
    expect((env.DB as any).raw.prepare("SELECT COUNT(*) n FROM settings").get().n).toBe(0);
  });
  it("answers null when there is no match, so the ZIP table applies", async () => {
    expect((await travel("9 Nowhere")).json).toEqual({ ok: true, miles: null });
  });
  it("gives up on a timeout or error", async () => {
    const timedOut = (async () => {
      throw new DOMException("too slow", "TimeoutError");
    }) as typeof fetch;
    expect(await geocode("x", timedOut)).toBeNull();
    const signal = vi.fn(async (_: unknown, init?: RequestInit) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      return new Response("", { status: 500 });
    });
    expect(await geocode("x", signal as unknown as typeof fetch)).toBeNull();
  });
  it("is rate limited", async () => {
    for (let i = 0; i < 10; i++) expect((await travel()).status).toBe(200);
    expect((await travel()).status).toBe(429);
  });
  it("measures from the owner's private start address and never says where it is", async () => {
    expect((await call("PUT", "/api/owner/start-address", { address: HOME })).status).toBe(200);
    const r = await travel();
    expect(r.json.miles).toBe(43);
    expect(r.text).not.toContain("Private Rd");
    const owner = await call("POST", "/api/owner/travel-miles", { address: "12 Sample St" });
    expect(owner.json).toEqual({ ok: true, miles: 43, start: HOME });
    expect((await call("GET", "/api/public/pricing")).text).not.toContain("Private Rd");
  });
  it("never reports less than the free distance", async () => {
    await call("PUT", "/api/owner/start-address", { address: HOME });
    const near = (await handle(
      new Request(`${ORIGIN}/api/public/travel`, {
        method: "POST",
        headers: { origin: ORIGIN, "content-type": "application/json" },
        body: JSON.stringify(where("2 Near St")),
      }),
      env,
      { fetcher: (async () => match(-84.769846, 34.360444)) as typeof fetch },
    ).then((r) => r.json())) as { miles: number };
    expect(near.miles).toBe(25);
  });
  it("measures straight line times 1.25", () => {
    expect(roadMiles({ lat: 34, lon: -84 }, { lat: 34, lon: -84 })).toBe(0);
    expect(roadMiles({ lat: 33, lon: -84 }, { lat: 34, lon: -84 })).toBe(86);
  });
});
