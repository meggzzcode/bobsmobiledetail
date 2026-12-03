import { beforeEach, describe, expect, it } from "vitest";
import {
  addManual,
  patchLocal,
  removeInquiry,
  resetManager,
  setCompletion,
  setLinkCodeLocal,
  setStatus,
} from "@/features/manager/store";
import { inquirySource } from "@/features/manager/store";
import {
  findHistoryLocal,
  partnerActivityLocal,
  searchLocal,
  toExportRecord,
} from "@/features/manager/search";
import { quoteLink } from "@/components/manager/outbound";
import { toCsv } from "@/shared/csv";
import { todayInGeorgia, PARTNER_CODE_RE } from "@/shared/inquiry";
import {
  LEAD_SOURCES,
  PARTNER_STAGES,
  REF_RE,
  effectiveStage,
  followUpBucket,
  manualSchema,
  newPartnerCode,
  ownerPatchSchema,
  statusForStage,
  summarizeActivity,
} from "@/shared/outbound";
import { cleanPartnerRef, toQuoteInput } from "@/features/inquiry/submit";
import { EMPTY_QUOTE } from "@/features/quote/message";
import type { Inquiry, PartnerInquiry, QuoteInquiry } from "@/features/manager/types";

// Fictional data only.
const day = (n: number) => todayInGeorgia(new Date(Date.now() + n * 86_400_000));
const parse = (o: Record<string, unknown>) => {
  const r = manualSchema.safeParse({ submissionId: crypto.randomUUID(), ...o });
  if (!r.success) throw new Error(JSON.stringify(r.error.issues));
  return r.data;
};
const get = (id: string) => inquirySource.get(id)!;
const quoteOf = (id: string) => get(id) as QuoteInquiry;
const partnerOf = (id: string) => get(id) as PartnerInquiry;
const addQ = (over: Record<string, unknown> = {}) => {
  const r = addManual(parse({ kind: "quote", name: "Walk Up", ...over }));
  if (r === "invalid") throw new Error("invalid");
  return r as QuoteInquiry;
};
const addP = (over: Record<string, unknown> = {}) => {
  const r = addManual(parse({ kind: "partnership", org: "Sample Oaks Apartments", ...over }));
  if (r === "invalid") throw new Error("invalid");
  return r as PartnerInquiry;
};

beforeEach(() => {
  resetManager();
  for (const i of [...inquirySource.list()]) removeInquiry(i.id);
});

describe("shared outbound rules", () => {
  it("has the required lead sources and the seven stages in order", () => {
    expect(LEAD_SOURCES.map((s) => s.label)).toEqual([
      "Website",
      "Referral",
      "Partner",
      "Walk-up / flyer",
      "Facebook / social",
      "Phone call",
      "Other",
    ]);
    expect(PARTNER_STAGES.map((s) => s.label)).toEqual([
      "Prospect identified",
      "Outreach sent",
      "In conversation",
      "Interested",
      "Service day agreed",
      "Active partnership",
      "Not proceeding",
    ]);
  });
  it("buckets follow-up dates", () => {
    expect(followUpBucket("2026-12-01", "2026-12-03")).toBe("overdue");
    expect(followUpBucket("2026-12-03", "2026-12-03")).toBe("today");
    expect(followUpBucket("2026-12-04", "2026-12-03")).toBe("upcoming");
  });
  it("accepts both reference formats and nothing else", () => {
    for (const ok of ["Q-ABCDEFGH", "P-23456789", "QM-ABCDEFGH", "PM-ABCDEFGH"])
      expect(REF_RE.test(ok), ok).toBe(true);
    for (const bad of ["QMM-ABCDEFGH", "X-ABCDEFGH", "Q-ABCDEFG", "q-abcdefgh", "Q-ABCDEFGHI"])
      expect(REF_RE.test(bad), bad).toBe(false);
  });
  it("generates well-formed, distinct 10-character partner codes", () => {
    const seen = new Set<string>();
    for (let n = 0; n < 500; n++) {
      const c = newPartnerCode();
      expect(PARTNER_CODE_RE.test(c)).toBe(true);
      seen.add(c);
    }
    expect(seen.size).toBe(500);
  });
  it("manual input needs a name or organization, nothing else", () => {
    expect(
      manualSchema.safeParse({ kind: "quote", submissionId: crypto.randomUUID() }).success,
    ).toBe(false);
    expect(parse({ kind: "quote", org: "Corner Garage" }).org).toBe("Corner Garage");
    expect(parse({ kind: "partnership", name: "Just a name" }).kind).toBe("partnership");
    expect(manualSchema.safeParse({ kind: "quote", name: "x", phone: "123" }).success).toBe(false);
    expect(ownerPatchSchema.safeParse({}).success).toBe(false);
    expect(ownerPatchSchema.safeParse({ partnerStage: "active" }).success).toBe(true);
    expect(ownerPatchSchema.safeParse({ partnerStage: "other" }).success).toBe(false);
  });
  it("summarizeActivity counts only completed actual amounts", () => {
    const row = (
      id: string,
      status: Inquiry["status"],
      cents: number | null,
    ): Parameters<typeof summarizeActivity>[0][number] => ({
      id,
      name: id,
      status,
      receivedAt: "2026-01-01T00:00:00Z",
      completion:
        cents === null ? null : { amountCents: cents, completedOn: "2026-02-01", service: "x" },
    });
    const a = summarizeActivity([
      row("a", "completed", 10000),
      row("b", "completed", null),
      row("c", "quoted", 99999), // not completed: never counted
      row("d", "agreed", null),
    ]);
    expect(a).toMatchObject({ associatedCount: 4, completedCount: 2, revenueCents: 10000 });
  });
});

