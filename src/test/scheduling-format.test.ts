import { describe, expect, it } from "vitest";
import {
  calendarIcs,
  directionsUrl,
  formatLocalDateLong,
  formatTimeRange,
  ownerAppointmentLabel,
  ownerVisitLabel,
  residentAppointmentLabel,
  residentVisitLabel,
  shiftWeek,
  smsUrl,
  telUrl,
  todayLocal,
  visitHeadline,
  weekDays,
} from "@/features/scheduling/format";
import type { Appointment, ResidentStatusView } from "@/shared/scheduling-types";

describe("format helpers", () => {
  it("formats Georgia time ranges and dates", () => {
    expect(formatTimeRange("2026-12-11T17:00:00.000Z", "2026-12-11T21:30:00.000Z")).toBe(
      "12:00 PM – 4:30 PM",
    );
    expect(formatTimeRange("2026-07-10T16:00:00.000Z", "2026-07-10T17:00:00.000Z")).toBe(
      "12:00 PM – 1:00 PM",
    );
    expect(formatLocalDateLong("2026-12-11")).toBe("Friday, December 11, 2026");
    expect(
      visitHeadline({
        localDate: "2026-12-11",
        startAt: "2026-12-11T17:00:00.000Z",
        endAt: "2026-12-11T21:00:00.000Z",
      }),
    ).toBe("Friday, December 11, 2026 · 12:00 PM – 4:00 PM");
  });
  it("todayLocal uses Georgia, not UTC", () => {
    expect(todayLocal(new Date("2026-12-08T03:30:00.000Z"))).toBe("2026-12-07");
  });
  it("weeks start Sunday and cross month/year/DST boundaries", () => {
    expect(weekDays("2026-12-09")).toEqual([
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
    ]);
    expect(shiftWeek("2026-12-30", 1)).toBe("2027-01-06");
    expect(shiftWeek("2027-03-10", -1)).toBe("2027-03-03");
    expect(weekDays("2027-03-14")[0]).toBe("2027-03-14");
  });
  it("labels never expose internal ids", () => {
    expect(ownerVisitLabel("proposed")).toBe("Proposed");
    expect(ownerVisitLabel("closed")).toBe("Closed");
    expect(ownerAppointmentLabel("not_proceeding")).not.toMatch(/_/);
    expect(residentAppointmentLabel("not_proceeding")).toBe("Visit not proceeding");
    expect(residentAppointmentLabel("requested")).toBe("Requested");
    expect(residentVisitLabel("expired")).toBe("Visit not proceeding");
  });
  it("builds links", () => {
    expect(directionsUrl("12 Main St, Dallas, GA")).toBe(
      "https://maps.apple.com/?q=12%20Main%20St%2C%20Dallas%2C%20GA",
    );
    expect(telUrl("(770) 555-0100")).toBe("tel:+17705550100");
    expect(smsUrl("770.555.0100")).toBe("sms:+17705550100");
  });
});

const appt = {
  id: "a-1",
  service: "Full, Detail; deluxe",
  customerName: "Pat Sample",
  phone: "(770) 555-0150",
  vehicle: "Honda",
  address: "12 Sample Lane, Dallas, GA",
  notes: "Gate\\code",
  startAt: "2026-12-11T17:00:00.000Z",
  endAt: "2026-12-11T18:30:00.000Z",
} as Appointment;
const status = {
  ref: "BMD-7K3Q9",
  communityName: "Oak Ridge",
  serviceName: "Express Refresh",
  startAt: "2026-12-11T17:00:00.000Z",
  endAt: "2026-12-11T17:45:00.000Z",
  arrival: "Park behind the clubhouse",
  contactPhone: "(770) 555-0100",
  visitId: "vpub",
} as ResidentStatusView;

describe("calendarIcs", () => {
  const owner = calendarIcs(
    { kind: "owner", appointment: appt },
    new Date("2026-12-07T15:00:00.000Z"),
  );
  it("is RFC 5545 shaped: CRLF, UTC times, stable UID, escaped text", () => {
    expect(owner.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(owner.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(owner).not.toMatch(/[^\r]\n/);
    expect(owner).toContain("DTSTART:20261211T170000Z");
    expect(owner).toContain("DTEND:20261211T183000Z");
    expect(owner).toContain("UID:a-1@bobsmobiledetail");
    expect(owner).toContain("SUMMARY:Full\\, Detail\\; deluxe - Pat Sample");
    expect(owner).toContain("LOCATION:12 Sample Lane\\, Dallas\\, GA");
    expect(owner).toContain("Gate\\\\code");
    expect(owner).toMatch(/does not update automatically/);
    for (const line of owner.split("\r\n"))
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
  it("UID is stable across calls", () => {
    const again = calendarIcs(
      { kind: "owner", appointment: appt },
      new Date("2030-01-01T00:00:00.000Z"),
    );
    expect(again.match(/UID:.*/)![0]).toBe(owner.match(/UID:.*/)![0]);
  });
  it("resident variant carries only that resident's public details", () => {
    const ics = calendarIcs({ kind: "resident", status });
    expect(ics).toContain("SUMMARY:Express Refresh (Oak Ridge)");
    expect(ics).toContain("BMD-7K3Q9");
    expect(ics).toContain("Park behind the clubhouse");
    expect(ics).toMatch(/does not update automatically/);
    expect(ics).not.toContain("Pat Sample");
    expect(ics).not.toContain("LOCATION");
  });
});
