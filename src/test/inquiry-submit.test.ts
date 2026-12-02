import { describe, expect, it, vi } from "vitest";
import {
  demoInquirySubmitter,
  inquirySubmitter,
  liveInquirySubmitter,
  toPartnerInput,
  toQuoteInput,
} from "@/features/inquiry/submit";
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
    expect(await s(reply(503))).toEqual({ ok: false, error: "disabled" });
    expect(await s(reply(429))).toEqual({ ok: false, error: "rate_limited" });
    expect(await s(reply(409))).toEqual({ ok: false, error: "conflict" });
    expect(await s(reply(403))).toEqual({ ok: false, error: "spam" });
    expect(await s(reply(422))).toEqual({ ok: false, error: "invalid" });
    expect(await s(reply(500))).toEqual({ ok: false, error: "rejected" });
    expect(
      await s((async () => {
        throw new Error("offline");
      }) as unknown as typeof fetch),
    ).toEqual({ ok: false, error: "network" });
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
