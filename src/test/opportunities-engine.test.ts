// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  CATEGORY_PRIORITY,
  DEFAULT_OPPORTUNITY_SETTINGS,
  type EngineInput,
  type EngineRecord,
  type OpportunitySettings,
} from "../shared/opportunities";
import {
  buildOpportunities,
  countCards,
  daysBetween,
  evaluateOpportunities,
  isIsoDate,
} from "../shared/opportunities-engine";

// Every person below is fictional.
const TODAY = "2026-12-09";
const day = (offset: number) => {
  const d = new Date(Date.UTC(2026, 11, 9) + offset * 86_400_000);
  return d.toISOString().slice(0, 10);
};

let n = 0;
const rec = (o: Partial<EngineRecord> = {}): EngineRecord => {
  n++;
  return {
    id: `Q-${String(n).padStart(8, "0")}`,
    kind: "quote",
    status: "new",
    name: "Jordan Rivers",
    phoneNorm: "7705550100",
    emailNorm: "",
    hasPhone: true,
    hasEmail: false,
    vehicle: "Blue SUV",
    hasUpcomingAppointment: false,
    hasUpcomingMaintenanceAppointment: false,
    restricted: false,
    ...o,
  };
};
const done = (daysAgo: number, o: Partial<EngineRecord> = {}) =>
  rec({
    status: "completed",
    completedOn: day(-daysAgo),
    completedService: "Interior refresh",
    completedAmountCents: 15000,
    ...o,
  });
const settings = (o: Partial<OpportunitySettings> = {}): OpportunitySettings => ({
  ...DEFAULT_OPPORTUNITY_SETTINGS,
  ...o,
  enabled: { ...DEFAULT_OPPORTUNITY_SETTINGS.enabled, ...(o.enabled ?? {}) },
});
const run = (records: EngineRecord[], o: Partial<EngineInput> = {}) =>
  buildOpportunities({
    today: TODAY,
    records,
    state: { byKey: {} },
    settings: settings(),
    reviewLinkConfigured: false,
    ...o,
  });
const cats = (c: ReturnType<typeof run>) =>
  c.map((x) => [x.primary.category, ...x.secondary.map((s) => s.category)].join("+"));

