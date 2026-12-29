// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { handle } from "../src/index";
import { deleteInquiry, purgeExpired } from "../src/inquiries";
import { _resetAuthCache } from "../src/auth";
import { MAX_PHOTOS, stripJpegMetadata } from "../../src/shared/photo";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

const ORIGIN = "https://bobs.example";
const fetcher = (async (u: string | URL | Request, init?: RequestInit) => {
  const bad = String(init?.body ?? "").includes("bad-token");
  return new Response(JSON.stringify({ success: !bad }), { status: String(u) ? 200 : 500 });
}) as typeof fetch;

let env: Env;
let db: ReturnType<typeof makeDb>;
beforeEach(() => {
  _resetAuthCache();
  db = makeDb();
  env = {
    DB: db,
    ALLOWED_ORIGIN: ORIGIN,
    SUBMISSIONS_ENABLED: "true",
    TURNSTILE_SECRET: "secret",
    RATE_SALT: "salt",
  };
});

/** A minimal JPEG carrying an EXIF block, as a camera would write it. */
const jpeg = (extra = 0) =>
  Buffer.from([
    0xff,
    0xd8,
    0xff,
    0xe1,
    0x00,
    0x08,
    0x45,
    0x78,
    0x69,
    0x66,
    0x47,
    0x50,
    0xff,
    0xda,
    0x00,
    0x02,
    0x11,
    ...new Array<number>(extra).fill(1),
    0xff,
    0xd9,
  ]).toString("base64");

const post = (path: string, body: unknown, ip = "1.1.1.1", origin = ORIGIN) =>
  handle(
    new Request(`${ORIGIN}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin, "cf-connecting-ip": ip },
      body: JSON.stringify(body),
    }),
    env,
    { fetcher },
  );
const session = async (ip?: string) =>
  (
    (await (await post("/api/photos/session", { turnstileToken: "ok" }, ip)).json()) as {
      token: string;
    }
  ).token;
const count = (where = "1") =>
  (db.raw.prepare(`SELECT COUNT(*) AS n FROM inquiry_photos WHERE ${where}`).get() as { n: number })
    .n;
const quote = (over: Record<string, unknown> = {}) => ({
  turnstileToken: "ok",
  inquiry: {
    kind: "quote",
    submissionId: crypto.randomUUID(),
    firstName: "Sam",
    phone: "(770) 555-0100",
    email: "sam@example.com",
    vehicle: "suv",
    concern: "pet-hair",
    location: "Dallas, GA",
    ...over,
  },
});

describe("booking photos", () => {
  it("removes metadata and refuses anything that is not a JPEG", () => {
    const clean = stripJpegMetadata(Buffer.from(jpeg(), "base64"))!;
    expect(Buffer.from(clean).toString("latin1")).not.toContain("Exif");
    expect(stripJpegMetadata(Buffer.from("<svg onload=alert(1)>"))).toBeNull();
  });

  it("has the same gate as a request: enabled, origin and spam check", async () => {
    expect((await post("/api/photos/session", { turnstileToken: "bad-token" })).status).toBe(403);
    expect(
      (await post("/api/photos/session", { turnstileToken: "ok" }, "2.2.2.2", "https://x.example"))
        .status,
    ).toBe(403);
    env.SUBMISSIONS_ENABLED = "false";
    expect((await post("/api/photos/session", { turnstileToken: "ok" })).status).toBe(503);
  });

  it("limits sessions per address", async () => {
    for (let i = 0; i < 6; i++) expect(await session("3.3.3.3")).toBeTruthy();
    expect((await post("/api/photos/session", { turnstileToken: "ok" }, "3.3.3.3")).status).toBe(
      429,
    );
  });

  it("accepts up to four small JPEGs for a known, unexpired token and stores no metadata", async () => {
    const token = await session();
    expect((await post("/api/photos", { token: "x".repeat(43), data: jpeg() })).status).toBe(404);
    expect((await post("/api/photos", { token, data: btoa("not a photo") })).status).toBe(400);
    expect((await post("/api/photos", { token, data: jpeg(310 * 1024) })).status).toBeGreaterThan(
      399,
    );
    for (let i = 0; i < MAX_PHOTOS; i++)
      expect((await post("/api/photos", { token, data: jpeg() })).status).toBe(201);
    expect((await post("/api/photos", { token, data: jpeg() })).status).toBe(409);
    expect(count()).toBe(MAX_PHOTOS);
    const stored = db.raw.prepare("SELECT data FROM inquiry_photos LIMIT 1").get() as {
      data: string;
    };
    expect(Buffer.from(stored.data, "base64").toString("latin1")).not.toContain("Exif");
    db.raw.exec("UPDATE photo_sessions SET expires_at = 1");
    expect((await post("/api/photos/list", { token })).status).toBe(404);
  });

  it("attaches to the stored request, is deleted with it, and the token stops working", async () => {
    const token = await session();
    await post("/api/photos", { token, data: jpeg() });
    const r = await post("/api/inquiries", quote({ photoToken: token }));
    expect(r.status).toBe(201);
    const { reference } = (await r.json()) as { reference: string };
    expect(count(`inquiry_id = '${reference}'`)).toBe(1);
    const row = db.raw.prepare("SELECT details FROM inquiries").get() as { details: string };
    expect(row.details).not.toContain(token);
    expect((await post("/api/photos", { token, data: jpeg() })).status).toBe(404);
    expect(await deleteInquiry(env, reference)).toBe(true);
    expect(count()).toBe(0);
  });

  it("only the owner can read photos", async () => {
    const r = await handle(new Request(`${ORIGIN}/api/owner/inquiries/Q-ABCD2345/photos`), env, {
      fetcher,
    });
    expect(r.status).toBe(401);
  });

  it("purges photos that never reached a request", async () => {
    const token = await session();
    await post("/api/photos", { token, data: jpeg() });
    await purgeExpired(env, new Date(Date.now() + 2 * 3600_000));
    expect(count()).toBe(0);
  });
});
