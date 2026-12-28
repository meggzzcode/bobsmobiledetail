// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
import { expect, it, vi } from "vitest";
import plansRaw from "@/content/plans.json";
import { makeDb } from "./d1-shim";

const ORIGIN = "https://bobs.example";

it("refuses a new member on a switched-off plan, and still lets an existing one be changed", async () => {
  vi.doMock("@/content/plans.json", () => ({ default: { ...plansRaw, offered: false } }));
  vi.resetModules();
  const { ownerMembers } = await import("../src/members");
  const env = { DB: makeDb() } as any;
  const db = env.DB.raw;
  const id = "Q-AAAAAAAA";
  const now = new Date("2026-12-15T15:00:00.000Z");
  const put = (body: object) =>
    ownerMembers(
      new Request(`${ORIGIN}/api/owner/members/${id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      env,
      `/api/owner/members/${id}`,
      now,
    ) as Promise<Response>;
  db.exec("PRAGMA foreign_keys = OFF; PRAGMA ignore_check_constraints = ON");
  const cols = db.prepare("PRAGMA table_info(inquiries)").all() as any[];
  const need = cols.filter((c) => c.name === "id" || (c.notnull && c.dflt_value === null));
  db.prepare(
    `INSERT INTO inquiries (${need.map((c) => c.name)}) VALUES (${need.map(() => "?")})`,
  ).run(...need.map((c) => (c.name === "id" ? id : "x")));
  expect((await put({ planId: "monthly" })).status).toBe(400);
  db.prepare(
    "INSERT INTO memberships (inquiry_id, plan_id, token, paused, created_at) VALUES (?, 'monthly', 't', 0, ?)",
  ).run(id, now.toISOString());
  expect((await put({ planId: "twice-monthly" })).status).toBe(400);
  const paused = await put({ paused: true });
  expect(((await paused.json()) as any).member).toMatchObject({ plan: "Monthly", paused: true });
});