describe("returning", () => {
  it("nothing for an empty dataset", () => {
    expect(run([])).toEqual([]);
  });
  it("appears at the threshold, not before; key is category:record:date", () => {
    const a = done(89);
    expect(run([a])).toEqual([]);
    const b = done(90);
    const cards = run([b]);
    expect(cards).toHaveLength(1);
    expect(cards[0]!.primary.key).toBe(`returning:${b.id}:${day(-90)}`);
    expect(cards[0]!.primary.label).toBe("Last service 90 days ago");
    expect(cards[0]!.lastService).toEqual({
      date: day(-90),
      service: "Interior refresh",
      amountCents: 15000,
    });
  });
  it("incomplete, cancelled or closed work never triggers it", () => {
    expect(run([rec({ status: "agreed", completedOn: day(-200) })])).toEqual([]);
    expect(run([rec({ status: "closed", completedOn: day(-200) })])).toEqual([]);
    expect(run([rec({ status: "contacted" })])).toEqual([]);
  });
  it("the newest completed job supersedes an older one (new key, clock restarts)", () => {
    const old = done(200, { id: "Q-AAAAAAAA" });
    const recent = done(10, { id: "Q-BBBBBBBB" });
    expect(run([old, recent], { settings: settings({ referralMinJobs: 5 }) })).toEqual([]);
    const cards = run([old, done(120, { id: "Q-BBBBBBBB" })], {
      settings: settings({ referralMinJobs: 5 }),
    });
    expect(cards[0]!.primary.key).toBe(`returning:Q-BBBBBBBB:${day(-120)}`);
  });
  it("missing, malformed, impossible or future dates produce nothing", () => {
    expect(run([rec({ status: "completed" })])).toEqual([]);
    expect(run([done(0, { completedOn: "2026-02-30" })])).toEqual([]);
    expect(run([done(0, { completedOn: "last spring" })])).toEqual([]);
    expect(run([done(0, { completedOn: day(5) })])).toEqual([]);
    expect(run([done(100)], { today: "bad" })).toEqual([]);
  });
  it("needs a way to reach the customer (never invents one)", () => {
    expect(run([done(100, { hasPhone: false, phoneNorm: "" })])).toEqual([]);
    const c = run([
      done(100, { hasPhone: false, phoneNorm: "", hasEmail: true, emailNorm: "a@b.co" }),
    ]);
    expect(c[0]!.methods).toEqual(["email"]);
  });
  it("methods: only available, preferred first", () => {
    const both = { hasEmail: true, emailNorm: "a@b.co" };
    expect(run([done(100, both)])[0]!.methods).toEqual(["call", "text", "email"]);
    expect(run([done(100, { ...both, contactPreference: "email" })])[0]!.methods).toEqual([
      "email",
      "call",
      "text",
    ]);
    expect(run([done(100, { contactPreference: "email" })])[0]!.methods).toEqual(["call", "text"]);
  });
  it("an upcoming appointment suppresses it; a saved one after the job resolves it", () => {
    expect(run([done(100, { hasUpcomingAppointment: true })])).toEqual([]);
    const r = done(100, { appointmentOnOrAfter: day(-5) });
    const res = evaluateOpportunities({
      today: TODAY,
      records: [r],
      state: { byKey: {} },
      settings: settings(),
      reviewLinkConfigured: false,
    });
    expect(res.cards).toEqual([]);
    expect(res.resolvedKeys).toEqual([`returning:${r.id}:${day(-100)}`]);
  });
  it("an appointment saved BEFORE the job does not resolve it", () => {
    expect(run([done(100, { appointmentOnOrAfter: day(-101) })])).toHaveLength(1);
  });
  it("an equivalent future follow-up prevents a duplicate; an unrelated one does not", () => {
    const j = done(100, { followUpDate: day(3) });
    expect(run([j])).toEqual([]);
    const past = done(100, { followUpDate: day(-3) });
    expect(run([past])).toHaveLength(1);
    // a follow-up on ANOTHER customer's record changes nothing
    expect(
      run([done(100), rec({ name: "Sam Lee", phoneNorm: "7705550999", followUpDate: day(2) })]),
    ).toHaveLength(1);
  });
  it("disabled categories produce nothing", () => {
    expect(
      run([done(100)], { settings: settings({ enabled: { returning: false } as never }) }),
    ).toEqual([]);
  });
  it("a next-wash reminder the owner set surfaces once its date is reached, even before the usual days", () => {
    const due = run([done(30, { followUpDate: day(-1) })]);
    expect(due).toHaveLength(1);
    expect(due[0]!.primary.label).toMatch(/Reminder you set/);
    expect(run([done(30, { followUpDate: day(5) })])).toEqual([]); // not reached yet
    expect(run([done(30)])).toEqual([]); // no reminder, not yet "returning"
  });
  it("settings change the threshold", () => {
    expect(run([done(50)], { settings: settings({ returningDays: 30 }) })).toHaveLength(1);
    expect(run([done(100)], { settings: settings({ returningDays: 120 }) })).toEqual([]);
  });
});

describe("maintenance", () => {
  it("needs the customer's own recurring interest and merges into ONE card with returning", () => {
    expect(run([done(40)])).toEqual([]);
    const cards = run([done(100, { recurringInterest: true })]);
    expect(cards).toHaveLength(1);
    expect(cats(cards)).toEqual(["maintenance+returning"]);
  });
  it("is suppressed by a maintenance appointment", () => {
    expect(
      run([done(40, { recurringInterest: true, hasUpcomingMaintenanceAppointment: true })]),
    ).toEqual([]);
  });
  it("threshold follows maintenanceDays", () => {
    expect(run([done(29, { recurringInterest: true })])).toEqual([]);
    expect(run([done(30, { recurringInterest: true })])).toHaveLength(1);
  });
});

