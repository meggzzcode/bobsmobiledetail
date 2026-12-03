// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { vapidAuthHeader } from "../src/push";
import { scanPublicOutput, DEFAULT_PACK } from "../../scripts/scan-public-output.mjs";
import { normalizePhone, toE164 } from "../../scripts/phone.mjs";
import { smsHref, telHref, toE164 as sharedToE164, usPhone } from "../../src/shared/phone";
import { normalizePhone as dedupePhone } from "../../src/shared/normalize";

/* ------------------------------------------------------------------ (G) E.164 */

describe("toE164", () => {
  it.each([
    ["(770) 555-0100", "+17705550100"],
    ["770-555-0100", "+17705550100"],
    ["770.555.0100", "+17705550100"],
    ["7705550100", "+17705550100"],
    ["1 770 555 0100", "+17705550100"],
    ["17705550100", "+17705550100"],
    ["+1 (770) 555-0100", "+17705550100"],
    ["  +1-770-555-0100  ", "+17705550100"],
    ["(770) 555‑0100".replace("‑", "-"), "+17705550100"],
  ])("%j -> %s", (input, out) => expect(toE164(input)).toBe(out));

  it.each([
    "",
    "   ",
    "12345",
    "555-0100", // 7 digits: no area code, nothing is guessed
    "770555010", // 9 digits
    "770555010012", // 12 digits
    "27705550100", // 11 digits not starting with 1
    "(070) 555-0100", // impossible area code
    "(770) 155-0100", // impossible exchange
    "+44 20 7946 0958", // not US
    "770-555-0100 ext 12", // extension: would change the number
    "call me",
  ])("%j -> null (no link is fabricated)", (input) => expect(toE164(input)).toBeNull());

  it("never throws on odd input", () => {
    for (const v of [null, undefined, 7705550100, {}, [], NaN])
      expect(() => toE164(v)).not.toThrow();
    expect(toE164(7705550100)).toBe("+17705550100");
    expect(toE164(null)).toBeNull();
  });

  it("keeps display formatting separate, and the helper is shared", () => {
    expect(normalizePhone("770.555.0100")?.display).toBe("(770) 555-0100");
    expect(usPhone("+17705550100")?.display).toBe("(770) 555-0100");
    expect(sharedToE164).toBe(toE164);
    expect(telHref("(770) 555-0100")).toBe("tel:+17705550100");
    expect(smsHref("(770) 555-0100")).toBe("sms:+17705550100");
    expect(telHref("12345")).toBeNull();
    expect(smsHref("")).toBeNull();
  });

  it("agrees with the duplicate-detection key for every valid number", () => {
    for (const raw of ["(770) 555-0100", "+1 770.555.0100", "17705550100"])
      expect(toE164(raw)).toBe(`+1${dedupePhone(raw)}`);
  });

  it("the business phone derivation yields E.164 for tel:/sms:", async () => {
    const biz = JSON.parse(readFileSync("src/content/business.json", "utf8")) as { phone: string };
    const e = normalizePhone(biz.phone)?.e164;
    expect(e).toMatch(/^\+1[2-9]\d{2}[2-9]\d{6}$/);
    const { business } = await import("../../src/content/index");
    expect(business.phoneE164).toBe(e);
  });
});

/* ------------------------------------------------------------------ (I) VAPID generator matches push.ts */

