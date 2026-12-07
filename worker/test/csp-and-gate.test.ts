import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { REQUIRED_SCHEMA } from "../src/schema";
import { buildCsp, apiOrigin } from "../../scripts/lib/csp.mjs";

/* ------------------------------------------------------------------ Content-Security-Policy */

describe("Content-Security-Policy header string", () => {
  const csp = buildCsp({ apiBase: "https://api.example.com/some/path" });
  const dir = (name: string) =>
    csp
      .split("; ")
      .find((d) => d.startsWith(`${name} `))
      ?.split(" ")
      .slice(1) ?? [];

  it("lets Turnstile load, frame and connect (all three) and nothing else is a wildcard", () => {
    expect(dir("script-src")).toContain("https://challenges.cloudflare.com");
    expect(dir("frame-src")).toEqual(["https://challenges.cloudflare.com"]);
    expect(dir("connect-src")).toContain("https://challenges.cloudflare.com");
    expect(csp).not.toMatch(/(^|\s)\*(\s|;|$)/);
  });
  it("allows the site's own resources, the Worker API origin only (no path), inline hydration scripts", () => {
    expect(dir("default-src")).toEqual(["'self'"]);
    expect(dir("connect-src")).toEqual([
      "'self'",
      "https://api.example.com",
      "https://challenges.cloudflare.com",
    ]);
    expect(dir("script-src")).toContain("'unsafe-inline'");
    expect(dir("img-src")).toEqual(expect.arrayContaining(["'self'", "data:", "blob:"]));
    expect(dir("worker-src")).toEqual(["'self'"]);
    expect(dir("manifest-src")).toEqual(["'self'"]);
  });
  it("blocks framing, plugins and base/form hijacking", () => {
    expect(dir("frame-ancestors")).toEqual(["'none'"]);
    expect(dir("object-src")).toEqual(["'none'"]);
    expect(dir("base-uri")).toEqual(["'self'"]);
    expect(dir("form-action")).toEqual(["'self'"]);
  });
  it("same-origin / invalid / non-http API bases add no extra source", () => {
    for (const b of ["", "not a url", "ftp://x.example", undefined]) {
      expect(apiOrigin(b)).toBe("");
      expect(buildCsp({ apiBase: b as string })).toContain("connect-src 'self' https://challenges");
    }
  });
  it("the build writes it for every path (finalize-static uses the same builder)", () => {
    const src = readFileSync("scripts/finalize-static.mjs", "utf8");
    expect(src).toContain('from "./lib/csp.mjs"');
    expect(src).toMatch(/Content-Security-Policy: \$\{buildCsp\(/);
  });
});

/* ------------------------------------------------------------------ schema gate: the BUILD fails */

describe("schema gate fails the build when the database is behind", () => {
  async function runCli(version: number): Promise<{ code: number | null; out: string }> {
    const server = createServer((_req, res) => {
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          success: true,
          errors: [],
          result: [{ success: true, results: [{ version }] }],
        }),
      );
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as AddressInfo).port;
    try {
      return await new Promise((resolve) => {
        const p = spawn(process.execPath, ["scripts/check-schema-gate.mjs"], {
          env: {
            PATH: process.env["PATH"] ?? "",
            CLOUDFLARE_API_TOKEN: "test-token",
            GATE_API_BASE: `http://127.0.0.1:${port}`,
          },
        });
        let out = "";
        p.stdout.on("data", (d) => (out += d));
        p.stderr.on("data", (d) => (out += d));
        p.on("close", (code) => resolve({ code, out }));
      });
    } finally {
      server.close();
    }
  }

  it("exits non-zero (build fails) when D1 schema < REQUIRED_SCHEMA", async () => {
    const r = await runCli(REQUIRED_SCHEMA - 1);
    expect(r.code).toBe(1);
    expect(r.out).toContain("SCHEMA GATE FAILED");
    expect(r.out).not.toContain("test-token");
  });
  it("exits 0 when the database is at REQUIRED_SCHEMA", async () => {
    expect((await runCli(REQUIRED_SCHEMA)).code).toBe(0);
  });
  it("exits 2 with NO credentials and no flags: the gate is never silently skipped (strict is the default)", async () => {
    const code = await new Promise<number | null>((resolve) => {
      const p = spawn(process.execPath, ["scripts/check-schema-gate.mjs"], {
        env: { PATH: process.env["PATH"] ?? "" },
      });
      p.on("close", resolve);
    });
    expect(code).toBe(2);
  });
  it("the local opt-out exits 0 loudly, and is refused (exit 2) under CI / Workers Builds", async () => {
    const run = (env: Record<string, string>) =>
      new Promise<{ code: number | null; out: string }>((resolve) => {
        const p = spawn(process.execPath, ["scripts/check-schema-gate.mjs"], {
          env: { PATH: process.env["PATH"] ?? "", GATE_ALLOW_UNVERIFIED: "true", ...env },
        });
        let out = "";
        p.stdout.on("data", (d) => (out += d));
        p.stderr.on("data", (d) => (out += d));
        p.on("close", (code) => resolve({ code, out }));
      });
    const local = await run({});
    expect(local.code).toBe(0);
    expect(local.out).toMatch(/UNVERIFIED BUILD/);
    expect((await run({ WORKERS_CI: "1" })).code).toBe(2);
    expect((await run({ CI: "true" })).code).toBe(2);
  });
  it("is the FIRST step of `npm run build:staging` (the Workers Builds build command)", () => {
    const src = readFileSync("scripts/build-staging.mjs", "utf8");
    const steps = [...src.matchAll(/\[process\.execPath, \["scripts\/([\w.-]+)"/g)].map(
      (m) => m[1],
    );
    expect(steps[0]).toBe("check-schema-gate.mjs");
    expect(steps).toContain("finalize-static.mjs");
    expect(JSON.parse(readFileSync("package.json", "utf8")).scripts["build:staging"]).toBe(
      "node scripts/build-staging.mjs",
    );
  });
});
