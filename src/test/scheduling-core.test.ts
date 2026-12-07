import { describe, expect, it } from "vitest";
import {
  generateSlots,
  intervalsOverlap,
  localToUtc,
  utcToLocal,
  localDayRange,
  SchedulingError,
  validDeadline,
} from "@/shared/scheduling";

describe("scheduling core", () => {
  it("converts Georgia local time (EST and EDT)", () => {
    expect(localToUtc("2026-12-11", "12:00")).toBe("2026-12-11T17:00:00.000Z");
    expect(localToUtc("2026-07-10", "12:00")).toBe("2026-07-10T16:00:00.000Z");
    expect(utcToLocal("2026-12-11T17:00:00.000Z")).toEqual({
      date: "2026-12-11",
      time: "12:00",
      minutes: 720,
    });
  });
  it("rejects nonexistent and ambiguous DST times and bad input", () => {
    expect(() => localToUtc("2027-03-14", "02:30")).toThrow(SchedulingError);
    expect(() => localToUtc("2026-11-01", "01:30")).toThrow(/twice/);
    expect(() => localToUtc("2026-02-30", "10:00")).toThrow(SchedulingError);
    expect(() => localToUtc("2026-12-11", "25:00")).toThrow(SchedulingError);
  });
  it("handles 23 and 25 hour days", () => {
    const sp = localDayRange("2027-03-14");
    const fb = localDayRange("2026-11-01");
    expect((new Date(sp.endAt).getTime() - new Date(sp.startAt).getTime()) / 3600_000).toBe(23);
    expect((new Date(fb.endAt).getTime() - new Date(fb.startAt).getTime()) / 3600_000).toBe(25);
  });
  it("generates the specified example slots", () => {
    const s = generateSlots(localToUtc("2026-12-11", "12:00"), localToUtc("2026-12-11", "16:00"), {
      durationMin: 45,
      bufferMin: 15,
      setupMin: 0,
      packMin: 0,
    });
    expect(s.map((x) => utcToLocal(x.startAt).time)).toEqual(["12:00", "13:00", "14:00", "15:00"]);
    expect(utcToLocal(s[3]!.endAt).time).toBe("15:45");
  });
  it("reduces capacity for setup and packing and never overruns the window", () => {
    const s = generateSlots(localToUtc("2026-12-11", "12:00"), localToUtc("2026-12-11", "16:00"), {
      durationMin: 45,
      bufferMin: 15,
      setupMin: 30,
      packMin: 30,
    });
    expect(s.map((x) => utcToLocal(x.startAt).time)).toEqual(["12:30", "13:30", "14:30"]);
    expect(utcToLocal(s.at(-1)!.endAt).time).toBe("15:15");
    expect(() =>
      generateSlots(localToUtc("2026-12-11", "12:00"), localToUtc("2026-12-11", "12:40"), {
        durationMin: 45,
        bufferMin: 0,
        setupMin: 0,
        packMin: 0,
      }),
    ).toThrow(/No full/);
    expect(() =>
      generateSlots("2026-12-11T17:00:00.000Z", "2026-12-11T16:00:00.000Z", {
        durationMin: 45,
        bufferMin: 0,
        setupMin: 0,
        packMin: 0,
      }),
    ).toThrow(SchedulingError);
    expect(() =>
      generateSlots("2026-12-11T17:00:00.000Z", "2026-12-11T20:00:00.000Z", {
        durationMin: 5,
        bufferMin: 0,
        setupMin: 0,
        packMin: 0,
      }),
    ).toThrow(/between/);
  });
  it("treats touching intervals as non-overlapping", () => {
    expect(intervalsOverlap("a1", "a2", "a2", "a3")).toBe(false);
    expect(
      intervalsOverlap(
        "2026-12-11T17:00:00.000Z",
        "2026-12-11T18:00:00.000Z",
        "2026-12-11T17:59:00.000Z",
        "2026-12-11T19:00:00.000Z",
      ),
    ).toBe(true);
  });
  it("validates deadlines", () => {
    const now = "2026-12-08T12:00:00.000Z";
    expect(validDeadline("2026-12-10T22:00:00.000Z", "2026-12-11T17:00:00.000Z", now)).toBe(true);
    expect(validDeadline("2026-12-11T17:00:00.000Z", "2026-12-11T17:00:00.000Z", now)).toBe(false);
    expect(validDeadline("2026-12-08T11:00:00.000Z", "2026-12-11T17:00:00.000Z", now)).toBe(false);
  });
});