describe("public quote link code in the form payload", () => {
  const Q = {
    ...EMPTY_QUOTE,
    firstName: "Sam",
    phone: "(770) 555-0100",
    email: "s@example.com",
    vehicle: "suv",
    concern: "pet-hair",
    location: "Dallas, GA",
  };
  const ID = "7f9c24e8-3b1a-4d6e-9a52-0f1e2d3c4b5a";
  it("carries a well-formed code as partnerRef and drops anything else", () => {
    expect(toQuoteInput(Q, ID, "ABCDEFGHJK")).toMatchObject({ partnerRef: "ABCDEFGHJK" });
    expect("partnerRef" in toQuoteInput(Q, ID)).toBe(false);
    for (const bad of ["short", "abcdefghjk", "ABCDEFGHJK1", "<script>", "ABCDEFGHIO"])
      expect("partnerRef" in toQuoteInput(Q, ID, bad), bad).toBe(false);
    expect(cleanPartnerRef(undefined)).toBeUndefined();
    expect(cleanPartnerRef(42)).toBeUndefined();
  });
  it("builds the owner's copyable link from the site address (relative when unset)", () => {
    expect(quoteLink("ABCDEFGHJK")).toMatch(/\/request-quote\/\?ref=ABCDEFGHJK$/);
  });
});

describe("demo store: manual records", () => {
  it("adds a customer and a partnership as Contacted, owner-added, with no notification", () => {
    const q = addQ({ phone: "(770) 555-0150", leadSource: "walk-up", note: "met at the car wash" });
    const p = addP();
    expect(q.id).toMatch(/^qm-demo-/);
    expect(p.id).toMatch(/^pm-demo-/);
    expect(q).toMatchObject({
      addedBy: "manual",
      status: "contacted",
      note: "met at the car wash",
    });
    expect(p.extras).toMatchObject({ stage: "prospect", linkCode: null });
    expect(inquirySource.list().map((i) => i.id)).toEqual([p.id, q.id]); // newest first
  });
  it("refuses a partner link to a non-partnership and an out-of-range follow-up", () => {
    const other = addQ();
    expect(
      addManual({ ...parse({ kind: "quote", name: "A" }), partnerId: other.id } as never),
    ).toBe("invalid");
    expect(addManual(parse({ kind: "quote", name: "A", followUpDate: "2999-01-01" }))).toBe(
      "invalid",
    );
  });
});

