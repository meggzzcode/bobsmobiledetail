// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { handle } from "../src/index";
import {
  addManual,
  patchLocal,
  inquirySource,
  removeInquiry,
  resetManager,
  setCompletion,
  setStatus,
} from "../../src/features/manager/store";
import { partnerActivityLocal, searchLocal } from "../../src/features/manager/search";
import { todayInGeorgia } from "../../src/shared/inquiry";
import { manualSchema, type OwnerPatch } from "../../src/shared/outbound";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

/* eslint-disable @typescript-eslint/no-explicit-any */
// The demo store and the Worker must behave the same for the same owner actions (all data fictional).
const ORIGIN = "https://bobs.example";
let env: Env;
beforeEach(() => {
  env = {
    DB: makeDb(),
    ALLOWED_ORIGIN: ORIGIN,
    ENVIRONMENT: "local",
    DEV_OWNER_EMAIL: "o@example.com",
  };
  resetManager();
  for (const i of [...inquirySource.list()]) removeInquiry(i.id);
});
const call = async (method: string, path: string, body?: unknown): Promise<any> => {
  const res = await handle(
    new Request(`${ORIGIN}${path}`, {
      method,
      headers: {
        origin: ORIGIN,
        "x-requested-with": "manager",
        "content-type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    env,
  );
  return { status: res.status, body: await res.json() };
};
const day = (n: number) => todayInGeorgia(new Date(Date.now() + n * 86_400_000));

describe("demo store parity with the Worker", () => {
  it("same stage / status / follow-up / attribution / revenue outcomes", async () => {
    const pIn = manualSchema.parse({
      kind: "partnership",
      submissionId: crypto.randomUUID(),
      org: "Sample Oaks",
      name: "Morgan",
    });
    const qIn = (n: string) =>
      manualSchema.parse({
        kind: "quote",
        submissionId: crypto.randomUUID(),
        name: n,
        followUpDate: day(2),
      });
    const wp = (await call("POST", "/api/owner/inquiries", pIn)).body.inquiry;
    const dp = addManual(pIn);
    if (dp === "invalid") throw new Error("invalid");
    const pairs: [string, string][] = [];
    for (const n of ["A", "B", "C"]) {
      const w = (await call("POST", "/api/owner/inquiries", qIn(n))).body.inquiry;
      const d = addManual(qIn(n));
      if (d === "invalid") throw new Error("invalid");
      pairs.push([w.id, d.id]);
    }
    const both = async (wid: string, did: string, patch: OwnerPatch) => {
      const w = await call("PATCH", `/api/owner/inquiries/${wid}`, patch);
      const d = patchLocal(did, patch);
      expect(d === "ok", JSON.stringify(patch)).toBe(w.status === 200);
    };
    // stages
    for (const stage of [
      "outreach_sent",
      "service_day_agreed",
      "not_proceeding",
      "interested",
      "active",
    ] as const)
      await both(wp.id, dp.id, { partnerStage: stage });
    // invalid combinations are refused by both
    await both(pairs[0]![0], pairs[0]![1], { partnerStage: "active" });
    await both(wp.id, dp.id, { followUpDate: "2999-01-01" });
    await both(wp.id, dp.id, { followUpDate: day(1) });
    // attribution + completion
    const link = async (w: string, d: string) => {
      const wr = await call("PATCH", `/api/owner/inquiries/${w}`, { partnerId: wp.id });
      expect(patchLocal(d, { partnerId: dp.id }) === "ok").toBe(wr.status === 200);
    };
    for (const [w, d] of pairs) await link(w, d);
    const [[w1, d1], [w2, d2], [w3, d3]] = pairs as [
      [string, string],
      [string, string],
      [string, string],
    ];
    await call("PATCH", `/api/owner/inquiries/${w1}`, {
      status: "completed",
      completion: { service: "x", amount: 125.5, completedOn: "2026-03-01", notes: "" },
    });
    setStatus(d1, "completed");
    setCompletion(d1, { service: "x", amountCents: 12550, completedOn: "2026-03-01", notes: "" });
    await call("PATCH", `/api/owner/inquiries/${w2}`, {
      status: "completed",
      completion: { service: "", amount: 10, completedOn: "", notes: "" },
    });
    setStatus(d2, "completed");
    setCompletion(d2, { service: "", amountCents: 1000, completedOn: "", notes: "" });
    await call("PATCH", `/api/owner/inquiries/${w3}`, { status: "quoted" });
    setStatus(d3, "quoted");

    const w = (await call("GET", `/api/owner/inquiries/${wp.id}`)).body.inquiry;
    const d = inquirySource.get(dp.id) as any;
    expect(d.status).toBe(w.status);
    expect(d.extras.stage).toBe(w.partner.stage);
    expect(d.followUpDate).toBe(w.followUpDate);
    const wa = (await call("GET", `/api/owner/inquiries/${wp.id}/partner`)).body.activity;
    const da = partnerActivityLocal(inquirySource.list(), dp.id);
    expect({ n: da.associatedCount, c: da.completedCount, r: da.revenueCents }).toEqual({
      n: wa.associatedCount,
      c: wa.completedCount,
      r: wa.revenueCents,
    });
    expect(wa.revenueCents).toBe(12550);
    // filters
    const ws = (await call("GET", "/api/owner/inquiries?filter=dated&limit=25")).body;
    const ds = searchLocal(inquirySource.list(), { q: "", filter: "dated", kind: "all" });
    expect(ds.inquiries.length).toBe(ws.inquiries.length);
    expect(ds.counts.dated).toBe(ws.counts.dated);
    const wm = (await call("GET", "/api/owner/inquiries?origin=manual&limit=25")).body;
    expect(
      searchLocal(inquirySource.list(), { q: "", filter: "all", kind: "all", origin: "manual" })
        .total,
    ).toBe(wm.total);
    // deleting the partnership keeps customers, clears links, in both
    await call("DELETE", `/api/owner/inquiries/${wp.id}`);
    removeInquiry(dp.id);
    for (const [wq, dq] of pairs) {
      expect((await call("GET", `/api/owner/inquiries/${wq}`)).body.inquiry.referredBy).toBeNull();
      expect((inquirySource.get(dq) as any).partnerId).toBeNull();
    }
  });
});