describe("scripts/generate-vapid.mjs", () => {
  const run = () =>
    execFileSync(process.execPath, ["scripts/generate-vapid.mjs", "--stdout"], {
      encoding: "utf8",
    });
  const parse = (out: string) => {
    const pub = /^VAPID_PUBLIC_KEY=(\S+)$/m.exec(out)?.[1] ?? "";
    const jwkLine = out.trim().split("\n").pop() ?? "";
    return { pub, jwkLine, jwk: JSON.parse(jwkLine) as JsonWebKey };
  };

  it("prints a public key and a private JWK in the exact shape the Worker expects", async () => {
    const { pub, jwkLine, jwk } = parse(run());
    // public key: base64url of a 65-byte uncompressed P-256 point
    expect(pub).toMatch(/^[A-Za-z0-9_-]{87}$/);
    const raw = Buffer.from(pub, "base64url");
    expect(raw.length).toBe(65);
    expect(raw[0]).toBe(4);
    // private JWK: EC P-256 with a private part, single line
    expect(jwk).toMatchObject({ kty: "EC", crv: "P-256" });
    expect(typeof jwk.d).toBe("string");
    expect(jwkLine.includes("\n")).toBe(false);
    // the public key matches the private JWK's x/y
    expect(Buffer.from(jwk.x!, "base64url").equals(raw.subarray(1, 33))).toBe(true);
    expect(Buffer.from(jwk.y!, "base64url").equals(raw.subarray(33))).toBe(true);

    // push.ts accepts it as VAPID_PRIVATE_JWK and signs a header a push service can verify with the public key
    const endpoint = "https://push.example.net/send/abc";
    const header = await vapidAuthHeader(endpoint, {
      VAPID_PRIVATE_JWK: jwkLine,
      VAPID_PUBLIC_KEY: pub,
      VAPID_SUBJECT: "mailto:owner@example.com",
    });
    const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=(\S+)$/.exec(header);
    expect(m).not.toBeNull();
    const [, h, p, s, k] = m!;
    expect(k).toBe(pub);
    const key = await crypto.subtle.importKey(
      "raw",
      raw,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const ok = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      Buffer.from(s!, "base64url"),
      new TextEncoder().encode(`${h}.${p}`),
    );
    expect(ok).toBe(true);
    const claims = JSON.parse(Buffer.from(p!, "base64url").toString());
    expect(claims.aud).toBe("https://push.example.net");
    expect(claims.sub).toBe("mailto:owner@example.com");
  });

  it("generates a different pair every run", () => {
    expect(parse(run()).pub).not.toBe(parse(run()).pub);
  });

  it("names the secret exactly as the Worker reads it", () => {
    const out = run();
    const types = readFileSync("worker/src/types.ts", "utf8");
    for (const name of ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_JWK", "VAPID_SUBJECT"]) {
      expect(types).toContain(name);
    }
    expect(out).toContain("VAPID_PRIVATE_JWK");
    expect(out).not.toContain("VAPID_PRIVATE_KEY");
  });

  it("refuses to print a private key into a pipe unless --stdout is given, and writes no file", () => {
    const r = spawnSync(process.execPath, ["scripts/generate-vapid.mjs"], { encoding: "utf8" });
    expect(r.status).toBe(2);
    expect(r.stdout).toBe("");
    expect(r.stderr).toMatch(/Refusing/);
    expect(readFileSync("scripts/generate-vapid.mjs", "utf8")).not.toMatch(
      /writeFile|appendFile|createWriteStream/,
    );
  });

  it("the repository ignores key material by name", () => {
    const ig = readFileSync(".gitignore", "utf8");
    for (const p of ["vapid*", "*.jwk", "*.pem"]) expect(ig).toContain(p);
  });
});

/* ------------------------------------------------------------------ (J) public output scan */

