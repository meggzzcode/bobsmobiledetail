// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from "vitest";

// The review destination is the one the Promote Your Business review-request tool uses (pack.business.reviewUrl).
let REVIEW_URL = "";
vi.mock("../../src/features/toolkit/clients/bobs-mobile-detail/pack.json", () => ({
  default: {
    get business() {
      return { reviewUrl: REVIEW_URL };
    },
  },
}));

import { handle } from "../src/index";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

const ORIGIN = "https://bobs.example";
const NOW = new Date("2026-12-09T15:00:00.000Z");
let env: Env;
const raw = () => (env.DB as any).raw;
const get = async (path: string) =>
  (await handle(new Request(`${ORIGIN}${path}`), env, { now: () => NOW })).json() as Promise<any>;
const post = async (path: string, body: object) =>
  (
    await handle(
      new Request(`${ORIGIN}${path}`, {
        method: "POST",
        headers: {
          origin: ORIGIN,
          "x-requested-with": "manager",
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      }),
      env,
      { now: () => NOW },
    )
  ).json() as Promise<any>;

function addDone(id: string, completedOn: string) {
  raw()
    .prepare(
      `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, created_at, updated_at, phone_norm, completed_on)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      id,
      `s-${id}`,
      "quote",
      "completed",
      "Jordan Rivers",
      "(770) 555-0100",
      "",
      "GA",
      "{}",
      "t",
      "t",
      "7705550100",
      completedOn,
    );
}

beforeEach(() => {
  REVIEW_URL = "";
  env = {
    DB: makeDb(),
    ALLOWED_ORIGIN: ORIGIN,
    ENVIRONMENT: "local",
    DEV_OWNER_EMAIL: "owner@example.com",
  };
});

describe("review opportunities", () => {
  it("are hidden while no review destination is configured, and every card says so", async () => {
    addDone("Q-AAAAAAAA", "2026-12-08");
    expect((await get("/api/owner/opportunities")).cards).toEqual([]);
  });
  it("a non-https or blank destination does not count", async () => {
    addDone("Q-AAAAAAAA", "2026-12-08");
    for (const u of ["   ", "http://insecure.example/r", "javascript:alert(1)", "not a link"]) {
      REVIEW_URL = u;
      expect((await get("/api/owner/opportunities")).cards, u).toEqual([]);
    }
  });
  it("one request per completed job once a destination exists", async () => {
    REVIEW_URL = "https://reviews.example/bobs";
    addDone("Q-AAAAAAAA", "2026-12-08");
    const r = await get("/api/owner/opportunities?filter=other");
    expect(r.cards).toHaveLength(1);
    const c = r.cards[0];
    expect(c.primary).toMatchObject({ category: "review", key: "review:Q-AAAAAAAA:2026-12-08" });
    expect(c.reviewLinkConfigured).toBe(true);
    expect(JSON.stringify(r)).not.toContain("reviews.example"); // the link is never sent in the list
    const done = await post("/api/owner/opportunities/action", {
      key: c.primary.key,
      action: "reached_out",
      requestId: "req-review-0001",
    });
    expect(done.state).toBe("reached_out");
    expect((await get("/api/owner/opportunities")).cards).toEqual([]);
    // outside the window: nothing
    addDone("Q-BBBBBBBB", "2026-12-01");
    raw()
      .prepare(
        "UPDATE inquiries SET name = 'Other', phone_norm = '7705550999' WHERE id = 'Q-BBBBBBBB'",
      )
      .run();
    expect((await get("/api/owner/opportunities")).cards).toEqual([]);
  });
});
