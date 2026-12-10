import { describe, expect, it, vi } from "vitest";
import { createLiveOwnerScheduling, createLivePublicScheduling } from "@/features/scheduling/live";
import { SchedulingApiError } from "@/features/scheduling/types";
import { describeSchedulingError } from "@/features/scheduling/hooks";
import { AuthError } from "@/features/manager/source";

function mock(reply: unknown = { ok: true }, status = 200) {
  const f = vi.fn(
    async (_url: string | URL | Request, _init?: RequestInit) =>
      new Response(JSON.stringify(reply), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
  );
  return f;
}
const lastCall = (f: ReturnType<typeof mock>) => {
  const [url, init] = f.mock.calls.at(-1)!;
  return {
    url: String(url),
    method: init?.method,
    body: init?.body ? JSON.parse(String(init.body)) : undefined,
    init,
  };
};

describe("live owner client", () => {
  const run = async (
    reply: unknown,
    fn: (c: ReturnType<typeof createLiveOwnerScheduling>) => Promise<unknown>,
  ) => {
    const f = mock(reply);
    await fn(
      createLiveOwnerScheduling({ base: "https://x.test", fetcher: f as unknown as typeof fetch }),
    );
    return lastCall(f);
  };
  it("uses the documented endpoints, methods and bodies", async () => {
    let c = await run({ ok: true, schedule: {} }, (s) => s.getSchedule("2026-12-07", "2026-12-13"));
    expect([c.url, c.method]).toEqual([
      "https://x.test/api/owner/schedule?from=2026-12-07&to=2026-12-13",
      "GET",
    ]);
    expect(c.init?.credentials).toBe("same-origin");
    expect((c.init?.headers as Record<string, string>)["X-Requested-With"]).toBeUndefined();

    const input = {
      localDate: "d",
      startTime: "10:00",
      vehicle: "v",
      service: "s",
      idempotencyKey: "k",
    };
    c = await run({ ok: true, appointment: {} }, (s) => s.createPrivate(input));
    expect([c.url, c.method, c.body]).toEqual([
      "https://x.test/api/owner/appointments",
      "POST",
      input,
    ]);
    expect((c.init?.headers as Record<string, string>)["X-Requested-With"]).toBe("manager");

    c = await run({ ok: true, appointment: {} }, (s) => s.updateAppointment("a 1", { notes: "n" }));
    expect([c.url, c.method]).toEqual(["https://x.test/api/owner/appointments/a%201", "PATCH"]);
    c = await run({ ok: true, appointment: {} }, (s) => s.cancelAppointment("a1"));
    expect([c.url, c.method]).toEqual(["https://x.test/api/owner/appointments/a1/cancel", "POST"]);
    c = await run({ ok: true, appointment: {} }, (s) =>
      s.completeAppointment("a1", { amountCents: null, idempotencyKey: "k" }),
    );
    expect([c.url, c.body]).toEqual([
      "https://x.test/api/owner/appointments/a1/complete",
      { amountCents: null, idempotencyKey: "k" },
    ]);
    c = await run({ ok: true, appointment: {} }, (s) => s.moveAppointment("a1", 2));
    expect([c.url, c.body]).toEqual([
      "https://x.test/api/owner/appointments/a1/move",
      { slotIndex: 2 },
    ]);
    c = await run({ ok: true, appointment: {} }, (s) =>
      s.blockTime({ localDate: "d", startTime: "1", endTime: "2", idempotencyKey: "k" }),
    );
    expect(c.url).toBe("https://x.test/api/owner/blocks");
    c = await run({ ok: true, visits: [] }, (s) => s.listVisits("p-1"));
    expect(c.url).toBe("https://x.test/api/owner/visits?partnerId=p-1");
    c = await run({ ok: true, visits: [] }, (s) => s.listVisits());
    expect(c.url).toBe("https://x.test/api/owner/visits");
    c = await run({ ok: true, visit: {} }, (s) => s.getVisit("v1"));
    expect([c.url, c.method]).toEqual(["https://x.test/api/owner/visits/v1", "GET"]);
    c = await run({ ok: true, slots: [], conflicts: [] }, (s) => s.previewVisit({} as never));
    expect([c.url, c.method]).toEqual(["https://x.test/api/owner/visits/preview", "POST"]);
    c = await run({ ok: true, visit: {} }, (s) => s.createVisit({} as never));
    expect([c.url, c.method]).toEqual(["https://x.test/api/owner/visits", "POST"]);
    c = await run({ ok: true, visit: {} }, (s) => s.updateVisit("v1", { startTime: "1" }));
    expect([c.url, c.method]).toEqual(["https://x.test/api/owner/visits/v1", "PATCH"]);
    for (const [fn, path] of [
      ["confirmVisit", "confirm"],
      ["closeVisit", "close"],
      ["cancelVisit", "cancel"],
    ] as const) {
      c = await run({ ok: true, visit: {} }, (s) => s[fn]("v1"));
      expect([c.url, c.method]).toEqual([`https://x.test/api/owner/visits/v1/${path}`, "POST"]);
    }
    c = await run({ ok: true, appointment: {} }, (s) =>
      s.addManualReservation("v1", { slotIndex: 1, vehicle: "v", idempotencyKey: "k" }),
    );
    expect([c.url, c.method]).toEqual(["https://x.test/api/owner/visits/v1/reservations", "POST"]);
    c = await run({ ok: true, settings: {} }, (s) => s.getCommunitySettings("p-1"));
    expect([c.url, c.method]).toEqual(["https://x.test/api/owner/partners/p-1/community", "GET"]);
    c = await run({ ok: true, settings: {} }, (s) =>
      s.saveCommunitySettings("p-1", { publicName: "N" }),
    );
    expect([c.method, c.body]).toEqual(["PATCH", { publicName: "N" }]);
    c = await run({ ok: true, settings: {} }, (s) => s.activateCommunity("p-1"));
    expect([c.url, c.method]).toEqual([
      "https://x.test/api/owner/partners/p-1/community/activate",
      "POST",
    ]);
    c = await run({ ok: true, service: null }, (s) => s.getCommunityService());
    expect([c.url, c.method]).toEqual(["https://x.test/api/owner/community-service", "GET"]);
    c = await run({ ok: true, service: {} }, (s) => s.saveCommunityService({ name: "x" } as never));
    expect([c.url, c.method]).toEqual(["https://x.test/api/owner/community-service", "PUT"]);
  });
  it("unwraps results", async () => {
    const f = mock({ ok: true, service: null });
    const s = createLiveOwnerScheduling({ fetcher: f as unknown as typeof fetch });
    expect(await s.getCommunityService()).toBeNull();
    const g = mock({ ok: true, slots: [1], conflicts: ["c"], extra: 1 });
    expect(
      await createLiveOwnerScheduling({ fetcher: g as unknown as typeof fetch }).previewVisit(
        {} as never,
      ),
    ).toEqual({
      slots: [1],
      conflicts: ["c"],
    });
  });
  it("maps {ok:false} replies to SchedulingApiError, whatever the HTTP status", async () => {
    const f = mock({ ok: false, code: "slot_taken", message: "taken" }, 409);
    const s = createLiveOwnerScheduling({ fetcher: f as unknown as typeof fetch });
    await expect(s.moveAppointment("a", 1)).rejects.toMatchObject({
      code: "slot_taken",
      message: "taken",
    });
    await expect(s.moveAppointment("a", 1)).rejects.toBeInstanceOf(SchedulingApiError);
    const g = mock({ ok: false, code: "weird", message: "" }, 500);
    await expect(
      createLiveOwnerScheduling({ fetcher: g as unknown as typeof fetch }).getVisit("a"),
    ).rejects.toMatchObject({
      code: "invalid",
    });
  });
  it("treats an expired Access session as AuthError and network failure as a plain error", async () => {
    const auth = vi.fn(async () => new Response("<html>", { status: 401 }));
    await expect(
      createLiveOwnerScheduling({ fetcher: auth as unknown as typeof fetch }).getVisit("a"),
    ).rejects.toBeInstanceOf(AuthError);
    const down = vi.fn(async () => {
      throw new TypeError("fail");
    });
    await expect(
      createLiveOwnerScheduling({ fetcher: down as unknown as typeof fetch }).getVisit("a"),
    ).rejects.toThrow("network");
  });
});

describe("live public client", () => {
  it("uses the documented endpoints and attaches the Turnstile token", async () => {
    const f = mock({ ok: true, settings: {} });
    const s = createLivePublicScheduling({
      base: "",
      fetcher: f as unknown as typeof fetch,
      turnstile: async () => "tok",
    });
    await s.getCommunity("c/1");
    expect([lastCall(f).url, lastCall(f).method]).toEqual(["/api/public/community/c%2F1", "GET"]);
    f.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true, community: { name: "n" }, visit: { v: 1 } })),
    );
    expect(await s.getVisit("c1", "v1")).toEqual({ community: { name: "n" }, visit: { v: 1 } });
    expect(lastCall(f).url).toBe("/api/public/community/c1/visits/v1");

    f.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, ref: "R" })));
    const input = { slotIndex: 1, name: "n", phone: "p", vehicle: "v", requestId: "r1" };
    expect(await s.requestSlot("c1", "v1", input)).toEqual({ ref: "R" });
    const c = lastCall(f);
    expect([c.url, c.method]).toEqual(["/api/public/community/c1/visits/v1/requests", "POST"]);
    expect(c.body).toEqual({ ...input, turnstileToken: "tok" });
    expect((c.init?.headers as Record<string, string>)["X-Requested-With"]).toBeUndefined();

    f.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, ref: "R" })));
    expect(await s.getStatus("secret")).toEqual({ ref: "R" });
    expect([lastCall(f).url, lastCall(f).method, lastCall(f).body]).toEqual([
      "/api/public/status",
      "POST",
      { token: "secret" },
    ]);
  });
  it("maps rate limiting and errors", async () => {
    const f = mock({ ok: false, code: "rate_limited", message: "" }, 429);
    const s = createLivePublicScheduling({ fetcher: f as unknown as typeof fetch });
    await expect(s.getStatus("t")).rejects.toMatchObject({ code: "rate_limited" });
    const plain429 = vi.fn(async () => new Response("slow down", { status: 429 }));
    await expect(
      createLivePublicScheduling({ fetcher: plain429 as unknown as typeof fetch }).getStatus("t"),
    ).rejects.toMatchObject({ code: "rate_limited" });
  });
  it("carries the server's Retry-After seconds on a 429 (JSON or plain body)", async () => {
    const json = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: false, code: "rate_limited", message: "" }), {
          status: 429,
          headers: { "Content-Type": "application/json", "Retry-After": "600" },
        }),
    );
    await expect(
      createLivePublicScheduling({ fetcher: json as unknown as typeof fetch }).getStatus("t"),
    ).rejects.toMatchObject({ code: "rate_limited", retryAfterSec: 600 });
    const plain = vi.fn(
      async () => new Response("slow", { status: 429, headers: { "Retry-After": "120" } }),
    );
    await expect(
      createLivePublicScheduling({ fetcher: plain as unknown as typeof fetch }).getStatus("t"),
    ).rejects.toMatchObject({ code: "rate_limited", retryAfterSec: 120 });
  });
});

describe("describeSchedulingError", () => {
  it("returns plain English", () => {
    expect(describeSchedulingError(new SchedulingApiError("slot_taken", ""))).toBe(
      "That time has just been taken. Please choose another available appointment.",
    );
    expect(describeSchedulingError(new SchedulingApiError("deadline_passed", ""))).toMatch(
      /deadline/,
    );
    expect(
      describeSchedulingError(new SchedulingApiError("conflict", "That time overlaps X.")),
    ).toBe("That time overlaps X.");
    expect(describeSchedulingError(new AuthError("session"))).toMatch(/sign-in/);
    expect(describeSchedulingError(new Error("network"))).toMatch(/connection/);
  });
});