describe("scripts/scan-public-output.mjs", () => {
  const pack = JSON.parse(readFileSync(DEFAULT_PACK, "utf8")) as {
    prospects: {
      organization: string;
      address: string;
      publicPhone: string | null;
      phoneNote: string;
    }[];
  };
  function out(files: Record<string, string>) {
    const dir = mkdtempSync(join(tmpdir(), "scan-"));
    for (const [name, body] of Object.entries(files)) {
      const p = join(dir, name);
      mkdirSync(join(p, ".."), { recursive: true });
      writeFileSync(p, body);
    }
    return dir;
  }
  const rules = (dir: string) => scanPublicOutput({ dir }).map((f) => `${f.file}: ${f.rule}`);

  it("passes a clean build", () => {
    const dir = out({
      "index.html": "<html><body>Bob's Mobile Detail (770) 546-4494 Paulding County</body></html>",
      "assets/app.js": "const sample = { org: 'Example Apartments' };",
    });
    expect(rules(dir)).toEqual([]);
  });

  it("flags real prospect names, addresses and phones (any phone formatting) without printing them", () => {
    const p = pack.prospects[0]!;
    const phone = /\(?\d{3}\)?[\s.-]*\d{3}[\s.-]*\d{4}/.exec(p.phoneNote)![0];
    const d = phone.replace(/\D/g, "");
    const dir = out({
      "assets/a.js": `x("${p.organization}")`,
      "assets/b.js": `x("${p.address}")`,
      "assets/c.html": `<a href="tel:+1${d}">call</a> ${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`,
    });
    const found = scanPublicOutput({ dir });
    const text = JSON.stringify(found);
    expect(found.map((f) => f.file).sort()).toEqual([
      "assets/a.js",
      "assets/b.js",
      "assets/c.html",
    ]);
    expect(text).not.toContain(p.organization);
    expect(text).not.toContain(p.address);
    expect(text).not.toContain(d);
  });

  it("flags the pack file itself and its packId, but not the business's own phone", () => {
    const dir = out({
      "pack.json": JSON.stringify({ packId: "bobs-mobile-detail" }),
      "assets/x.js": 'var p={"packId":"bobs-mobile-detail"}',
    });
    const r = rules(dir);
    expect(r).toContain("pack.json: growth pack file in public output");
    expect(r.some((x) => x.startsWith("assets/x.js: pack marker"))).toBe(true);
  });

  it("flags secret-like material and secret variable names", () => {
    const jwk = JSON.stringify({ kty: "EC", crv: "P-256", d: "A".repeat(43), x: "x", y: "y" });
    const dir = out({
      "assets/k.js": `var j=${jwk}`,
      "assets/p.txt": "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----",
      "assets/t.js": `var t="ghp_${"a".repeat(36)}"`,
      "assets/n.js": "process.env.VAPID_PRIVATE_JWK",
      ".dev.vars": "TURNSTILE_SECRET=x",
      "keys.jwk": "{}",
    });
    const r = rules(dir).join("\n");
    expect(r).toMatch(/assets\/k\.js: secret-like: private JWK/);
    expect(r).toMatch(/assets\/p\.txt: secret-like: private key block/);
    expect(r).toMatch(/assets\/t\.js: secret-like: GitHub token/);
    expect(r).toMatch(/assets\/n\.js: secret variable name: VAPID_PRIVATE_JWK/);
    expect(r).toMatch(/\.dev\.vars: secret\/credential file/);
    expect(r).toMatch(/keys\.jwk: secret\/credential file/);
    expect(r).not.toContain("ghp_");
  });

  it("a PUBLIC JWK (no private part) and a Turnstile SITE key are not flagged", () => {
    const dir = out({
      "assets/a.js": `var k=${JSON.stringify({ kty: "EC", crv: "P-256", x: "x", y: "y" })};var s="1x00000000000000000000AA"`,
    });
    expect(rules(dir)).toEqual([]);
  });

  it("the CLI exits 1 on findings, 0 when clean, 2 when the output is missing", () => {
    const bad = out({ "pack.json": "{}" });
    const good = out({ "index.html": "ok" });
    const run = (d: string) =>
      spawnSync(process.execPath, ["scripts/scan-public-output.mjs", d], { encoding: "utf8" });
    expect(run(bad).status).toBe(1);
    expect(run(good).status).toBe(0);
    expect(run(join(tmpdir(), "definitely-missing-dir")).status).toBe(2);
  });

  it("is wired into npm as check:public-output", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts["check:public-output"]).toBe("node scripts/scan-public-output.mjs");
  });

  it("the real build output (when present) is clean: the pack ships only inside the Worker bundle", () => {
    if (!existsSync(".output/public")) return; // build first: npm run build:static
    expect(rules(".output/public")).toEqual([]);
  });
});
