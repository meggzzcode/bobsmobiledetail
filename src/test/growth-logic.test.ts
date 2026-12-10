import { beforeEach, describe, expect, it } from "vitest";
import { resetManager } from "@/features/manager/store";
import {
  DEMO_FIXTURE_COMMUNITY_ID,
  demoOwnerScheduling as owner,
  demoPublicScheduling as pub,
  resetDemoScheduling,
  setDemoClock,
} from "@/features/scheduling/demo";
import { formatTime } from "@/features/scheduling/format";
import {
  attention,
  groupVisits,
  partnerNextAction,
  requestCount,
  visitOutcome,
  visitResults,
} from "@/features/toolkit/growth-model";
import {
  communityPath,
  communityUrl,
  qrAllowed,
  resolvePromoOrigin,
  visitPath,
  visitUrl,
} from "@/features/toolkit/promo/links";
import { flyerSvg, wrapUrl } from "@/features/toolkit/promo/flyer";
import {
  CLOSED_TEXT,
  announcement,
  communityShareText,
  customerMessage,
  promoState,
} from "@/features/toolkit/promo/wording";
import {
  PARTNER_CATEGORIES,
  categoryOf,
  newPartnerInput,
  prospectView,
  searchLinks,
} from "@/features/toolkit/prospects";
import { SAMPLE_PACK } from "@/features/toolkit/sample-pack";
import { customerResources, groupForStage, resourcesForStage } from "@/features/toolkit/stages";
import {
  EMPTY_DRAFT,
  draftFromService,
  draftFromVisit,
  suggestDeadlineDate,
  validateDraft,
  validateService,
  type VisitDraft,
} from "@/features/toolkit/visit-plan";
import type { PartnerStageId } from "@/shared/outbound";
import type { VisitWithAppointments } from "@/shared/scheduling-types";

