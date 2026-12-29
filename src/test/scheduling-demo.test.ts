import { beforeEach, describe, expect, it } from "vitest";
import {
  DEMO_FIXTURE_COMMUNITY_ID,
  DEMO_FIXTURE_NOTE,
  DEMO_FIXTURE_PUBLIC_VISITS,
  DEMO_FIXTURE_TOKENS,
  demoOwnerScheduling as owner,
  demoPublicScheduling as pub,
  resetDemoScheduling,
  setDemoClock,
} from "@/features/scheduling/demo";
import { SchedulingApiError } from "@/features/scheduling/types";
import type { ResidentRequestInput, VisitWithAppointments } from "@/shared/scheduling-types";
import { inquirySource, resetManager } from "@/features/manager/store";

let now = new Date("2026-12-07T15:00:00.000Z"); // Mon 10:00 Georgia
let k = 0;
const key = () => `k${++k}`;
const code = async (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e) => (e instanceof SchedulingApiError ? e.code : `other:${String(e)}`),
  );

beforeEach(() => {
  now = new Date("2026-12-07T15:00:00.000Z");
  setDemoClock(() => now);
  resetManager();
  resetDemoScheduling();
});

const service = {
  name: "Express Refresh",
  description: "x",
  suitability: "",
  priceCents: 6500,
  durationMin: 45,
  bufferMin: 15,
  setupMin: 0,
  packMin: 0,
};
const visitInput = (over: Record<string, unknown> = {}) => ({
  partnerId: "p-207",
  localDate: "2026-12-17",
  startTime: "12:00",
  endTime: "16:00",
  deadlineLocalDate: "2026-12-15",
  deadlineTime: "12:00",
  service,
  idempotencyKey: key(),
  ...over,
});
const req = (
  slotIndex: number,
  over: Partial<ResidentRequestInput> = {},
): ResidentRequestInput => ({
  slotIndex,
  name: "Zed Typed",
  phone: "(770) 555-0999",
  vehicle: "Typed Car",
  suitableConfirmed: true,
  requestId: key(),
  ...over,
});
const newVisit = async (over: Record<string, unknown> = {}) => owner.createVisit(visitInput(over));
const COMMUNITY = DEMO_FIXTURE_COMMUNITY_ID;

describe("fixtures", () => {
  it("are labelled and cover the required states", async () => {
    expect(DEMO_FIXTURE_NOTE).toMatch(/fictional/);
    const visits = await owner.listVisits();
    expect(visits.map((v) => v.status).sort()).toEqual(["closed", "confirmed", "proposed"]);
    const proposed = visits.find((v) => v.status === "proposed")!;
    expect(proposed.appointments.filter((a) => a.status === "requested")).toHaveLength(2);
    expect(proposed.available).toBe(2);
    const s = await owner.getSchedule("2026-12-07", "2026-12-13");
    expect(s.appointments.filter((a) => a.kind === "private").length).toBeGreaterThanOrEqual(3);
    expect((await owner.getCommunitySettings("p-207")).communityId).toBe(COMMUNITY);
    expect((await owner.getCommunitySettings("p-188")).enabled).toBe(false);
    expect(await owner.getCommunityService()).not.toBeNull();
    for (const a of s.appointments) if (a.phone) expect(a.phone).toMatch(/555-01\d\d/);
  });
});

