// @vitest-environment node
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Script } from "node:vm";
import { beforeEach, describe, expect, it } from "vitest";
import { exportIntake } from "../../scripts/export-intake.mjs";
import { makeIntakeLink, renewIntakeLink } from "../../scripts/make-intake-link.mjs";
import { INTAKE_MAX_BAD_TOKENS, INTAKE_MAX_PHOTO_BYTES, INTAKE_MAX_PHOTOS } from "../src/intake";
import { INTAKE_SCRIPT, REVIEW_SCRIPT } from "../src/intake-page";
import { stagingFetch } from "../src/staging-entry";
import { hmacHex } from "../src/staging-auth";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";
/* eslint-disable @typescript-eslint/no-explicit-any */

const ORIGIN = "https://bobs-detail-staging.acct.workers.dev";
const TOKEN = "t".repeat(43);
const HASH = createHash("sha256").update(TOKEN).digest("hex");
const OWNER_KEY = "owner-key-" + "x".repeat(40);
const REVIEWER_KEY = "reviewer-key-" + "y".repeat(40);
const JPEG = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe1, 0, 6, 0x47, 0x50, 0x53, 0x21, 0xff, 0xda, 0, 2, 1, 2, 0xff, 0xd9,
]);
let env: Env & { DB: ReturnType<typeof makeDb> };

beforeEach(async () => {
  const secret = "s".repeat(40);
  env = {
    DB: makeDb(),
    ENVIRONMENT: "staging",
    AUTH_MODE: "session",
    ALLOWED_ORIGIN: ORIGIN,
    SESSION_SECRET: secret,
    OWNER_KEY_HASH: await hmacHex(secret, OWNER_KEY),
    REVIEWER_KEY_HASH: await hmacHex(secret, REVIEWER_KEY),
    RATE_SALT: "salt",
    INTAKE_TOKEN_HASH: HASH,
    INTAKE_EXPIRES: "2999-01-01",
    ASSETS: { fetch: async () => new Response("private") },
  };
});

type Init = {
  method?: string;
  token?: string | null;
  origin?: string | null;
  type?: string;
  body?: BodyInit;
  ip?: string;
  cookie?: string;
};
const call = (path: string, o: Init = {}) => {
  const method = o.method ?? "GET";
  const headers: Record<string, string> = { "cf-connecting-ip": o.ip ?? "1.1.1.1" };
  if (o.token !== null) headers["authorization"] = `Bearer ${o.token ?? TOKEN}`;
  const origin = o.origin === undefined ? (method === "GET" ? null : ORIGIN) : o.origin;
  if (origin) headers["origin"] = origin;
  if (o.type) headers["content-type"] = o.type;
  if (o.cookie) headers["cookie"] = o.cookie;
  return stagingFetch(
    new Request(`${ORIGIN}${path}`, { method, headers, ...(o.body ? { body: o.body } : {}) }),
    env,
  );
};
const photo = (id: string = crypto.randomUUID(), body: BodyInit = JPEG, o: Init = {}) =>
  call(`/bob-intake/photos/${id}`, { method: "PUT", type: "image/jpeg", body, ...o });
const save = (changes: unknown, done = false, o: Init = {}) =>
  call("/bob-intake/answers", {
    method: "PUT",
    type: "application/json",
    body: JSON.stringify({ changes, done }),
    ...o,
  });
const state = async () => (await (await call("/bob-intake/state")).json()) as any;
const count = (t: string) =>
  (env.DB.raw.prepare(`SELECT COUNT(*) n FROM ${t}`).get() as { n: number }).n;
async function signIn(key: string) {
  const r = await call("/staging/login", {
    method: "POST",
    token: null,
    type: "application/x-www-form-urlencoded",
    body: new URLSearchParams({ password: key }),
  });
  return (r.headers.get("set-cookie") ?? "").split(";")[0]!;
}