const NOW = new Date("2026-12-07T15:00:00.000Z"); // Mon 10:00 Georgia
let k = 0;
const key = () => `g${++k}`;
const service = {
  name: "Express Refresh",
  description: "Fictional sample service.",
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
let now = NOW;
beforeEach(() => {
  now = NOW;
  setDemoClock(() => now);
  resetManager();
  resetDemoScheduling();
});

const draft = (over: Partial<VisitDraft> = {}): VisitDraft => ({
  ...draftFromService(service),
  localDate: "2026-12-17",
  startTime: "12:00",
  endTime: "16:00",
  deadlineDate: "2026-12-15",
  deadlineTime: "12:00",
  ...over,
});

describe("arrange a visit: form rules", () => {
  it("accepts a normal draft and shows 4 appointments for 12-4pm, 45 min + 15 min buffer", () => {
    const r = validateDraft(draft(), NOW);
    expect(r.errors).toEqual({});
    expect(r.slots).toBe(4);
    expect(r.input?.service.priceCents).toBe(6500);
  });

  it("generated times for 12-4pm 45/15 are 12, 1, 2 and 3 o'clock (previewVisit)", async () => {
    const p = await owner.previewVisit(visitInput());
    expect(p.slots.map((s) => formatTime(s.startAt))).toEqual([
      "12:00 PM",
      "1:00 PM",
      "2:00 PM",
      "3:00 PM",
    ]);
    expect(p.conflicts).toEqual([]);
  });

  it("requires the decision deadline to be before the visit, and in the future", () => {
    expect(
      validateDraft(draft({ deadlineDate: "2026-12-17", deadlineTime: "13:00" }), NOW).errors
        .deadlineDate,
    ).toMatch(/before the visit/);
    expect(
      validateDraft(draft({ deadlineDate: "2026-12-07", deadlineTime: "09:00" }), NOW).errors
        .deadlineDate,
    ).toMatch(/future/);
    expect(validateDraft(draft({ deadlineDate: "" }), NOW).errors.deadlineDate).toBeTruthy();
  });

  it("validates buffer, setup and packing limits and a window that fits no appointment", () => {
    expect(validateDraft(draft({ bufferMin: "500" }), NOW).errors.bufferMin).toBeTruthy();
    expect(validateDraft(draft({ setupMin: "999" }), NOW).errors.setupMin).toBeTruthy();
    expect(validateDraft(draft({ packMin: "181" }), NOW).errors.packMin).toBeTruthy();
    expect(validateDraft(draft({ durationMin: "5" }), NOW).errors.durationMin).toBeTruthy();
    expect(
      validateDraft(draft({ startTime: "12:00", endTime: "12:30" }), NOW).errors.endTime,
    ).toMatch(/No full appointment/);
    expect(validateDraft(draft({ endTime: "11:00" }), NOW).errors.endTime).toMatch(/end after/);
    // setup and packing shrink the usable window: 4h - 90 setup - 90 pack leaves 1h = one 45 min slot
    const r = validateDraft(draft({ setupMin: "90", packMin: "90" }), NOW);
    expect(r.slots).toBe(1);
  });

  it("needs a name and a real price; production starts with nothing pre-set", () => {
    expect(
      validateDraft({ ...EMPTY_DRAFT, localDate: "2026-12-17" }, NOW).errors.serviceName,
    ).toBeTruthy();
    expect(validateService(draft({ price: "0" })).errors.price).toBeTruthy();
    expect(validateService(draft({ price: "abc" })).errors.price).toBeTruthy();
    const empty = draftFromService(null);
    expect(empty.serviceName).toBe("");
    expect(empty.price).toBe("");
    expect(empty.durationMin).toBe("");
  });

  it("suggests noon the day before as the deadline", () => {
    expect(suggestDeadlineDate("2026-12-17")).toBe("2026-12-16");
  });

  it("arrange another visit reuses the previous settings but not the date, deadline or residents", async () => {
    const seeded = await owner.getVisit("visit-fixture-proposed");
    const d = draftFromVisit(seeded);
    expect(d.serviceName).toBe(seeded.service.name);
    expect(d.price).toBe(String(seeded.service.priceCents / 100));
    expect(d.durationMin).toBe(String(seeded.service.durationMin));
    expect(d.bufferMin).toBe(String(seeded.service.bufferMin));
    expect(d.publicArrival).toBe(seeded.publicArrival);
    expect(d.localDate).toBe("");
    expect(d.deadlineDate).toBe("");
    expect(JSON.stringify(d)).not.toContain("Riley");
    expect(JSON.stringify(d)).not.toContain("555");
  });
});

describe("visit decisions (demo client)", () => {
  it("confirms a visit that has just ONE request, and one action confirms it", async () => {
    const v = await owner.createVisit(visitInput());
    await owner.addManualReservation(v.id, {
      slotIndex: 0,
      vehicle: "Fictional Hatchback",
      newCustomer: { name: "Sample Person", phone: "(770) 555-0123" },
      idempotencyKey: key(),
    });
    expect(requestCount(await owner.getVisit(v.id))).toBe(1);
    const c = await owner.confirmVisit(v.id);
    expect(c.status).toBe("confirmed");
    expect(c.appointments.every((a) => a.status === "confirmed")).toBe(true);
    await expect(owner.confirmVisit(v.id)).rejects.toMatchObject({ code: "bad_state" });
  });

  it("closing a proposed visit works; the closed wording never mentions demand", async () => {
    const v = await owner.createVisit(visitInput());
    const closed = await owner.closeVisit(v.id);
    expect(closed.status).toBe("closed");
    expect(CLOSED_TEXT).toBe(
      "This proposed community visit will not be going ahead. You're welcome to request an individual detailing appointment or check the community page for future dates.",
    );
    expect(CLOSED_TEXT).not.toMatch(/interest|insufficient|enough|low|demand/i);
    const text = announcement(closed, {
      businessName: "Bob's Mobile Detail",
      communityName: "Sample Oaks",
      communityUrl: "https://www.example.org/community/c1/",
      visitUrl: "https://www.example.org/community/c1/visit/v1/",
    });
    expect(text).toContain(CLOSED_TEXT);
    expect(text).not.toContain("/visit/v1/");
  });

  it("a proposed visit past its deadline shows 'Closed: deadline passed' and cannot be confirmed", async () => {
    const v = await owner.createVisit(visitInput());
    now = new Date("2026-12-16T12:00:00.000Z"); // after the deadline (Dec 15, noon)
    const after = await owner.getVisit(v.id);
    expect(after.status).toBe("closed");
    expect(after.closeReason).toBe("deadline");
    expect(visitOutcome(after, now)).toBe("Closed: deadline passed");
    await expect(owner.confirmVisit(v.id)).rejects.toMatchObject({ code: "bad_state" });
    expect(promoState(after, now)).toBe("ended");
  });

  it("editing is refused once a request exists", async () => {
    const v = await owner.createVisit(visitInput());
    await owner.updateVisit(v.id, { startTime: "13:00" });
    await owner.addManualReservation(v.id, {
      slotIndex: 0,
      vehicle: "Fictional Car",
      newCustomer: { name: "Sample Person", phone: "(770) 555-0123" },
      idempotencyKey: key(),
    });
    await expect(owner.updateVisit(v.id, { startTime: "12:00" })).rejects.toMatchObject({
      code: "bad_state",
    });
  });
});

describe("what needs attention and the next action", () => {
  it("surfaces the proposed visit that has requests, computed from real visits", async () => {
    const visits = await owner.listVisits();
    const list = attention(visits, () => "Sample Oaks Apartments", NOW);
    expect(list).toHaveLength(1);
    expect(list[0]?.text).toBe("Review Friday's proposed visit");
    expect(list[0]?.detail).toContain("2 requests so far");
  });

  it("groups visits and reports only recorded results", async () => {
    const g = groupVisits(await owner.listVisits(), NOW);
    expect(g.proposed).toHaveLength(1);
    expect(g.confirmed).toHaveLength(1);
    expect(g.previous).toHaveLength(1);
    const r = visitResults(g.confirmed[0] as VisitWithAppointments);
    expect(r).toEqual({ completed: 0, recordedCents: 0, amountsMissing: 0 });
  });

  it.each<[PartnerStageId, boolean, RegExp]>([
    ["prospect", false, /first contact/i],
    ["outreach_sent", false, /follow up/i],
    ["in_conversation", false, /details/i],
    ["active", true, /Arrange a visit|another/i],
    ["active", false, /Share your link/i],
    ["not_proceeding", false, /Nothing to do/i],
  ])("stage %s (community %s) -> %s", (stage, on, re) => {
    const a = partnerNextAction({
      stage,
      followUpDate: "",
      today: "2026-12-07",
      communityOn: on,
      visits: [],
      now: NOW,
    });
    expect(a.text).toMatch(re);
  });

  it("prefers a visit that needs a decision over everything else", async () => {
    const visits = await owner.listVisits("p-207");
    const a = partnerNextAction({
      stage: "prospect",
      followUpDate: "2026-12-01",
      today: "2026-12-07",
      communityOn: true,
      visits,
      now: NOW,
    });
    expect(a.kind).toBe("visit");
    expect(a.text).toBe("Review Friday's proposed visit");
  });
});

describe("promotion links and wording", () => {
  it("only a final https public address is allowed for QR, print and download", () => {
    expect(resolvePromoOrigin("https://www.example.org/").final).toBe(true);
    expect(qrAllowed(resolvePromoOrigin("https://www.example.org"))).toBe(true);
    expect(resolvePromoOrigin("").problem).toBe("missing");
    expect(resolvePromoOrigin("https://bobs-detail-staging.example.workers.dev").problem).toBe(
      "staging",
    );
    expect(resolvePromoOrigin("https://staging.example.org").final).toBe(false);
    expect(resolvePromoOrigin("https://abc.pages.dev").final).toBe(false);
    expect(resolvePromoOrigin("http://www.example.org").problem).toBe("not_https");
    expect(resolvePromoOrigin("https://www.example.org", "staging").final).toBe(false);
    expect(resolvePromoOrigin("not a url").final).toBe(false);
  });

  it("builds community and visit links from the origin and the stable ids", () => {
    const o = resolvePromoOrigin("https://www.example.org/");
    expect(communityUrl(o, "c4k9")).toBe("https://www.example.org/community/c4k9/");
    expect(visitUrl(o, "c4k9", "v7x2")).toBe("https://www.example.org/community/c4k9/visit/v7x2/");
    expect(communityPath("a b")).toBe("/community/a%20b/");
    expect(visitPath("c", "v")).toBe("/community/c/visit/v/");
    // a missing origin yields a path only, never a staging address
    expect(communityUrl(resolvePromoOrigin(""), "c4k9")).toBe("/community/c4k9/");
  });

  const ctx = {
    businessName: "Bob's Mobile Detail",
    communityName: "Oak Ridge Commons (sample)",
    communityUrl: "https://www.example.org/community/c1/",
    visitUrl: "https://www.example.org/community/c1/visit/v1/",
  };

  it("wording follows the visit state: proposed, confirmed, closed", async () => {
    const proposed = await owner.getVisit("visit-fixture-proposed");
    const confirmed = await owner.getVisit("visit-fixture-confirmed");
    const closed = await owner.getVisit("visit-fixture-closed");
    const p = announcement(proposed, ctx, NOW);
    expect(p).toMatch(/Proposed community visit/);
    expect(p).toContain(ctx.visitUrl);
    expect(p).toMatch(/\$65 per vehicle/);
    expect(p).toMatch(/provisional until the visit is confirmed/);
    expect(p).toMatch(/Decision by/);
    expect(p).not.toMatch(/Request your appointment time/);
    const c = announcement(confirmed, ctx, NOW);
    expect(c).toMatch(/^Confirmed:/);
    expect(c).not.toMatch(/proposed/i);
    expect(c).toContain(ctx.visitUrl);
    const x = announcement(closed, ctx, NOW);
    expect(x).toContain(CLOSED_TEXT);
    expect(x).not.toContain(ctx.visitUrl);
    expect(x).toContain(ctx.communityUrl);
    expect(x).not.toMatch(/insufficient/i);
  });

  it("customer messages never mention demand and only the permanent link survives a closure", async () => {
    const closed = await owner.getVisit("visit-fixture-closed");
    const a = closed.appointments[0]!;
    const m = customerMessage(closed, a, ctx);
    expect(m).toContain(CLOSED_TEXT);
    expect(m).not.toMatch(/insufficient|not enough/i);
    expect(communityShareText(ctx)).toContain(ctx.communityUrl);
  });

  it("the flyer shows the real details, a QR only for a final link, and escapes text", () => {
    const base = {
      kind: "visit" as const,
      businessName: "Bob's Mobile Detail",
      phone: "(770) 555-0100",
      communityName: "Oak <Ridge> & Co",
      url: "https://www.example.org/community/c1/visit/v1/",
      date: "Friday, December 11",
      time: "12:00 PM – 4:00 PM",
      service: "Express Refresh",
      price: "$65",
      status: "proposed" as const,
      deadline: "Wednesday, December 9, 12:00 PM",
    };
    const svg = flyerSvg(base);
    expect(svg).toContain("Friday, December 11");
    expect(svg).toContain("$65 per vehicle");
    expect(svg).toContain("Request a time");
    expect(svg).toContain("Decision by Wednesday, December 9, 12:00 PM");
    expect(svg).toContain("Oak &lt;Ridge&gt; &amp; Co");
    expect(svg).toContain("www.example.org/community/c1/visit/v1/");
    expect(svg).toContain('shape-rendering="crispEdges"');
    const preview = flyerSvg({ ...base, preview: true });
    expect(preview).not.toContain('shape-rendering="crispEdges"');
    expect(preview).toContain("PREVIEW");
    expect(flyerSvg({ ...base, kind: "community" })).toContain("At Oak");
  });
  it("leads with the benefit headline and the community name, never the generic 'Detailing visit'", () => {
    const base = {
      kind: "visit" as const,
      businessName: "Bob's Mobile Detail",
      phone: "(770) 555-0100",
      communityName: "Oak Ridge Commons",
      url: "https://www.example.org/community/c1/visit/v1/",
      date: "Friday, December 11",
      time: "12:00 PM – 4:00 PM",
      service: "Express Refresh",
      price: "$65",
      duration: "about 45 min",
      status: "proposed" as const,
      deadline: "Wednesday, December 9, 12:00 PM",
    };
    for (const svg of [
      flyerSvg(base),
      flyerSvg({ ...base, status: "confirmed" }),
      flyerSvg({ ...base, kind: "community" }),
    ]) {
      expect(svg).toContain("A cleaner car,");
      expect(svg).toContain("right here at home.");
      expect(svg).not.toContain("Detailing visit");
      expect(svg).toContain("Oak Ridge Commons");
    }
    const p = flyerSvg(base);
    expect(p).toContain("Proposed visit: not yet confirmed");
    expect(p).toContain("about 45 min");
    expect(flyerSvg({ ...base, status: "confirmed" })).not.toContain("not yet confirmed");
  });
  it("draws the QR code large (at least a quarter of the page width) with no empty band above it", () => {
    const widths = (svg: string) => {
      // the QR group is the <g transform="translate(x y)"> holding a square white rect of the QR size
      const m =
        /<g transform="translate\(([\d.]+) ([\d.]+)\)"><rect width="([\d.]+)" height="([\d.]+)"/.exec(
          svg,
        );
      return { x: Number(m![1]), y: Number(m![2]), size: Number(m![3]) };
    };
    const model = {
      kind: "visit" as const,
      businessName: "Bob's Mobile Detail",
      phone: "(770) 555-0100",
      communityName: "Oak Ridge Commons",
      url: "https://www.example.org/community/c1/visit/v1/",
      date: "Friday, December 11",
      time: "12:00 PM – 4:00 PM",
      service: "Express Refresh",
      price: "$65",
      duration: "about 45 min",
      status: "proposed" as const,
      deadline: "Wednesday, December 9, 12:00 PM",
    };
    for (const m of [
      model,
      { ...model, status: "confirmed" as const },
      { ...model, kind: "community" as const },
    ]) {
      const q = widths(flyerSvg(m));
      expect(q.size / 850).toBeGreaterThanOrEqual(0.26);
      expect(q.y + q.size).toBeLessThan(1100); // inside the page
    }
  });
});

describe("flyer address", () => {
  it("breaks a long address at slashes so no line is cut off, and loses no characters", () => {
    const u = "www.bobsmobiledetail.example/community/ABCDEFGHJKLM/visit/NPQRSTUVWX/";
    const lines = wrapUrl(u, 40);
    expect(lines.join("")).toBe(u);
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(40);
    const huge = "a".repeat(95);
    expect(wrapUrl(huge, 40).join("")).toBe(huge);
  });
  it("visit flyers say Request a time (proposed) or Book a time (confirmed) with the matching deadline", () => {
    const base = {
      kind: "visit" as const,
      businessName: "B",
      phone: "1",
      communityName: "Oak",
      url: "https://x.example/community/c1/visit/v1/",
      date: "Friday",
      time: "noon",
      service: "S",
      price: "$65",
      deadline: "Wed",
    };
    const p = flyerSvg({ ...base, status: "proposed" });
    expect(p).toContain("Request a time");
    expect(p).toContain("Decision by Wed");
    const c = flyerSvg({ ...base, status: "confirmed" });
    expect(c).toContain("Book a time");
    expect(c).toContain("Book by Wed");
    expect(c).not.toContain("Decision by");
  });
});

describe("researched prospects and stage-aware templates", () => {
  it("a prospect card has everything needed and claims no interest", () => {
    const v = prospectView(SAMPLE_PACK.prospects[0]!, SAMPLE_PACK);
    expect(v.name).toBe("Example Apartments");
    expect(v.category).toBe("Apartment community");
    expect(v.location).toBe("Exampleville, Sample County");
    expect(v.sourceLink).toBe("https://example.com/example-apartments");
    expect(v.decisionMaker).toBe("Community manager");
    expect(v.nextAction).toMatch(/Call/);
    expect(v.message?.title).toBe("Phone call script");
    expect(v.message?.body).toContain("Hi, my name is Bob");
    expect(v.toConfirm.length).toBeGreaterThan(3);
    const all = JSON.stringify(v).toLowerCase();
    expect(all).not.toMatch(
      /is interested|has expressed interest|qualified lead|already contacted/,
    );
  });

  it("never selects a disputed phone number", () => {
    const v = prospectView(SAMPLE_PACK.prospects[1]!, SAMPLE_PACK);
    expect(v.phone).toBeNull();
    expect(v.phoneNote).toMatch(/two listings/);
    expect(v.nextAction).not.toMatch(/\d{3}[\s.)-]*\d{3}/);
    expect(v.nextAction).toMatch(/leasing office/);
  });

  it("maps property types to plain categories and offers public search links", () => {
    expect(categoryOf("Garden-style apartment community (built 1998)")).toBe("Apartment community");
    expect(categoryOf("Single-family rental home community")).toBe("Rental home community");
    expect(PARTNER_CATEGORIES.map((c) => c.id)).toEqual([
      "apartments",
      "hoa",
      "rentals",
      "workplaces",
      "fleets",
      "automotive",
      "local",
    ]);
    const links = searchLinks(PARTNER_CATEGORIES[0]!, "Paulding County");
    expect(links.map((l) => l.label)).toEqual([
      "Local map search",
      "Business directory",
      "Official websites",
    ]);
    expect(links.every((l) => l.href.startsWith("https://"))).toBe(true);
  });

  it("adding a potential partner needs only the organization name", () => {
    const id = "7f9c24e8-3b1a-4d6e-9a52-0f1e2d3c4b5a";
    expect(newPartnerInput("  ", id)).toBeNull();
    const r = newPartnerInput("Sample Auto Repair", id);
    expect(r).toMatchObject({
      kind: "partnership",
      org: "Sample Auto Repair",
      stage: "prospect",
      phone: "",
      email: "",
    });
  });

  const ctx = { organization: "Sample Oaks", contactName: "Morgan Lee", city: "Powder Springs" };
  const titles = (s: PartnerStageId) => resourcesForStage(SAMPLE_PACK, s, ctx).map((r) => r.id);

  it("shows only what fits the stage", () => {
    expect(groupForStage("prospect")).toBe("first-contact");
    expect(titles("prospect")).toEqual(
      expect.arrayContaining(["email-apartment", "phone-script", "voicemail", "in-person"]),
    );
    expect(titles("prospect")).not.toContain("fu-interest");
    expect(titles("outreach_sent")).toEqual(["fu-no-response", "fu-second"]);
    const talking = titles("in_conversation");
    expect(talking).toEqual(expect.arrayContaining(["fu-interest", "fu-info-request", "proposal"]));
    expect(talking.some((t) => t.startsWith("faq-"))).toBe(true);
    expect(talking).not.toContain("email-apartment");
    const active = titles("active");
    expect(active).toEqual(expect.arrayContaining(["fu-after-first-day", "checklist"]));
    expect(titles("not_proceeding")).toEqual(["fu-reconnect"]);
  });

  it("fills the partner's name and keeps unknown values visible, never inventing contacts", () => {
    const r = resourcesForStage(SAMPLE_PACK, "prospect", ctx).find(
      (x) => x.id === "email-apartment",
    )!;
    expect(r.body).toContain("Hi Morgan,");
    expect(r.subject).toContain("Sample Oaks");
    expect(r.missing).toContain("partnershipsUrl");
    const none = resourcesForStage(SAMPLE_PACK, "prospect", { ...ctx, contactName: "" }).find(
      (x) => x.id === "email-apartment",
    )!;
    expect(none.missing).toContain("managerName");
  });

  it("customer messages are review and referral requests only", () => {
    const ids = customerResources(SAMPLE_PACK).map((r) => r.id);
    expect(ids).toEqual(
      expect.arrayContaining(["cust-review-sms", "cust-review-email", "cust-referral-sms"]),
    );
    expect(ids).not.toContain("cust-reminder");
    expect(ids).not.toContain("cust-confirm");
  });
});