describe("overlap rules (half-open)", () => {
  const priv = (start: string, end: string, date = "2026-12-20") => ({
    localDate: date,
    startTime: start,
    endTime: end,
    vehicle: "Car",
    service: "Wash",
    newCustomer: { name: "Pat Sample", phone: "(770) 555-0150" },
    idempotencyKey: key(),
  });
  it("rejects overlaps, allows adjacent", async () => {
    await owner.createPrivate(priv("10:00", "11:00"));
    expect(await code(owner.createPrivate(priv("10:30", "11:30")))).toBe("conflict");
    expect(await code(owner.createPrivate(priv("09:00", "10:01")))).toBe("conflict");
    expect(await code(owner.createPrivate(priv("11:00", "12:00")))).toBe("ok");
    expect(await code(owner.createPrivate(priv("09:00", "10:00")))).toBe("ok");
  });
  it("blocks and visits protect time both ways", async () => {
    await owner.blockTime({
      localDate: "2026-12-20",
      startTime: "10:00",
      endTime: "12:00",
      idempotencyKey: key(),
    });
    expect(await code(owner.createPrivate(priv("11:00", "12:30")))).toBe("conflict");
    const v = await newVisit();
    expect(await code(owner.createPrivate(priv("11:00", "12:30", "2026-12-17")))).toBe("conflict");
    expect(await code(owner.createPrivate(priv("16:00", "17:00", "2026-12-17")))).toBe("ok");
    expect(await code(newVisit({ startTime: "15:00", endTime: "17:00" }))).toBe("conflict");
    const preview = await owner.previewVisit(visitInput({ startTime: "15:00", endTime: "17:00" }));
    expect(preview.conflicts.length).toBeGreaterThan(0);
    expect(v.slots).toHaveLength(4);
  });
  it("a canceled appointment frees its time; moving checks overlap", async () => {
    const a = await owner.createPrivate(priv("10:00", "11:00"));
    await owner.cancelAppointment(a.id);
    expect(await code(owner.createPrivate(priv("10:00", "11:00")))).toBe("ok");
    const b = await owner.createPrivate(priv("13:00", "14:00"));
    expect(
      await code(owner.updateAppointment(b.id, { startTime: "10:30", endTime: "11:30" })),
    ).toBe("conflict");
    const moved = await owner.updateAppointment(b.id, { startTime: "14:00", endTime: "15:00" });
    expect(moved.startAt).toBe("2026-12-20T19:00:00.000Z");
  });
  it("private create is idempotent and links one customer per phone", async () => {
    const input = priv("10:00", "11:00");
    const [a, b] = await Promise.all([owner.createPrivate(input), owner.createPrivate(input)]);
    expect(a.id).toBe(b.id);
    await owner.createPrivate({
      ...priv("12:00", "13:00"),
      newCustomer: { name: "Pat Sample", phone: "+1 770 555 0150" },
    });
    expect(
      inquirySource.list().filter((i) => i.phone.includes("0150") || i.phone.includes("0150")),
    ).toHaveLength(1);
  });
  it("DST: nonexistent and ambiguous wall-clock times are refused; slots follow real time", async () => {
    expect(await code(owner.createPrivate(priv("02:30", "03:30", "2027-03-14")))).toBe("invalid");
    expect(await code(owner.createPrivate(priv("01:30", "02:30", "2026-11-01")))).toBe("invalid");
    const p = await owner.previewVisit(
      visitInput({
        localDate: "2027-03-14",
        startTime: "12:00",
        endTime: "13:00",
        deadlineLocalDate: "2027-03-12",
      }),
    );
    expect(p.slots[0]!.startAt).toBe("2027-03-14T16:00:00.000Z"); // EDT after spring forward
  });
});