describe("consolidation and possible related", () => {
  const e = { emailNorm: "jr@example.com", hasEmail: true };
  it("same name and same phone is one customer (one card, not two)", () => {
    const cards = run([done(100, { id: "Q-AAAAAAAA" }), done(95, { id: "Q-BBBBBBBB" })]);
    expect(cards).toHaveLength(1);
    expect(cards[0]!.cardId).toBe("Q-AAAAAAAA");
    expect(cards[0]!.primary.key).toBe(`returning:Q-BBBBBBBB:${day(-95)}`); // newest job
  });
  it("same name and same email groups even with different phones", () => {
    const cards = run([
      done(100, { id: "Q-AAAAAAAA", phoneNorm: "7705550101", ...e }),
      done(100, { id: "Q-BBBBBBBB", phoneNorm: "7705550102", ...e }),
    ]);
    expect(cards).toHaveLength(1);
  });
  it("same name but different phone and email never merges; each shows a possible-related count", () => {
    const cards = run([
      done(100, { id: "Q-AAAAAAAA", phoneNorm: "7705550101" }),
      done(100, { id: "Q-BBBBBBBB", phoneNorm: "7705550102" }),
    ]);
    expect(cards).toHaveLength(2);
    expect(cards.map((c) => c.possibleRelated)).toEqual([1, 1]);
  });
  it("a shared phone with a different name never merges and never leaks the other history", () => {
    const a = done(100, {
      id: "Q-AAAAAAAA",
      name: "Alex Hart",
      completedService: "Secret service",
    });
    const b = done(100, { id: "Q-BBBBBBBB", name: "Blair Hart" });
    const cards = run([a, b]);
    expect(cards).toHaveLength(2);
    expect(cards.every((c) => c.possibleRelated === 1)).toBe(true);
    const blair = cards.find((c) => c.name === "Blair Hart")!;
    expect(JSON.stringify(blair)).not.toContain("Alex");
    expect(blair.lastService?.service).toBe("Interior refresh");
    expect(JSON.stringify(blair)).not.toContain("Secret service");
  });
  it("name matching ignores case and spacing but nothing else", () => {
    expect(run([done(100, { name: "  jordan   RIVERS " }), done(100)])).toHaveLength(1);
  });
  it("a record without any name is never grouped", () => {
    expect(run([done(100, { name: "" }), done(100, { name: "" })])).toHaveLength(2);
  });
});

describe("quote", () => {
  const q = (daysAgo: number, o: Partial<EngineRecord> = {}) =>
    rec({ status: "quoted", quoteCommunicatedOn: day(-daysAgo), quoteAmountCents: 18000, ...o });
  it("a draft (never provided) quote produces nothing", () => {
    expect(run([rec({ status: "quoted" })])).toEqual([]);
  });
  it("a provided quote appears at quoteDays, shows the communicated price, key by quote date", () => {
    expect(run([q(6)])).toEqual([]);
    const r = q(7);
    const c = run([r]);
    expect(c).toHaveLength(1);
    expect(c[0]!.primary.key).toBe(`quote:${r.id}:${day(-7)}`);
    expect(c[0]!.quoteAmountCents).toBe(18000);
    expect(JSON.stringify(c)).not.toMatch(/\$/);
  });
  it("an unknown communicated amount stays null (never 0)", () => {
    expect(run([q(7, { quoteAmountCents: null })])[0]!.quoteAmountCents).toBeNull();
  });
  it("completed, closed and declined quotes are excluded", () => {
    for (const status of ["completed", "closed", "declined"])
      expect(run([q(30, { status })]), status).toEqual([]);
  });
  it("any appointment suppresses it", () => {
    expect(run([q(30, { hasUpcomingAppointment: true })])).toEqual([]);
    expect(run([q(30, { appointmentOnOrAfter: day(-2) })])).toEqual([]);
  });
  it("an equivalent future follow-up suppresses; a follow-up on another record does not", () => {
    expect(run([q(30, { followUpDate: day(2) })])).toEqual([]);
    expect(
      run([q(30), rec({ name: "Other", phoneNorm: "7705550888", followUpDate: day(2) })]),
    ).toHaveLength(1);
  });
  it("a re-communicated quote is a new key", () => {
    const a = q(30, { id: "Q-AAAAAAAA" });
    const b = q(10, { id: "Q-AAAAAAAA" });
    expect(run([a])[0]!.primary.key).not.toBe(run([b])[0]!.primary.key);
  });
  it("quote outranks returning on one customer's card", () => {
    const cards = run([done(100, { id: "Q-AAAAAAAA" }), q(10, { id: "Q-BBBBBBBB" })]);
    expect(cards).toHaveLength(1);
    expect(cats(cards)).toEqual(["quote+returning"]);
  });
});

