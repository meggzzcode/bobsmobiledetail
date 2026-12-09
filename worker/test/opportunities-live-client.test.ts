// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchOpportunityPage,
  fetchOpportunitySettings,
  fetchOpportunitySummary,
  fetchRestriction,
  postOpportunityAction,
  postRestriction,
  putOpportunitySettings,
} from "../../src/features/opportunities/client";
import { NotFoundError } from "../../src/features/manager/source";
import { DEFAULT_OPPORTUNITY_SETTINGS } from "../../src/shared/opportunities";
import { handle } from "../src/index";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

// The real browser client functions (the ones the hooks call) against the real Worker handler.
// Fictional data only; a fixed Georgia date (2026-12-09).
const ORIGIN = "https://bobs.example";
const NOW = new Date("2026-12-09T15:00:00.000Z");
let env: Env;
const raw = () => (env.DB as any).raw;

const day = (offset: number) =>
  new Date(Date.UTC(2026, 11, 9) + offset * 86_400_000).toISOString().slice(0, 10);

function add(id: string, name: string, phone: string, completedDaysAgo: number) {
  raw()
    .prepare(
      `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, created_at, updated_at,
         phone_norm, email_norm, completed_on, completed_service, completed_amount_cents)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      id,
      `sub-${id}`,
      "quote",
      "completed",
      name,
      phone,
      "",
      "Dallas, GA",
      "{}",
      "2026-01-01T00:00:00Z",
      "2026-01-01T00:00:00Z",
      phone.replace(/\D/g, ""),
      "",
      day(-completedDaysAgo),
      "Interior refresh",
      15000,
    );
}

beforeEach(() => {
  env = {
    DB: makeDb(),
    ALLOWED_ORIGIN: ORIGIN,
    ENVIRONMENT: "local",
    DEV_OWNER_EMAIL: "owner@example.com",
  };
  vi.stubGlobal("fetch", (async (url: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if ((init.method ?? "GET") !== "GET") headers.set("origin", ORIGIN);
    return handle(new Request(`${ORIGIN}${url}`, { ...init, headers }), env, { now: () => NOW });
  }) as unknown as typeof fetch);
  add("Q-AAAAAAA1", "Ada Fictional", "(770) 555-0101", 100);
  add("Q-AAAAAAA2", "Ben Fictional", "(770) 555-0102", 120);
  add("Q-AAAAAAA3", "Cy Fictional", "(770) 555-0103", 140);
});
afterEach(() => vi.unstubAllGlobals());

describe("opportunities live client against the real Worker", () => {
  it("pages with the cursor, filters, and reports counts and the summary", async () => {
    const p1 = await fetchOpportunityPage("all", "", 2);
    expect(p1.cards).toHaveLength(2);
    expect(p1.nextCursor).toBe("2");
    expect(p1.counts.all).toBe(3);
    expect(p1.counts.returning).toBe(3);
    const p2 = await fetchOpportunityPage("all", p1.nextCursor!, 2);
    expect(p2.cards).toHaveLength(1);
    expect(p2.nextCursor).toBeNull();
    const ids = [...p1.cards, ...p2.cards].map((c) => c.inquiryId);
    expect(new Set(ids).size).toBe(3);
    expect((await fetchOpportunityPage("quote", "")).cards).toHaveLength(0);
    expect((await fetchOpportunityPage("returning", "")).cards).toHaveLength(3);
    expect((await fetchOpportunitySummary()).total).toBe(3);
    expect(p1.settings).toEqual(DEFAULT_OPPORTUNITY_SETTINGS);
  });

  it("sends the CSRF header with every write and persists actions (snooze, reached out)", async () => {
    const list = await fetchOpportunityPage("all", "");
    const [a, b] = list.cards;
    const snooze = await postOpportunityAction({
      key: a!.primary.key,
      action: "snooze",
      untilDate: day(7),
      requestId: "req-snooze-0001",
    });
    expect(snooze).toMatchObject({ ok: true, state: "snoozed", untilDate: day(7), applied: true });
    const reached = await postOpportunityAction({
      key: b!.primary.key,
      action: "reached_out",
      requestId: "req-reached-0001",
    });
    expect(reached).toMatchObject({ ok: true, state: "reached_out", applied: true });
    const after = await fetchOpportunityPage("all", "");
    expect(after.cards.map((c) => c.inquiryId)).not.toContain(a!.inquiryId);
    expect(after.cards.map((c) => c.inquiryId)).not.toContain(b!.inquiryId);
    expect(after.counts.all).toBe(1);
    expect((await fetchOpportunitySummary()).total).toBe(1);
  });

  it("restriction: GET, POST on and off; the restricted customer leaves the list only", async () => {
    expect(await fetchRestriction("Q-AAAAAAA1")).toBe(false);
    expect(await postRestriction({ inquiryId: "Q-AAAAAAA1", restricted: true })).toMatchObject({
      restricted: true,
    });
    expect(await fetchRestriction("Q-AAAAAAA1")).toBe(true);
    const l = await fetchOpportunityPage("all", "");
    expect(l.cards.map((c) => c.inquiryId)).not.toContain("Q-AAAAAAA1");
    expect(raw().prepare("SELECT status FROM inquiries WHERE id = 'Q-AAAAAAA1'").get().status).toBe(
      "completed",
    );
    await postRestriction({ inquiryId: "Q-AAAAAAA1", restricted: false });
    expect(await fetchRestriction("Q-AAAAAAA1")).toBe(false);
    expect((await fetchOpportunityPage("all", "")).counts.all).toBe(3);
  });

  it("settings: GET returns validated settings, PUT round-trips and changes the list", async () => {
    expect(await fetchOpportunitySettings()).toEqual(DEFAULT_OPPORTUNITY_SETTINGS);
    const next = {
      ...DEFAULT_OPPORTUNITY_SETTINGS,
      returningDays: 120 as const,
      enabled: { ...DEFAULT_OPPORTUNITY_SETTINGS.enabled },
    };
    expect(await putOpportunitySettings(next)).toEqual(next);
    expect(await fetchOpportunitySettings()).toEqual(next);
    // 100 days ago is no longer due at 120; the 120 and 140 day customers still are.
    const l = await fetchOpportunityPage("all", "");
    expect(l.settings.returningDays).toBe(120);
    expect(l.cards.map((c) => c.inquiryId).sort()).toEqual(["Q-AAAAAAA2", "Q-AAAAAAA3"]);
  });

  it("error handling: unknown record is a NotFoundError, bad input is an Error (never success)", async () => {
    await expect(
      postOpportunityAction({
        key: `returning:Q-ZZZZZZZZ:${day(-100)}`,
        action: "dismiss",
        requestId: "req-missing-001",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      postOpportunityAction({
        key: `returning:Q-AAAAAAA1:${day(-100)}`,
        action: "snooze",
        untilDate: day(-1),
        requestId: "req-past-00001",
      }),
    ).rejects.toThrow(/422/);
    await expect(fetchOpportunityPage("all", "not-a-cursor")).rejects.toThrow(/400/);
    await expect(fetchRestriction("bad id")).rejects.toThrow(/422/);
  });

  it("an empty database returns the empty list, not an error", async () => {
    raw().exec("DELETE FROM inquiries");
    const l = await fetchOpportunityPage("all", "");
    expect(l).toMatchObject({ cards: [], nextCursor: null });
    expect(l.counts.all).toBe(0);
    expect((await fetchOpportunitySummary()).total).toBe(0);
  });
});