describe("intake page: where it exists", () => {
  it("serves the branded page without content values, locked down by CSP", async () => {
    const r = await call("/bob-intake", { token: null });
    expect(r.status).toBe(200);
    const html = await r.text();
    expect(html).toContain("Hey Bob");
    expect(html).toContain("data:image/webp;base64,");
    expect(html).not.toContain("exterior-shine");
    const nonce = /script-src 'nonce-([^']+)'/.exec(r.headers.get("content-security-policy")!)![1]!;
    expect(html).toContain(`<script nonce="${nonce}">`);
    expect(html).not.toContain("__NONCE__");
    expect(html).toContain(INTAKE_SCRIPT);
    for (const s of [INTAKE_SCRIPT, REVIEW_SCRIPT]) expect(() => new Script(s)).not.toThrow();
  });

  it.each([
    ["not staging", { ENVIRONMENT: "production" }],
    ["no token secret", { INTAKE_TOKEN_HASH: "" }],
    ["no expiry", { INTAKE_EXPIRES: "" }],
  ])("is a 404 when %s", async (_n, patch) => {
    Object.assign(env, patch);
    expect((await call("/bob-intake", { token: null })).status).toBe(404);
    expect((await call("/bob-intake/state")).status).toBe(404);
    expect((await photo()).status).toBe(404);
  });

  it("opens no other staging route, even with the link token", async () => {
    for (const p of [
      "/",
      "/api/owner/inquiries",
      "/manager/",
      "/bob-intake2",
      "/intake-review",
      "/intake-review/data",
    ])
      expect((await call(p)).status, p).toBe(401);
    for (const p of ["/bob-intake/", "/bob-intake/other", "/bob-intake/photos/..%2Fmanager"])
      expect((await call(p)).status, p).toBe(404);
  });
});

describe("intake page: auth and limits", () => {
  it("needs the right token, in the header only, and stops repeated guessing", async () => {
    expect((await call("/bob-intake/state", { token: null })).status).toBe(401);
    expect((await call(`/bob-intake/state?token=${TOKEN}`, { token: null })).status).toBe(401);
    for (let i = 2; i < INTAKE_MAX_BAD_TOKENS; i++)
      expect((await call("/bob-intake/state", { token: "x".repeat(43) })).status).toBe(401);
    expect((await call("/bob-intake/state", { token: "x".repeat(43) })).status).toBe(429);
    expect((await call("/bob-intake/state", { ip: "2.2.2.2" })).status).toBe(200);
  });

  it("expires, and works again when renewed", async () => {
    env.INTAKE_EXPIRES = "2020-01-01";
    expect((await call("/bob-intake/state")).status).toBe(410);
    expect((await save({})).status).toBe(410);
    env.INTAKE_EXPIRES = "2999-01-01";
    expect((await call("/bob-intake/state")).status).toBe(200);
  });

  it("refuses writes from another or no origin", async () => {
    for (const origin of ["https://evil.example", null]) {
      expect((await save({ "q:rain": "x" }, false, { origin })).status).toBe(403);
      expect((await photo(undefined, JPEG, { origin })).status).toBe(403);
    }
    expect(count("intake_fields")).toBe(0);
    expect(count("intake_photos")).toBe(0);
  });

  it("checks content type, size and shape", async () => {
    expect((await save({}, false, { type: "text/plain" })).status).toBe(415);
    expect((await save({ "made:up": "x" })).status).toBe(400);
    expect((await save({ "q:rain": "x".repeat(70_000) })).status).toBe(413);
    expect((await photo(undefined, JPEG, { type: "image/png" })).status).toBe(415);
    expect((await photo(undefined, "not a jpeg")).status).toBe(400);
    expect((await photo(undefined, new Uint8Array(INTAKE_MAX_PHOTO_BYTES + 1))).status).toBe(413);
    expect(count("intake_photos")).toBe(0);
  });

  it("strips metadata, ignores a retried upload, and caps the number of photos", async () => {
    const id = crypto.randomUUID();
    expect((await photo(id)).status).toBe(201);
    expect((await photo(id)).status).toBe(201);
    expect(count("intake_photos")).toBe(1);
    expect(count("intake_history")).toBe(1);
    const back = new Uint8Array(await (await call(`/bob-intake/photos/${id}`)).arrayBuffer());
    expect(Buffer.from(back).includes("GPS")).toBe(false);
    for (let i = 1; i < INTAKE_MAX_PHOTOS; i++) expect((await photo()).status).toBe(201);
    expect((await photo()).status).toBe(409);
    expect((await call(`/bob-intake/photos/${id}`, { method: "DELETE" })).status).toBe(200);
    expect((await photo()).status).toBe(201);
    expect((await state()).photos).toHaveLength(INTAKE_MAX_PHOTOS);
    expect(count("intake_photos")).toBe(INTAKE_MAX_PHOTOS + 1); // the removed one is kept
  });
});

