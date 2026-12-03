import { describe, expect, it } from "vitest";
import { liveInquirySubmitter, toQuoteInput } from "@/features/inquiry/submit";
import type { QuoteState } from "@/features/quote/message";

const Q = {
  firstName: "Sam",
  phone: "(770) 555-0100",
  email: "sam@example.com",
  vehicle: "suv",
  concern: "pet-hair",
  location: "Dallas, GA",
  makeModel: "",
  service: "",
  condition: "",
  date: "",
  time: "",
  flexibleDates: false,
  recurring: false,
  notes: "",
} as unknown as QuoteState;

const reply = (status: number, code?: string) =>
  (async () =>
    new Response(code ? JSON.stringify({ ok: false, error: { code, message: "m" } }) : "", {
      status,
    })) as unknown as typeof fetch;
const out = (f: typeof fetch) =>
  liveInquirySubmitter("", f).submit(toQuoteInput(Q, crypto.randomUUID()), "tok");

describe("live submitter maps the Worker's error codes", () => {
  it.each([
    [400, "invalid_input", "invalid_input"],
    [403, "verification_failed", "verification_failed"],
    [429, "rate_limited", "rate_limited"],
    [503, "submissions_disabled", "submissions_disabled"],
    [503, "temporarily_unavailable", "temporarily_unavailable"],
    [409, "conflict", "conflict"],
  ])("%i %s -> %s", async (status, code, error) => {
    expect(await out(reply(status, code))).toMatchObject({ ok: false, error });
  });
  it("503 temporarily_unavailable with reason schema_outdated maps to schema_outdated", async () => {
    const f = (async () =>
      new Response(
        JSON.stringify({
          ok: false,
          error: { code: "temporarily_unavailable", reason: "schema_outdated" },
        }),
        { status: 503 },
      )) as unknown as typeof fetch;
    expect(await out(f)).toEqual({ ok: false, error: "schema_outdated" });
  });
  it("falls back to the HTTP status when there is no code", async () => {
    expect(await out(reply(503))).toEqual({ ok: false, error: "temporarily_unavailable" });
    expect(await out(reply(422))).toEqual({ ok: false, error: "invalid_input" });
  });
});