describe("demo store: updates mirror the Worker", () => {
  it("maps stage to status", () => {
    const p = addP();
    expect(patchLocal(p.id, { partnerStage: "service_day_agreed" })).toBe("ok");
    expect(get(p.id).status).toBe("agreed");
    patchLocal(p.id, { partnerStage: "not_proceeding" });
    expect(get(p.id).status).toBe("closed");
    patchLocal(p.id, { partnerStage: "interested" });
    expect(get(p.id).status).toBe("contacted");
    patchLocal(p.id, { partnerStage: "not_proceeding", status: "quoted" });
    expect(get(p.id).status).toBe("quoted");
    expect(statusForStage("not_proceeding", "completed")).toBe("completed");
    expect(effectiveStage(null, "closed")).toBe("not_proceeding");
  });
  it("keeps notes (append, delete, cap), arrangements and service days", () => {
    const p = addP();
    patchLocal(p.id, { arrangement: "One Saturday per quarter" }, new Date("2026-05-01T12:00:00Z"));
    patchLocal(p.id, { addNote: "Called the manager" }, new Date("2026-05-01T12:00:00Z"));
    patchLocal(p.id, { addNote: "Sent flyer" }, new Date("2026-05-02T12:00:00Z"));
    expect(partnerOf(p.id).extras?.agreed).toBe("One Saturday per quarter");
    expect(partnerOf(p.id).extras?.log.map((e) => e.text)).toEqual([
      "Called the manager",
      "Sent flyer",
    ]);
    patchLocal(p.id, { deleteNote: partnerOf(p.id).extras!.log[0]!.at });
    expect(partnerOf(p.id).extras?.log.map((e) => e.text)).toEqual(["Sent flyer"]);
    expect(
      patchLocal(p.id, {
        serviceDays: [
          { date: "2026-03-01", note: "" },
          { date: "2026-04-01", note: "x" },
        ],
      }),
    ).toBe("ok");
    expect(partnerOf(p.id).extras?.serviceDays.map((d) => d.date)).toEqual([
      "2026-04-01",
      "2026-03-01",
    ]);
    expect(patchLocal(p.id, { serviceDays: [{ date: "2999-01-01", note: "" }] })).toBe("invalid");
    for (let n = 0; n < 29; n++) expect(patchLocal(p.id, { addNote: `n${n}` })).toBe("ok");
    expect(patchLocal(p.id, { addNote: "too many" })).toBe("invalid");
  });
  it("refuses fields on the wrong kind and bad follow-up dates", () => {
    const q = addQ();
    const p = addP();
    expect(patchLocal(q.id, { partnerStage: "active" })).toBe("invalid");
    expect(patchLocal(p.id, { partnerId: p.id })).toBe("invalid");
    expect(patchLocal(q.id, { followUpDate: "2999-01-01" })).toBe("invalid");
    expect(patchLocal(q.id, { followUpDate: day(3) })).toBe("ok");
    expect(patchLocal(q.id, { followUpDate: "" })).toBe("ok");
    expect(quoteOf(q.id).followUpDate).toBe("");
  });
  it("generates and revokes a (fictional) quote-link code", () => {
    const p = addP();
    setLinkCodeLocal(p.id, "generate");
    expect(partnerOf(p.id).extras?.linkCode).toMatch(PARTNER_CODE_RE);
    setLinkCodeLocal(p.id, "revoke");
    expect(partnerOf(p.id).extras?.linkCode).toBeNull();
  });
});

describe("demo store: attribution and revenue", () => {
  it("links to partnerships only, counts completed actual amounts only, and keeps customers when a partnership is deleted", () => {
    const p = addP();
    const a = addQ({ name: "A" });
    const b = addQ({ name: "B" });
    const c = addQ({ name: "C" });
    const d = addQ({ name: "D" });
    for (const q of [a, b, c, d]) expect(patchLocal(q.id, { partnerId: p.id })).toBe("ok");
    expect(patchLocal(a.id, { partnerId: b.id })).toBe("invalid");
    expect(patchLocal(a.id, { partnerId: "pm-demo-999" })).toBe("invalid");
    setStatus(a.id, "completed");
    setCompletion(a.id, {
      service: "Full",
      amountCents: 12500,
      completedOn: "2026-03-01",
      notes: "",
    });
    setStatus(b.id, "completed");
    setCompletion(b.id, { service: "", amountCents: 8050, completedOn: "", notes: "" });
    setStatus(c.id, "quoted");
    setCompletion(c.id, { service: "", amountCents: 99999, completedOn: "", notes: "" }); // never counts
    const act = partnerActivityLocal(inquirySource.list(), p.id);
    expect(act).toMatchObject({ associatedCount: 4, completedCount: 2, revenueCents: 20550 });
    removeInquiry(p.id);
    expect(inquirySource.list()).toHaveLength(4);
    expect(quoteOf(a.id).partnerId).toBeNull();
  });
});

