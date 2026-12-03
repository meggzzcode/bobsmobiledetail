import { describe, expect, it } from "vitest";
import {
  calculate,
  minimumViable,
  parseCalcInputs,
  runCalculator,
  type CalcInputs,
  type CalcRaw,
} from "@/features/toolkit/calculator";

const BASE: CalcInputs = {
  vehicles: 6,
  avgPrice: 100,
  suppliesPerVehicle: 10,
  travelExpense: 20,
  laborCost: 0,
  otherExpenses: 10,
  minutesPerVehicle: 60,
  setupMinutes: 30,
  travelAdminMinutes: 30,
  availableHours: 8,
  targetHourly: 40,
};
const raw = (o: Partial<CalcInputs> = {}): CalcRaw =>
  Object.fromEntries(Object.entries({ ...BASE, ...o }).map(([k, v]) => [k, String(v)]));

describe("calculate (hand-computed)", () => {
  it("base case", () => {
    // revenue 6*100=600; expenses 6*10+20+0+10=90; profit 510; hours (30+30+360)/60=7; 510/7=72.857
    const r = calculate(BASE);
    expect(r.expected).toEqual({
      vehicles: 6,
      revenue: 600,
      expenses: 90,
      profit: 510,
      hours: 7,
      hourly: 72.86,
    });
    // capacity floor((480-60)/60)=7
    expect(r.capacity).toBe(7);
    expect(r.overCapacity).toBe(false);
    expect(r.meetsTarget).toBe(true);
    // m=90, h=1, H0=1, F=30, T=40: n >= (30+40)/(90-40)=1.4 -> 2
    expect(r.minViable).toMatchObject({ achievable: true, vehicles: 2, exceedsCapacity: false });
  });

  it("caps vehicles to capacity and flags it", () => {
    const r = calculate({ ...BASE, vehicles: 10 });
    expect(r.capacity).toBe(7);
    expect(r.overCapacity).toBe(true);
    expect(r.cappedVehicles).toBe(7);
    // 7*100=700; expenses 70+20+10=100; profit 600; hours 8; 75/h
    expect(r.capped).toMatchObject({
      revenue: 700,
      expenses: 100,
      profit: 600,
      hours: 8,
      hourly: 75,
    });
    expect(r.expected.revenue).toBe(1000);
  });

  it("zero capacity when setup and travel use all the hours", () => {
    const r = calculate({ ...BASE, availableHours: 1 });
    expect(r.capacity).toBe(0);
    expect(r.cappedVehicles).toBe(0);
    // no vehicles: revenue 0, expenses 30, hours 1 -> -30/h
    expect(r.capped).toMatchObject({
      revenue: 0,
      expenses: 30,
      profit: -30,
      hours: 1,
      hourly: -30,
    });
    expect(r.minViable.exceedsCapacity).toBe(true);
    expect(r.meetsTarget).toBe(false);
  });

  it("capacity never negative", () => {
    expect(calculate({ ...BASE, availableHours: 0.5 }).capacity).toBe(0);
  });

  it("hourly is null when no time is spent at all", () => {
    const r = calculate({ ...BASE, availableHours: 1, setupMinutes: 0, travelAdminMinutes: 0 });
    // capacity 1 (60 min / 60), so capped scenario has 1 vehicle; zero-vehicle hours would be 0
    expect(r.capacity).toBe(1);
    const zero = calculate({
      ...BASE,
      availableHours: 0.25,
      setupMinutes: 0,
      travelAdminMinutes: 0,
    });
    expect(zero.capped.hourly).toBeNull();
  });

  it("rounds money to cents", () => {
    const r = calculate({ ...BASE, avgPrice: 33.333, vehicles: 3 });
    expect(r.expected.revenue).toBe(100);
  });
});

