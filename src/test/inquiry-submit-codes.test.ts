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
    [400, "invalid_input", "invalid"],
    [403, "verification_failed", "spam"],
    [429, "rate_limited", "rate_limited"],
    [503, "submissions_disabled", "disabled"],
    [503, "temporarily_unavailable", "rejected"], // not "disabled": the site is on, storage is down
    [409, "conflict", "conflict"],
  ])("%i %s -> %s", async (status, code, error) => {
    expect(await out(reply(status, code))).toEqual({ ok: false, error });
  });
  it("falls back to the HTTP status when there is no code", async () => {
    expect(await out(reply(503))).toEqual({ ok: false, error: "disabled" });
    expect(await out(reply(422))).toEqual({ ok: false, error: "invalid" });
  });
});