describe("owner-only fields never reach the public payload", () => {
  it("public community and visit payloads carry no private settings", async () => {
    const s = await owner.getCommunitySettings("p-207");
    expect(s.privateAccess).toBeTruthy();
    expect(s.address).toBeTruthy();
    const community = JSON.stringify(await pub.getCommunity(DEMO_FIXTURE_COMMUNITY_ID));
    const v = await owner.getVisit("visit-fixture-proposed");
    const visit = JSON.stringify(await pub.getVisit(DEMO_FIXTURE_COMMUNITY_ID, v.publicId));
    for (const text of [community, visit])
      for (const secret of [s.privateAccess, s.permissionNotes, s.utilities, s.address])
        expect(text).not.toContain(secret);
    for (const key of [
      "privateAccess",
      "permissionNotes",
      "utilities",
      "address",
      "customerName",
      "phone",
      "notes",
    ])
      expect(community + visit).not.toContain(`"${key}"`);
  });

  it("the community id is stable and renaming never changes it", async () => {
    const before = await owner.getCommunitySettings("p-207");
    const after = await owner.saveCommunitySettings("p-207", { publicName: "Renamed (sample)" });
    expect(after.communityId).toBe(before.communityId);
    expect(after.publicName).toBe("Renamed (sample)");
  });
});