describe("community requests", () => {
  const open = async () => {
    const v = await newVisit();
    return { v, pid: v.publicId };
  };
  it("competing requests: exactly one wins the slot", async () => {
    const { pid } = await open();
    const r = await Promise.all([
      code(pub.requestSlot(COMMUNITY, pid, req(0))),
      code(pub.requestSlot(COMMUNITY, pid, req(0))),
    ]);
    expect(r.sort()).toEqual(["ok", "slot_taken"]);
  });
  it("public vs manual race: loser gets slot_taken", async () => {
    const { v, pid } = await open();
    const r = await Promise.all([
      code(pub.requestSlot(COMMUNITY, pid, req(1))),
      code(
        owner.addManualReservation(v.id, {
          slotIndex: 1,
          vehicle: "Car",
          newCustomer: { name: "Manual Sample", phone: "(770) 555-0151" },
          idempotencyKey: key(),
        }),
      ),
    ]);
    expect(r.sort()).toEqual(["ok", "slot_taken"]);
    expect((await owner.getVisit(v.id)).reserved).toBe(1);
  });
  it("requestId retry is idempotent", async () => {
    const { v, pid } = await open();
    const input = req(2);
    const a = await pub.requestSlot(COMMUNITY, pid, input);
    const b = await pub.requestSlot(COMMUNITY, pid, input);
    expect(b).toEqual(a);
    expect((await owner.getVisit(v.id)).reserved).toBe(1);
    expect(a.status).toBe("requested");
  });
  it("validates input", async () => {
    const { pid } = await open();
    expect(await code(pub.requestSlot(COMMUNITY, pid, req(9)))).toBe("invalid");
    expect(await code(pub.requestSlot(COMMUNITY, pid, req(0, { phone: "123" })))).toBe("invalid");
    expect(await code(pub.requestSlot(COMMUNITY, pid, req(0, { name: " " })))).toBe("invalid");
    expect(await code(pub.requestSlot("nope", pid, req(0)))).toBe("not_found");
    // The sample service lists vehicle limits, so the resident must confirm suitability.
    expect(
      await code(
        pub.requestSlot(
          COMMUNITY,
          DEMO_FIXTURE_PUBLIC_VISITS.proposed,
          req(2, { suitableConfirmed: false }),
        ),
      ),
    ).toBe("invalid");
  });
  it("confirm confirms every request once; second confirm is refused; later bookings are auto-confirmed", async () => {
    const { v, pid } = await open();
    const a = await pub.requestSlot(COMMUNITY, pid, req(0));
    const b = await pub.requestSlot(COMMUNITY, pid, req(1));
    expect([a.status, b.status]).toEqual(["requested", "requested"]);
    const c = await owner.confirmVisit(v.id);
    expect(c.status).toBe("confirmed");
    expect(c.appointments.every((x) => x.status === "confirmed")).toBe(true);
    expect(await code(owner.confirmVisit(v.id))).toBe("bad_state");
    const late = await pub.requestSlot(COMMUNITY, pid, req(2));
    expect(late.status).toBe("confirmed");
    expect((await pub.getStatus(a.statusToken)).status).toBe("confirmed");
  });
  it("early confirm: a visit with a single request can be confirmed", async () => {
    const { v, pid } = await open();
    await pub.requestSlot(COMMUNITY, pid, req(3));
    const c = await owner.confirmVisit(v.id);
    expect(c.appointments).toHaveLength(1);
    expect(c.appointments[0]!.status).toBe("confirmed");
  });
  it("close without confirming: requests do not proceed and booking stops", async () => {
    const { v, pid } = await open();
    const a = await pub.requestSlot(COMMUNITY, pid, req(0));
    const closed = await owner.closeVisit(v.id);
    expect(closed.closeReason).toBe("owner_closed");
    expect(closed.appointments[0]!.status).toBe("not_proceeding");
    expect(await code(pub.requestSlot(COMMUNITY, pid, req(1)))).toBe("visit_closed");
    expect(await code(owner.confirmVisit(v.id))).toBe("bad_state");
    const st = await pub.getStatus(a.statusToken);
    expect(st.status).toBe("not_proceeding");
    expect(st.visitStatus).toBe("closed");
  });
  it("deadline expiry is lazy and uses the injected clock", async () => {
    const { v, pid } = await open();
    const a = await pub.requestSlot(COMMUNITY, pid, req(0));
    now = new Date("2026-12-15T17:00:00.000Z"); // 12:00 EST deadline reached
    expect(await code(pub.requestSlot(COMMUNITY, pid, req(1)))).toBe("deadline_passed");
    const after = await owner.getVisit(v.id);
    expect(after.status).toBe("closed");
    expect(after.closeReason).toBe("deadline");
    expect(after.appointments[0]!.status).toBe("not_proceeding");
    const st = await pub.getStatus(a.statusToken);
    expect(st.visitStatus).toBe("expired");
    expect((await pub.getVisit(COMMUNITY, pid)).visit.bookingOpen).toBe(false);
  });
  it("a confirmed visit stops taking requests after the deadline", async () => {
    const { v, pid } = await open();
    await owner.confirmVisit(v.id);
    expect((await pub.getVisit(COMMUNITY, pid)).visit.bookingOpen).toBe(true);
    now = new Date("2026-12-16T00:00:00.000Z");
    expect(await code(pub.requestSlot(COMMUNITY, pid, req(0)))).toBe("deadline_passed");
  });
  it("cancel visit cancels active appointments; only confirmed visits can be canceled", async () => {
    const { v, pid } = await open();
    expect(await code(owner.cancelVisit(v.id))).toBe("bad_state");
    await pub.requestSlot(COMMUNITY, pid, req(0));
    await owner.confirmVisit(v.id);
    const c = await owner.cancelVisit(v.id);
    expect(c.status).toBe("canceled");
    expect(c.appointments[0]!.status).toBe("canceled");
    expect(c.available).toBe(4);
  });
  it("canceling a confirmed visit takes a resident's record back from 'agreed' (demo twin of the Worker)", async () => {
    const { v, pid } = await open();
    await owner.addManualReservation(v.id, {
      slotIndex: 0,
      newCustomer: { name: "Fictional Resident", phone: "(770) 555-0777" },
      vehicle: "Sample car",
      idempotencyKey: "k-agreed-1",
    } as never);
    const prov = (await owner.getVisit(v.id)).appointments[0]!;
    expect(inquirySource.get(prov.inquiryId!)!.status).not.toBe("agreed"); // a provisional request is no agreement
    await owner.confirmVisit(v.id);
    expect(inquirySource.get(prov.inquiryId!)!.status).toBe("agreed");
    await owner.cancelVisit(v.id);
    expect(inquirySource.get(prov.inquiryId!)!.status).toBe("contacted");
  });
  it("visit can be edited only before requests exist", async () => {
    const { v, pid } = await open();
    const u = await owner.updateVisit(v.id, { startTime: "13:00", endTime: "15:00" });
    expect(u.slots).toHaveLength(2);
    await pub.requestSlot(COMMUNITY, pid, req(0));
    expect(await code(owner.updateVisit(v.id, { startTime: "12:00" }))).toBe("bad_state");
  });
  it("createVisit is idempotent and needs an activated community", async () => {
    const input = visitInput();
    const [a, b] = await Promise.all([owner.createVisit(input), owner.createVisit(input)]);
    expect(a.id).toBe(b.id);
    expect(await code(owner.createVisit(visitInput({ partnerId: "p-188" })))).toBe("bad_state");
    expect(await code(newVisit({ deadlineLocalDate: "2026-12-01" }))).toBe("invalid");
  });
  it("move appointment respects taken slots", async () => {
    const { v, pid } = await open();
    await pub.requestSlot(COMMUNITY, pid, req(0));
    await pub.requestSlot(COMMUNITY, pid, req(1));
    const [first] = (await owner.getVisit(v.id)).appointments;
    expect(await code(owner.moveAppointment(first!.id, 1))).toBe("slot_taken");
    const moved = await owner.moveAppointment(first!.id, 3);
    expect(moved.slotIndex).toBe(3);
  });
});