describe("rounds and review", () => {
  it("keeps every change, and shows what changed since the owner last reviewed", async () => {
    const id = crypto.randomUUID();
    const car = "price:exterior-shine.car";
    // Test setup blanks the content prices, so the ticked website list is the non-blank suggestion here.
    const tick = "include:express-detail:Rims cleaned";
    expect((await save({ [car]: "", [tick]: "yes" })).status).toBe(200);
    expect(count("intake_history")).toBe(0); // unchanged suggestion
    await save({ "q:rain": "Reschedule", [car]: "90", [tick]: "" }, true);
    await photo(id);
    const owner = await signIn(OWNER_KEY);
    const review = async () =>
      (await (await call("/intake-review/data", { token: null, cookie: owner })).json()) as any;
    let d = await review();
    const of = (f: string) => d.fields.find((x: any) => x.field === f);
    expect(of(car)).toMatchObject({ status: "new", value: "90" });
    expect(of(tick)).toMatchObject({ status: "removed", old: "yes" });
    expect(of("q:rain").status).toBe("new");
    expect(d.photos[0].status).toBe("new");

    await call("/intake-review/reviewed", {
      method: "POST",
      token: null,
      cookie: owner,
      type: "application/json",
      body: JSON.stringify({ seq: d.seq }),
    });
    d = await review();
    expect(d.fields.every((f: any) => f.status === "same")).toBe(true);

    await save({ "q:rain": "Call first" });
    await call(`/bob-intake/photos/${id}`, { method: "DELETE" });
    d = await review();
    expect(of("q:rain")).toMatchObject({ status: "changed", old: "Reschedule" });
    expect(of(car).status).toBe("same");
    expect(d.photos[0].status).toBe("removed");
    expect(d.history.filter((h: any) => h.field === "q:rain")).toHaveLength(2);
    expect((await state()).fields["q:rain"]).toBe("Call first");
    expect((await state()).doneRound).toBe(1);
  });

  it("is for the signed-in owner only, on staging only", async () => {
    const reviewer = await signIn(REVIEWER_KEY);
    const owner = await signIn(OWNER_KEY);
    for (const p of ["/intake-review", "/intake-review/data"]) {
      expect((await call(p, { token: null, cookie: reviewer })).status).toBe(403);
      expect((await call(p, { token: null, cookie: owner })).status).toBe(200);
    }
    const post = { method: "POST", token: null, cookie: owner, type: "application/json" };
    expect(
      (await call("/intake-review/reviewed", { ...post, origin: null, body: '{"seq":1}' })).status,
    ).toBe(403);
    env.ENVIRONMENT = "production";
    expect((await call("/intake-review", { token: null, cookie: owner })).status).toBe(404);
  });
});

describe("intake scripts", () => {
  it("writes the link to the file, gives wrangler only the hash, and renews without a new token", () => {
    const dir = mkdtempSync(join(tmpdir(), "intake-"));
    const sent: Record<string, string> = {};
    const put = (n: string, v: string) => ((sent[n] = v), true);
    const now = Date.parse("2026-01-01T00:00:00Z");
    const r = makeIntakeLink(join(dir, "link.txt"), { put, now });
    const token = readFileSync(r.file, "utf8").trim().split("#")[1]!;
    expect(sent["INTAKE_TOKEN_HASH"]).toBe(createHash("sha256").update(token).digest("hex"));
    expect(sent["INTAKE_EXPIRES"]).toBe("2026-04-01");
    delete sent["INTAKE_TOKEN_HASH"];
    renewIntakeLink({ put, now, days: 10 });
    expect(sent).toEqual({ INTAKE_EXPIRES: "2026-01-11" });
    expect(() => makeIntakeLink("link.txt", { put })).toThrow(/outside/);
    rmSync(dir, { recursive: true, force: true });
  });

  it("exports highlighted answers and photos by round using SELECT only", async () => {
    const dir = mkdtempSync(join(tmpdir(), "intake-"));
    const id = crypto.randomUUID();
    await photo(id);
    await save({ "q:rain": "Call\nfirst", [`caption:${id}`]: "Truck" });
    const r = exportIntake(dir, (sql) => {
      expect(sql.startsWith("SELECT ")).toBe(true);
      return env.DB.raw.prepare(sql).all() as Record<string, unknown>[];
    });
    expect(r.photos).toBe(1);
    const md = readFileSync(join(dir, "intake.md"), "utf8");
    expect(md).toContain("**NEW** What happens if it rains?: (blank) → Call first");
    const file = `001-${id.slice(0, 8)}.jpg`;
    expect(md).toContain(`**NEW** photos/round-1/${file}: Truck`);
    expect(existsSync(join(dir, "photos", "round-1", file))).toBe(true);
    rmSync(dir, { recursive: true, force: true });
  });
});
