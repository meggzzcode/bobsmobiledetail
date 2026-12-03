import { describe, expect, it, vi } from "vitest";
import {
  demoInquirySubmitter,
  inquirySubmitter,
  liveInquirySubmitter,
  parseRetryAfter,
  toPartnerInput,
  toQuoteInput,
} from "@/features/inquiry/submit";
import { SUBMIT_MESSAGES, submitErrorMessage } from "@/features/inquiry/errors";
import { EMPTY_QUOTE } from "@/features/quote/message";
import { inquirySchema } from "@/shared/inquiry";

const Q = {
  ...EMPTY_QUOTE,
  firstName: " Sam ",
  phone: "(770) 555-0100",
  email: "sam@example.com",
  vehicle: "suv",
  concern: "pet-hair",
  location: "Dallas, GA",
  time: "morning",
};
const ID = "7f9c24e8-3b1a-4d6e-9a52-0f1e2d3c4b5a";

describe("website → worker contract", () => {
  it("maps quote form state to a payload the Worker schema accepts", () => {
    const r = inquirySchema.safeParse(toQuoteInput(Q, ID));
    expect(r.success).toBe(true);
    expect(toQuoteInput(Q, ID).firstName).toBe("Sam");
  });
  it("maps the partnership form to a payload the Worker schema accepts", () => {
    const r = inquirySchema.safeParse(
      toPartnerInput(
        {
          name: "Pat",
          phone: "770-555-0101",
          email: "p@example.com",
          org: "Oaks",
          location: "Hiram",
          type: "",
          arrangement: "",
          timeframe: "",
          interest: "",
          notes: "",
        },
        ID,
      ),
    );
    expect(r.success).toBe(true);
  });
});

describe("submitters", () => {
  it("demo mode is active and never touches the network", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    expect(inquirySubmitter).toBe(demoInquirySubmitter);
    const res = await inquirySubmitter.submit(toQuoteInput(Q, ID), "");
    expect(res).toEqual({ ok: true, mode: "demo" });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
  const reply = (status: number, body: unknown = {}) =>
    (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  it("live: success only when the Worker confirms storage with a reference", async () => {
    const s = (f: typeof fetch) => liveInquirySubmitter("", f).submit(toQuoteInput(Q, ID), "tok");
    expect(await s(reply(201, { ok: true, reference: "Q-ABCDEFGH" }))).toEqual({
      ok: true,
      mode: "live",
      reference: "Q-ABCDEFGH",
    });
    expect((await s(reply(201, {}))).ok).toBe(false); // no proof of storage
    expect((await s(reply(200, "garbage"))).ok).toBe(false);
    // Legacy Worker replies (status only / old codes) still map to the right message.
    expect(await s(reply(503))).toEqual({ ok: false, error: "temporarily_unavailable" });
    expect(await s(reply(503, { ok: false, error: { code: "disabled" } }))).toEqual({
      ok: false,
      error: "submissions_disabled",
    });
    expect(await s(reply(409))).toEqual({ ok: false, error: "conflict" });
    expect(await s(reply(403))).toEqual({ ok: false, error: "verification_failed" });
    expect(await s(reply(500))).toEqual({ ok: false, error: "rejected" });
    expect(
      await s((async () => {
        throw new Error("down");
      }) as unknown as typeof fetch),
    ).toEqual({ ok: false, error: "network" });
  });
  const err = (status: number, code: string, extra: object = {}, headers: HeadersInit = {}) =>
    (async () =>
      new Response(JSON.stringify({ ok: false, error: { code, message: "x", ...extra } }), {
        status,
        headers,
      })) as unknown as typeof fetch;
  it("live: maps every documented error code", async () => {
    const s = (f: typeof fetch) => liveInquirySubmitter("", f).submit(toQuoteInput(Q, ID), "tok");
    const codes = [
      ["verification_failed", 403],
      ["submissions_disabled", 503],
      ["temporarily_unavailable", 503],
      ["schema_outdated", 503],
      ["conflict", 409],
    ] as const;
    for (const [code, status] of codes)
      expect(await s(err(status, code))).toEqual({ ok: false, error: code });
    expect(await s(err(422, "invalid_input", { fields: ["phone", "email"] }))).toEqual({
      ok: false,
      error: "invalid_input",
      fields: ["phone", "email"],
    });
    expect(await s(err(429, "rate_limited", {}, { "Retry-After": "42" }))).toEqual({
      ok: false,
      error: "rate_limited",
      retryAfter: 42,
    });
  });
  it("reads Retry-After as seconds or a date, bounded", () => {
    expect(parseRetryAfter("15")).toBe(15);
    expect(parseRetryAfter(null)).toBe(30);
    expect(parseRetryAfter("0")).toBe(1);
    expect(parseRetryAfter("999999")).toBe(3600);
    const now = Date.parse("2026-01-01T00:00:00Z");
    expect(parseRetryAfter("Thu, 01 Jan 2026 00:00:20 GMT", now)).toBe(20);
    expect(parseRetryAfter("nonsense")).toBe(30);
  });
  it("live: offline is told apart from a failed fetch", async () => {
    const boom = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    const s = () => liveInquirySubmitter("", boom).submit(toQuoteInput(Q, ID), "tok");
    const nav = vi.spyOn(navigator, "onLine", "get");
    nav.mockReturnValue(false);
    expect(await s()).toEqual({ ok: false, error: "offline" });
    nav.mockReturnValue(true);
    expect(await s()).toEqual({ ok: false, error: "network" });
    nav.mockRestore();
  });
  it("never puts server detail or configuration in a visitor message", () => {
    for (const m of Object.values(SUBMIT_MESSAGES))
      expect(m).not.toMatch(/secret|key|token|turnstile|worker|database|d1|vapid|env/i);
    expect(submitErrorMessage({ ok: false, error: "rate_limited", retryAfter: 12 })).toContain(
      "12 seconds",
    );
  });
  it("live: a retry carries the same submissionId", async () => {
    const bodies: string[] = [];
    const f = (async (_u: string, init: RequestInit) => {
      bodies.push(String(init.body));
      return new Response("", { status: 500 });
    }) as unknown as typeof fetch;
    const sub = liveInquirySubmitter("", f);
    await sub.submit(toQuoteInput(Q, ID), "t1");
    await sub.submit(toQuoteInput(Q, ID), "t2");
    expect(bodies.every((b) => b.includes(ID))).toBe(true);
  });
});