describe("completion", () => {
  it("writes the price, customer history and partner attribution; a repeat is idempotent", async () => {
    const fx = (await owner.listVisits()).find((v) => v.status === "confirmed")!;
    const appt = fx.appointments[0]!;
    const done = await owner.completeAppointment(appt.id, {
      amountCents: 6500,
      idempotencyKey: key(),
    });
    expect(done.status).toBe("completed");
    expect(done.amountCents).toBe(6500);
    const cust = inquirySource.get(appt.inquiryId!)!;
    expect(cust.status).toBe("completed");
    expect(cust.completion?.amountCents).toBe(6500);
    expect(cust.partnerId).toBe("p-207");
    const again = await owner.completeAppointment(appt.id, {
      amountCents: 9999,
      idempotencyKey: key(),
    });
    expect(again.amountCents).toBe(6500);
    expect(again.completedAt).toBe(done.completedAt);
  });
  it("records a stated amount; requested appointments cannot be completed", async () => {
    const proposed = (await owner.listVisits()).find((v) => v.status === "proposed")!;
    expect(
      await code(
        owner.completeAppointment(proposed.appointments[0]!.id, {
          amountCents: 6500,
          idempotencyKey: key(),
        }),
      ),
    ).toBe("bad_state");
    const a = await owner.createPrivate({
      localDate: "2026-12-21",
      startTime: "10:00",
      durationMin: 60,
      vehicle: "Car",
      service: "Wash",
      newCustomer: { name: "Pat Sample", phone: "(770) 555-0152" },
      idempotencyKey: key(),
    });
    const done = await owner.completeAppointment(a.id, { amountCents: 0, idempotencyKey: key() });
    expect(done.amountCents).toBe(0);
    expect(
      await code(owner.completeAppointment(a.id, { amountCents: -1, idempotencyKey: key() })),
    ).toBe("ok");
    expect(await code(owner.cancelAppointment(a.id))).toBe("bad_state");
  });
});