describe("minimumViable", () => {
  it("unachievable when each vehicle earns less than target per hour", () => {
    const m = minimumViable({ ...BASE, avgPrice: 50, targetHourly: 60 }, 7);
    // m=40, T*h=60 -> d<0
    expect(m.achievable).toBe(false);
    expect(m.vehicles).toBeNull();
    expect(m.message).toMatch(/Unachievable at these numbers/);
  });

  it("flags when the needed count exceeds capacity", () => {
    // m=90,h=1,T=40 -> d=50; F=30 + big labor 600 -> rhs=630+40=670 -> n=ceil(13.4)=14 > 7
    const m = minimumViable({ ...BASE, laborCost: 600 }, 7);
    expect(m).toMatchObject({ achievable: true, vehicles: 14, exceedsCapacity: true });
  });

  it("exact boundary returns the exact count (no off-by-one)", () => {
    // d=50, rhs must be 150: F=110 (other=80+travel 20+labor 0... F=20+0+90) , T*H0=40 -> rhs=150 -> n=3
    const inputs = { ...BASE, otherExpenses: 90 };
    const m = minimumViable(inputs, 7);
    expect(m.vehicles).toBe(3);
    const s = calculate({ ...inputs, vehicles: 3 }).expected;
    expect(s.hourly).toBe(40); // (300-30-110)/4 -> 160/4 = 40
    const s2 = calculate({ ...inputs, vehicles: 2 }).expected;
    expect(s2.hourly!).toBeLessThan(40);
  });

  it("target zero needs only break-even-or-better", () => {
    const m = minimumViable({ ...BASE, targetHourly: 0 }, 7);
    // d=90, rhs=30 -> ceil(0.333)=1
    expect(m.vehicles).toBe(1);
  });

  it("each vehicle exactly earns the target and nothing fixed: one vehicle suffices", () => {
    const m = minimumViable(
      {
        ...BASE,
        avgPrice: 50,
        suppliesPerVehicle: 10,
        targetHourly: 40,
        travelExpense: 0,
        otherExpenses: 0,
        setupMinutes: 0,
        travelAdminMinutes: 0,
      },
      7,
    );
    expect(m).toMatchObject({ achievable: true, vehicles: 1 });
  });
});

describe("validation", () => {
  it("accepts the base inputs", () => {
    expect(parseCalcInputs(raw()).ok).toBe(true);
  });

  it.each([
    ["vehicles", ""],
    ["vehicles", "abc"],
    ["vehicles", "NaN"],
    ["vehicles", "Infinity"],
    ["vehicles", "-1"],
    ["vehicles", "0"],
    ["vehicles", "2.5"],
    ["vehicles", "100000"],
    ["avgPrice", "0"],
    ["avgPrice", "-5"],
    ["avgPrice", "1e9"],
    ["minutesPerVehicle", "0"],
    ["availableHours", "0"],
    ["availableHours", "500"],
    ["suppliesPerVehicle", "-0.01"],
    ["targetHourly", "999999"],
  ] as const)("rejects %s = %j with a field message", (field, value) => {
    const out = parseCalcInputs({ ...raw(), [field]: value });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.errors[field]).toBeTruthy();
  });

  it("allows zero for costs, times and target", () => {
    const out = parseCalcInputs(
      raw({
        suppliesPerVehicle: 0,
        travelExpense: 0,
        laborCost: 0,
        otherExpenses: 0,
        setupMinutes: 0,
        travelAdminMinutes: 0,
        targetHourly: 0,
      }),
    );
    expect(out.ok).toBe(true);
  });

  it("accepts $ and comma formatting", () => {
    const out = parseCalcInputs({ ...raw(), avgPrice: "$1,200.50" });
    expect(out.ok && out.inputs.avgPrice).toBe(1200.5);
  });

  it("reports every bad field and never throws", () => {
    const out = runCalculator({});
    expect(out.ok).toBe(false);
    if (!out.ok) expect(Object.keys(out.errors)).toHaveLength(11);
    expect(() => runCalculator({ vehicles: undefined as unknown as string })).not.toThrow();
  });

  it("runCalculator returns results for valid text", () => {
    const out = runCalculator(raw());
    expect(out.ok && out.result.expected.profit).toBe(510);
  });
});
