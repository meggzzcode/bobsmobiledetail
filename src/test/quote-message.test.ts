import { describe, expect, it } from "vitest";
import {
  EMPTY_QUOTE,
  buildQuoteEmail,
  isValidEmail,
  isValidPhone,
  quoteSummary,
  todayInGeorgia,
  validateQuote,
} from "@/features/quote/message";
import { filterServices, priceLabel, getService, quoteContent } from "@/content";

const W = quoteContent.timeWindows;
const BASE = {
  ...EMPTY_QUOTE,
  vehicle: "suv",
  concern: "pet-hair",
  location: "Hiram, GA",
  firstName: "Jamie",
  phone: "(770) 555-0123",
  email: "jamie@example.com",
};

describe("quote validation", () => {
  it("requires vehicle, concern, location, first name, phone and email", () => {
    expect(Object.keys(validateQuote(EMPTY_QUOTE, "2026-12-02")).sort()).toEqual([
      "concern",
      "email",
      "firstName",
      "location",
      "phone",
      "vehicle",
    ]);
  });
  it("accepts a request with no appointment preference or additional details", () => {
    expect(validateQuote(BASE, "2026-12-02")).toEqual({});
  });
  it("validates phone and email formats without being overly strict", () => {
    expect(isValidPhone("770-555-0123")).toBe(true);
    expect(isValidPhone("+1 770 555 0123")).toBe(true);
    expect(isValidPhone("555-0123")).toBe(false);
    expect(isValidPhone("call me")).toBe(false);
    expect(isValidEmail("a.b+c@mail.co")).toBe(true);
    expect(isValidEmail("jamie@")).toBe(false);
  });
  it("rejects past dates and allows today and later in Georgia time", () => {
    expect(validateQuote({ ...BASE, date: "2026-12-01" }, "2026-12-02").date).toBeTruthy();
    expect(validateQuote({ ...BASE, date: "2026-12-02" }, "2026-12-02")).toEqual({});
    // 02:00 UTC on Dec 3 is still Dec 2 in Georgia.
    expect(todayInGeorgia(new Date("2026-12-03T02:00:00Z"))).toBe("2026-12-02");
  });
});

describe("quote summary and email", () => {
  it("omits blank optional fields", () => {
    const labels = quoteSummary(BASE, W).map((r) => r[0]);
    expect(labels).toEqual([
      "Name",
      "Phone",
      "Email",
      "Vehicle type",
      "Main cleaning concern",
      "City or ZIP code",
    ]);
  });
  it("builds Bob's email with the customer as reply-to and appointment preferences", () => {
    const e = buildQuoteEmail(
      { ...BASE, date: "2026-12-05", time: "morning", service: "Interior Refresh" },
      "bobsmobiledetailservice@gmail.com",
      W,
    );
    expect(e.to).toBe("bobsmobiledetailservice@gmail.com");
    expect(e.replyTo).toBe("jamie@example.com");
    expect(e.subject).toBe("New detailing quote request — Jamie | SUV / Crossover");
    expect(e.body).toContain("Preferred date: Saturday, December 5, 2026");
    expect(e.body).toContain("Preferred time: Morning — 8 AM to 12 PM");
    expect(e.body).toContain("Preferred service: Interior Refresh");
    expect(e.body).not.toMatch(
      /undefined|Make and model|Notes:|ADDITIONAL INFORMATION|Flexible dates/,
    );
  });
});

describe("services content", () => {
  it("hides invisible services", () => {
    const base = {
      name: "X",
      order: 1,
      tagline: "",
      description: "",
      bestFor: "",
      focus: "",
      image: "",
      imageAlt: "",
      inclusions: [],
      priceMode: "quote",
      price: "",
    };
    const out = filterServices([
      { ...base, id: "a", visible: false },
      { ...base, id: "b", visible: true },
    ]);
    expect(out.map((s) => s.id)).toEqual(["b"]);
  });
  it("never shows a placeholder price", () => {
    expect(priceLabel({ priceMode: "starting", price: "" })).toBe("Request a personalized quote");
    expect(priceLabel({ priceMode: "starting", price: "$120" })).toBe("Starting at $120");
    expect(priceLabel({ priceMode: "fixed", price: "$90" })).toBe("$90");
  });
  it("unknown service ids resolve to nothing", () => {
    expect(getService("deleted-service")).toBeUndefined();
    expect(getService("interior-refresh")?.name).toBe("Interior Refresh");
  });
});

import { addInquiry, inquirySource, resetManager } from "@/features/manager/store";
import { quoteToInquiry, DEMO_CONTACT } from "@/features/manager/from-website";
import { matchesFilter } from "@/features/manager/types";

describe("business manager demo journey", () => {
  it("a website quote becomes a New inquiry at the top of the inbox with fictional contact details", () => {
    resetManager();
    const before = inquirySource.list().length;
    const inq = addInquiry(
      quoteToInquiry({ ...BASE, date: "2026-12-12", time: "morning", notes: "gate code 1234" }, W),
    );
    const list = inquirySource.list();
    expect(list.length).toBe(before + 1);
    expect(list[0]?.id).toBe(inq.id);
    expect(inq.status).toBe("new");
    expect(inq.phone).toBe(DEMO_CONTACT.phone);
    expect(inq.email).toBe(DEMO_CONTACT.email);
    expect(JSON.stringify(inq)).not.toContain("jamie@example.com");
    expect(JSON.stringify(inq)).not.toContain("gate code");
    expect(inq.location).not.toContain("Hiram"); // free text never reaches the unprotected demo inbox
    expect(inq.location).toContain("hidden in the demo");
    if (inq.kind === "quote") expect(inq.preferredDate).toContain("December 12");
  });
  it("keeps Completed and Closed (not completed) separate; finished is both", () => {
    expect(matchesFilter("completed", "completed")).toBe(true);
    expect(matchesFilter("closed", "completed")).toBe(false);
    expect(matchesFilter("closed", "closed")).toBe(true);
    expect(matchesFilter("completed", "closed")).toBe(false);
    expect(matchesFilter("completed", "finished")).toBe(true);
    expect(matchesFilter("closed", "finished")).toBe(true);
    expect(matchesFilter("quoted", "finished")).toBe(false);
  });
  it("groups statuses into New, Needs a response, Appointment arranged and Closed", () => {
    expect(matchesFilter("new", "new")).toBe(true);
    expect(matchesFilter("quoted", "follow-up")).toBe(true);
    expect(matchesFilter("contacted", "follow-up")).toBe(true);
    // A confirmed appointment is not waiting on a response.
    expect(matchesFilter("agreed", "follow-up")).toBe(false);
    expect(matchesFilter("agreed", "arranged")).toBe(true);
    expect(matchesFilter("quoted", "arranged")).toBe(false);
    expect(matchesFilter("new", "closed")).toBe(false);
  });
});