describe("additional vehicle", () => {
  it("needs the customer's stated interest, a fact date and no booking", () => {
    expect(run([done(5)])).toEqual([]);
    const r = done(5, { additionalVehicleInterest: true });
    const c = run([r]);
    expect(cats(c)).toEqual(["vehicle"]);
    expect(c[0]!.primary.key).toBe(`vehicle:${r.id}:${day(-5)}`);
    expect(run([rec({ additionalVehicleInterest: true })])).toEqual([]); // no fact date
    expect(
      run([done(5, { additionalVehicleInterest: true, hasUpcomingAppointment: true })]),
    ).toEqual([]);
  });
  it("is fulfilled by a later completed job", () => {
    const a = done(50, { id: "Q-AAAAAAAA", additionalVehicleInterest: true });
    const b = done(5, { id: "Q-BBBBBBBB" });
    expect(cats(run([a, b]))).not.toContain("vehicle");
  });
});

describe("community partner", () => {
  const p = (o: Partial<EngineRecord> = {}) =>
    rec({
      id: "PM-AAAAAAAA",
      kind: "partnership",
      status: "agreed",
      name: "Maple Court Apartments",
      lastCompletedVisitOn: day(-70),
      hasUpcomingVisit: false,
      partnershipEnded: false,
      ...o,
    });
  it("appears after partnerDays, links the partnership record", () => {
    const c = run([p()]);
    expect(cats(c)).toEqual(["partner"]);
    expect(c[0]!.partnerInquiryId).toBe("PM-AAAAAAAA");
    expect(run([p({ lastCompletedVisitOn: day(-59) })])).toEqual([]);
  });
  it("an upcoming visit, an ended partnership or no completed visit suppress it", () => {
    expect(run([p({ hasUpcomingVisit: true })])).toEqual([]);
    expect(run([p({ partnershipEnded: true })])).toEqual([]);
    expect(run([p({ lastCompletedVisitOn: "" })])).toEqual([]);
  });
  it("partnerships are never merged with customers of the same name", () => {
    expect(run([p(), done(100, { name: "Maple Court Apartments" })])).toHaveLength(2);
  });
});

describe("review and referral", () => {
  it("one request per completed job: only inside the window, only with a destination", () => {
    const j = done(2);
    expect(run([j])).toEqual([]); // no destination configured
    const c = run([j], { reviewLinkConfigured: true });
    expect(cats(c)).toEqual(["review"]);
    expect(c[0]!.primary.key).toBe(`review:${j.id}:${day(-2)}`);
    expect(c[0]!.reviewLinkConfigured).toBe(true);
    expect(run([done(4)], { reviewLinkConfigured: true })).toEqual([]);
    // once asked (any recorded state) the same job never asks again
    expect(
      run([j], {
        reviewLinkConfigured: true,
        state: { byKey: { [`review:${j.id}:${day(-2)}`]: { state: "reached_out" } } },
      }),
    ).toEqual([]);
    // a NEW completed job is a new key
    const j2 = done(1, { id: j.id });
    expect(run([j2], { reviewLinkConfigured: true })[0]!.primary.key).toBe(
      `review:${j.id}:${day(-1)}`,
    );
  });
  it("referral needs referralMinJobs completed jobs and is the lowest priority", () => {
    const one = done(200, { id: "Q-AAAAAAAA" });
    expect(cats(run([one]))).toEqual(["returning"]);
    const two = done(190, { id: "Q-BBBBBBBB" });
    const c = run([one, two]);
    expect(cats(c)).toEqual(["returning+referral"]);
    expect(run([one, two], { settings: settings({ referralMinJobs: 3 }) })[0]!.secondary).toEqual(
      [],
    );
    expect(CATEGORY_PRIORITY.referral).toBeGreaterThan(CATEGORY_PRIORITY.review);
  });
  it("referral key is stable: a dismissed referral does not return after another job", () => {
    const one = done(200, { id: "Q-AAAAAAAA" });
    const two = done(190, { id: "Q-BBBBBBBB" });
    const key = run([one, two])[0]!.secondary.find((r) => r.category === "referral")!.key;
    const three = done(150, { id: "Q-CCCCCCCC" });
    const c = run([one, two, three], {
      state: { byKey: { [key]: { state: "dismissed" } } },
    });
    expect(c[0]!.secondary.some((r) => r.category === "referral")).toBe(false);
  });
});