describe("demo store: search, filters, history, export", () => {
  it("filters by follow-up date (soonest first, finished excluded) and by origin", () => {
    const a = addQ({ name: "A", followUpDate: day(3) });
    const b = addP({ followUpDate: day(-2) });
    const c = addQ({ name: "C", followUpDate: day(0) });
    const d = addQ({ name: "D", followUpDate: day(1) });
    addQ({ name: "E" });
    setStatus(d.id, "closed");
    const r = searchLocal(inquirySource.list(), { q: "", filter: "dated", kind: "all" });
    expect(r.inquiries.map((i) => i.id)).toEqual([b.id, c.id, a.id]);
    expect(r.counts.dated).toBe(3);
    const web = { ...quoteOf(a.id), id: "q-web", addedBy: "website" as const, followUpDate: "" };
    const list = [...inquirySource.list(), web];
    expect(
      searchLocal(list, { q: "", filter: "all", kind: "all", origin: "website" }).inquiries.map(
        (i) => i.id,
      ),
    ).toEqual(["q-web"]);
    expect(searchLocal(list, { q: "", filter: "all", kind: "all", origin: "manual" }).total).toBe(
      5,
    );
  });
  it("finds by organization (also on customers), contact and phone in any format", () => {
    const q = addQ({ name: "Dana", org: "Corner Garage LLC", phone: "+1 (770) 555-0177" });
    const p = addP({ org: "Maple Court", phone: "404.555.0123" });
    const f = (s: string) =>
      searchLocal(inquirySource.list(), { q: s, filter: "all", kind: "all" }).inquiries.map(
        (i) => i.id,
      );
    expect(f("corner garage")).toEqual([q.id]);
    expect(f("770-555-0177")).toEqual([q.id]);
    expect(f("(404) 555-0123")).toEqual([p.id]);
    expect(f(p.id)).toEqual([p.id]);
  });
  it("never merges organizations by name: exact normalized match only, shown as a possible match", () => {
    const a = addP({
      org: "Sample Oaks Apartments",
      phone: "(404) 555-0111",
      email: "a@example.com",
    });
    const b = addP({
      org: "  sample   OAKS apartments ",
      phone: "(770) 555-0222",
      email: "b@example.com",
    });
    const c = addP({ org: "Sample Oaks", phone: "(678) 555-0333", email: "c@example.com" });
    const cust = addQ({ name: "Sample Oaks Apartments", org: "Sample Oaks Apartments" });
    const m = findHistoryLocal(inquirySource.list(), a);
    expect(m.map((x) => x.inquiry.id)).toEqual([b.id]);
    expect(m[0]!.matchedBy).toEqual(["organization"]);
    expect(m.some((x) => [c.id, cust.id].includes(x.inquiry.id))).toBe(false);
    expect(findHistoryLocal(inquirySource.list(), cust)).toEqual([]);
    expect(inquirySource.list()).toHaveLength(4); // nothing merged
  });
  it("exports the new columns and neutralises formulas", () => {
    const p = addP({
      org: '=HYPERLINK("x")',
      name: "+SUM(1)",
      leadSource: "other",
      leadSourceNote: "@flyer",
      followUpDate: day(4),
    });
    const q = addQ({ name: "-2+3", note: "=1+1" });
    patchLocal(q.id, { partnerId: p.id });
    const csv = toCsv(inquirySource.list().map(toExportRecord));
    const header = csv.split("\r\n")[0]!;
    for (const h of [
      "Added by",
      "Lead source",
      "Follow-up date",
      "Partnership stage",
      "Referred by partnership (reference)",
    ])
      expect(header).toContain(`"${h}"`);
    expect(csv).toContain('"Owner (added manually)"');
    expect(csv).toContain('"Other: @flyer"');
    expect(csv).toContain('"Prospect identified"');
    expect(csv).toContain(`"${p.id}"`);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain(`"'+SUM(1)"`);
    expect(csv).toContain(`"'-2+3"`);
  });
});