describe("public privacy", () => {
  it("public payloads never contain resident names, phones or notes", async () => {
    const pid = DEMO_FIXTURE_PUBLIC_VISITS.proposed;
    await pub.requestSlot(
      COMMUNITY,
      pid,
      req(2, { notes: "secret note", email: "zed@example.com" }),
    );
    const dump = JSON.stringify([
      await pub.getCommunity(COMMUNITY),
      await pub.getVisit(COMMUNITY, pid),
      await pub.getVisit(COMMUNITY, DEMO_FIXTURE_PUBLIC_VISITS.confirmed),
    ]);
    for (const bad of [
      "Riley",
      "Casey",
      "Jordan",
      "Zed",
      "555-01",
      "secret note",
      "example.com",
      "Gate code",
    ])
      expect(dump).not.toContain(bad);
  });
  it("demo never stores what a visitor typed", async () => {
    await pub.requestSlot(
      COMMUNITY,
      DEMO_FIXTURE_PUBLIC_VISITS.proposed,
      req(2, { notes: "secret note" }),
    );
    const dump = JSON.stringify([await owner.listVisits(), inquirySource.list()]);
    expect(dump).not.toContain("Zed Typed");
    expect(dump).not.toContain("0999");
    expect(dump).not.toContain("Typed Car");
  });
  it("status tokens are isolated and unguessable ids fail", async () => {
    const a = await pub.getStatus(DEMO_FIXTURE_TOKENS.requested);
    const b = await pub.getStatus(DEMO_FIXTURE_TOKENS.confirmed);
    expect(a.status).toBe("requested");
    expect(b.status).toBe("confirmed");
    expect(a.ref).not.toBe(b.ref);
    expect(JSON.stringify(a)).not.toMatch(/Riley|Casey|Jordan|555-01/);
    expect(await code(pub.getStatus("nope"))).toBe("not_found");
    expect(await code(pub.getStatus(a.ref))).toBe("not_found"); // the public ref is not a credential
    const r = await pub.requestSlot(COMMUNITY, DEMO_FIXTURE_PUBLIC_VISITS.proposed, req(3));
    expect(r.statusToken.length).toBeGreaterThanOrEqual(20);
    expect((await pub.getStatus(r.statusToken)).ref).toBe(r.ref);
  });
  it("closed visits are reachable by link but hidden from the community list", async () => {
    const list = await pub.getCommunity(COMMUNITY);
    expect(list.visits.map((v) => v.visitId)).toEqual([
      DEMO_FIXTURE_PUBLIC_VISITS.proposed,
      DEMO_FIXTURE_PUBLIC_VISITS.confirmed,
    ]);
    const closed = await pub.getVisit(COMMUNITY, DEMO_FIXTURE_PUBLIC_VISITS.closed);
    expect(closed.visit.status).toBe("closed");
    expect(closed.visit.bookingOpen).toBe(false);
    expect(await code(pub.getVisit(COMMUNITY, "nope"))).toBe("not_found");
  });
});

describe("community settings and service", () => {
  it("activation generates one stable id; renaming never changes it", async () => {
    const a = await owner.activateCommunity("p-188");
    expect(a.enabled).toBe(true);
    expect(a.communityId).toMatch(/^c[a-z0-9]{10}$/);
    const renamed = await owner.saveCommunitySettings("p-188", {
      publicName: "Brand New Name",
      communityId: "hijack",
    });
    expect(renamed.communityId).toBe(a.communityId);
    expect((await owner.activateCommunity("p-188")).communityId).toBe(a.communityId);
    expect((await pub.getCommunity(a.communityId)).name).toBe("Brand New Name");
    expect(await code(owner.getCommunitySettings("q-1042"))).toBe("not_found");
  });
  it("saves the reusable service and rejects bad values", async () => {
    const s = await owner.saveCommunityService({ ...service, name: "Mini Wash" });
    expect((await owner.getCommunityService())!.name).toBe(s.name);
    expect(await code(owner.saveCommunityService({ ...service, name: "" }))).toBe("invalid");
    expect(await code(owner.saveCommunityService({ ...service, durationMin: 5 }))).toBe("invalid");
  });
});

it("type check helper", () => {
  const v: VisitWithAppointments | null = null;
  expect(v).toBeNull();
});