describe("owner state", () => {
  const j = done(100);
  const key = `returning:${j.id}:${day(-100)}`;
  const withState = (st: { state: never; untilDate?: string }, today = TODAY) =>
    run([j], { today, state: { byKey: { [key]: st } } });
  it("dismissed and reached-out never regenerate, however much time passes", () => {
    for (const state of ["dismissed", "reached_out", "resolved"] as const) {
      expect(withState({ state } as never)).toEqual([]);
      expect(withState({ state } as never, day(500))).toEqual([]);
    }
  });
  it("a snooze hides until its date, then the reason is re-evaluated", () => {
    const sn = { state: "snoozed", untilDate: day(3) } as never;
    expect(withState(sn)).toEqual([]);
    expect(withState(sn, day(2))).toEqual([]);
    expect(withState(sn, day(3))).toHaveLength(1);
    // re-evaluated: if the customer booked meanwhile it does not come back
    const booked = done(100, { id: j.id, hasUpcomingAppointment: true });
    expect(run([booked], { today: day(3), state: { byKey: { [key]: sn } } })).toEqual([]);
  });
  it("a snooze with no usable date stays hidden (cautious)", () => {
    expect(withState({ state: "snoozed" } as never)).toEqual([]);
  });
  it("a genuinely new completed service has a new key and is offered again", () => {
    const newer = done(95, { id: j.id });
    expect(run([newer], { state: { byKey: { [key]: { state: "dismissed" } } } })).toHaveLength(1);
  });
  it("a dismissed primary leaves the secondary reason showing", () => {
    const r = done(100, { recurringInterest: true });
    const mk = `maintenance:${r.id}:${day(-100)}`;
    const c = run([r], { state: { byKey: { [mk]: { state: "dismissed" } } } });
    expect(cats(c)).toEqual(["returning"]);
  });
});

describe("restrictions", () => {
  it("a restricted record produces no card, and neither does its consolidated customer", () => {
    expect(run([done(100, { restricted: true })])).toEqual([]);
    expect(
      run([done(100, { id: "Q-AAAAAAAA" }), done(100, { id: "Q-BBBBBBBB", restricted: true })]),
    ).toEqual([]);
  });
  it("only the restricted customer vanishes", () => {
    const cards = run([
      done(100, { restricted: true }),
      done(100, { name: "Sam Lee", phoneNorm: "7705550777" }),
    ]);
    expect(cards.map((c) => c.name)).toEqual(["Sam Lee"]);
  });
});

describe("ordering, counts and determinism", () => {
  it("orders by category priority, then date, then id; same input => same output", () => {
    const rs = [
      done(200, { id: "Q-CCCCCCCC", name: "C", phoneNorm: "1" }),
      done(100, { id: "Q-BBBBBBBB", name: "B", phoneNorm: "2" }),
      rec({
        id: "Q-AAAAAAAA",
        name: "A",
        phoneNorm: "3",
        status: "quoted",
        quoteCommunicatedOn: day(-9),
        quoteAmountCents: 1,
      }),
      done(100, { id: "Q-DDDDDDDD", name: "D", phoneNorm: "4" }),
    ];
    const a = run(rs);
    expect(a.map((c) => c.cardId)).toEqual([
      "Q-AAAAAAAA",
      "Q-CCCCCCCC",
      "Q-BBBBBBBB",
      "Q-DDDDDDDD",
    ]);
    expect(run([...rs].reverse())).toEqual(a);
    expect(countCards(a)).toEqual({ all: 4, returning: 3, quote: 1, maintenance: 0, other: 0 });
  });
  it("date helpers", () => {
    expect(isIsoDate("2024-02-29")).toBe(true);
    expect(isIsoDate("2025-02-29")).toBe(false);
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2);
    // spring forward and fall back never change a calendar-day count
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2);
    expect(daysBetween("2026-10-31", "2026-11-02")).toBe(2);
  });
});
