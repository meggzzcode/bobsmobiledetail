import { beforeEach, describe, expect, it } from "vitest";
import { csvCell, toCsv } from "@/shared/csv";
import {
  escapeLike,
  normalizeEmail,
  normalizeOrg,
  normalizePhone,
  searchGroups,
} from "@/shared/normalize";
import { checkCompletionDate, completionSchema, patchSchema } from "@/shared/inquiry";
import { parseCompletionForm } from "@/features/manager/completion";
import {
  findHistoryLocal,
  matchesSearch,
  PAGE_SIZE,
  searchLocal,
  toExportRecord,
} from "@/features/manager/search";
import { SAMPLE_INQUIRIES } from "@/features/manager/sample-inquiries";
import {
  inquirySource,
  removeInquiry,
  resetManager,
  setCompletion,
} from "@/features/manager/store";
import type { Inquiry } from "@/features/manager/types";

// Fictional data only.
const base = {
  origin: "sample" as const,
  status: "new" as const,
  note: "",
  location: "GA",
  notes: "",
  receivedAt: "2026-01-01T00:00:00Z",
};
const quote = (id: string, over: Partial<Inquiry> = {}): Inquiry =>
  ({
    ...base,
    kind: "quote",
    id,
    name: "Pat",
    phone: "(770) 555-0100",
    email: "pat@example.com",
    vehicle: "",
    makeModel: "",
    concern: "",
    service: "",
    condition: "",
    preferredDate: "",
    preferredTime: "",
    flexibleDates: false,
    recurring: false,
    ...over,
  }) as Inquiry;
const partner = (id: string, over: Partial<Inquiry> = {}): Inquiry =>
  ({
    ...base,
    kind: "partnership",
    id,
    name: "Alex",
    phone: "(404) 555-0111",
    email: "alex@example.com",
    org: "Sample Oaks Apartments",
    propertyType: "",
    arrangement: "",
    timeframe: "",
    interest: "",
    ...over,
  }) as Inquiry;
const F = { filter: "all", kind: "all" } as const;

describe("normalization", () => {
  it("normalizes phones to digits without a leading US 1", () => {
    for (const v of [
      "(770) 555-0100",
      "770.555.0100",
      "+1 770 555 0100",
      "1-770-555-0100",
      "7705550100",
    ])
      expect(normalizePhone(v)).toBe("7705550100");
    expect(normalizePhone("+44 20 7946 0958")).toBe("442079460958");
  });
  it("normalizes email and organization", () => {
    expect(normalizeEmail("  Pat@Example.COM ")).toBe("pat@example.com");
    expect(normalizeOrg("  Sample   OAKS\tApartments ")).toBe("sample oaks apartments");
  });
  it("escapes LIKE wildcards", () => {
    expect(escapeLike("50%_off\\")).toBe("50\\%\\_off\\\\");
  });
  it("turns phone-looking text into one phone group and words into AND-ed groups", () => {
    expect(searchGroups("+1 (770) 555-0100")).toEqual([
      { text: "+1 (770) 555-0100", phone: "7705550100" },
    ]);
    expect(searchGroups("sam dallas")).toEqual([
      { text: "sam", phone: null },
      { text: "dallas", phone: null },
    ]);
    expect(searchGroups("   ")).toEqual([]);
    expect(searchGroups("x".repeat(500))[0]!.text.length).toBe(80);
  });
});

describe("demo search", () => {
  const list = [
    quote("q-1", { name: "Jordan Lee", email: "Jordan.Lee@Example.com", phone: "+1 770 555 0142" }),
    quote("q-2", { name: "Casey", phone: "(404) 555-0109", email: "casey@example.com" }),
    partner("p-1", { name: "Morgan", org: "  Sample   Oaks Apartments" }),
  ];
  const find = (q: string) => searchLocal(list, { q, ...F }).inquiries.map((i) => i.id);
  it("finds by name, email, reference, organization and phone (any format)", () => {
    expect(find("jordan")).toEqual(["q-1"]);
    expect(find("JORDAN.LEE@example")).toEqual(["q-1"]);
    expect(find("Q-2")).toEqual(["q-2"]);
    expect(find("sample oaks")).toEqual(["p-1"]);
    for (const q of ["(770) 555-0142", "770.555.0142", "+1 770 555 0142", "7705550142"])
      expect(find(q)).toEqual(["q-1"]);
    expect(find("zzz")).toEqual([]);
  });
  it("treats wildcard characters literally", () => {
    expect(find("%")).toEqual([]);
    expect(find("_")).toEqual([]);
    expect(matchesSearch(quote("q-9", { name: "100% Real" }), "100%")).toBe(true);
  });
  it("combines search with status and type filters and reports chip counts", () => {
    const l = [
      quote("q-1", { name: "Sam" }),
      quote("q-2", { name: "Sam", status: "completed" }),
      partner("p-1", { name: "Sam P" }),
    ];
    const r = searchLocal(l, { q: "sam", filter: "new", kind: "quote" });
    expect(r.inquiries.map((i) => i.id)).toEqual(["q-1"]);
    expect(r.counts).toEqual({
      all: 2,
      new: 1,
      open: 1,
      "follow-up": 0,
      arranged: 0,
      completed: 1,
      closed: 0,
      finished: 1,
      dated: 0,
      due: 0,
    });
  });
  it("paginates beyond one page", () => {
    const many = Array.from({ length: 60 }, (_, n) =>
      quote(`q-${n}`, { receivedAt: new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString() }),
    );
    const a = searchLocal(many, { q: "", ...F });
    expect([a.inquiries.length, a.total, a.hasMore]).toEqual([PAGE_SIZE, 60, true]);
    expect(a.inquiries[0]!.id).toBe("q-59");
    const c = searchLocal(many, { q: "", ...F }, PAGE_SIZE, 50);
    expect([c.inquiries.length, c.hasMore]).toEqual([10, false]);
  });
});

describe("demo returning-customer matching", () => {
  it("matches same phone or email, never a name alone", () => {
    const me = quote("q-1", { name: "Jordan", phone: "(770) 555-0142", email: "j@example.com" });
    const all = [
      me,
      quote("q-2", { name: "Other", phone: "+1 770.555.0142", email: "x@example.com" }),
      quote("q-3", { name: "Else", phone: "(404) 555-0000", email: "J@EXAMPLE.com" }),
      quote("q-4", { name: "Jordan", phone: "(678) 555-0001", email: "j4@example.com" }),
    ];
    const h = findHistoryLocal(all, me);
    expect(h.map((m) => [m.inquiry.id, m.matchedBy])).toEqual([
      ["q-2", ["phone"]],
      ["q-3", ["email"]],
    ]);
  });
  it("matches partnerships by organization, case/space-insensitively, and not quotes", () => {
    const me = partner("p-1");
    const all = [
      me,
      partner("p-2", {
        org: " sample  OAKS  apartments ",
        phone: "(404) 555-0222",
        email: "b@example.com",
      }),
      partner("p-3", { org: "Other Place", phone: "(404) 555-0333", email: "c@example.com" }),
      quote("q-1", { phone: "(404) 555-0444", email: "q@example.com" }),
    ];
    expect(findHistoryLocal(all, me).map((m) => [m.inquiry.id, m.matchedBy])).toEqual([
      ["p-2", ["organization"]],
    ]);
  });
  it("the sample data shows a returning customer and a returning organization", () => {
    const q = SAMPLE_INQUIRIES.find((i) => i.id === "q-1042")!;
    expect(findHistoryLocal(SAMPLE_INQUIRIES, q).map((m) => m.inquiry.id)).toEqual(["q-1030"]);
    const p = SAMPLE_INQUIRIES.find((i) => i.id === "p-207")!;
    expect(findHistoryLocal(SAMPLE_INQUIRIES, p).map((m) => [m.inquiry.id, m.matchedBy])).toEqual([
      ["p-188", ["organization"]],
    ]);
  });
});

describe("completion details", () => {
  const form = (o: Partial<Record<"service" | "amount" | "completedOn" | "notes", string>>) => ({
    service: "",
    amount: "",
    completedOn: "",
    notes: "",
    ...o,
  });
  const now = new Date("2026-12-03T15:00:00Z");
  it("accepts all-optional input and treats an empty form as clearing", () => {
    expect(parseCompletionForm(form({}), now)).toEqual({ ok: true, value: null });
    const r = parseCompletionForm(
      form({ service: "Full detail", amount: "$1,250.50", completedOn: "2026-12-01", notes: "ok" }),
      now,
    );
    expect(r).toMatchObject({ ok: true, value: { service: "Full detail", amount: 1250.5 } });
  });
  it.each([
    ["negative", form({ amount: "-5" })],
    ["too many decimals", form({ amount: "5.555" })],
    ["words", form({ amount: "lots" })],
    ["over cap", form({ amount: "100000.01" })],
    ["bad date", form({ completedOn: "2026-02-31" })],
    ["future date", form({ completedOn: "2026-12-05" })],
    ["too old", form({ completedOn: "2001-01-01" })],
    ["long service", form({ service: "x".repeat(121) })],
    ["long notes", form({ notes: "x".repeat(1001) })],
  ])("rejects %s", (_n, f) => {
    expect(parseCompletionForm(f, now).ok).toBe(false);
  });
  it("shares the Worker's schema rules", () => {
    expect(completionSchema.safeParse({ amount: -1 }).success).toBe(false);
    expect(completionSchema.safeParse({ amount: 100000 }).success).toBe(true);
    expect(completionSchema.safeParse({ amount: 1.005 }).success).toBe(false);
    expect(checkCompletionDate("2026-12-03", now)).toBeNull();
    expect(checkCompletionDate("2026-12-04", now)).not.toBeNull();
    expect(patchSchema.safeParse({ completion: null }).success).toBe(true);
    expect(patchSchema.safeParse({}).success).toBe(false);
  });
  beforeEach(() => resetManager());
  it("the demo store records details without touching the original request, and can delete", () => {
    const before = { ...inquirySource.get("q-1042")! };
    setCompletion("q-1042", {
      service: "Done",
      amountCents: 12000,
      completedOn: "2026-12-01",
      notes: "",
    });
    const after = inquirySource.get("q-1042")!;
    expect(after.completion?.amountCents).toBe(12000);
    expect({ ...after, completion: undefined }).toEqual({ ...before, completion: undefined });
    removeInquiry("q-1042");
    expect(inquirySource.get("q-1042")).toBeUndefined();
  });
});

describe("CSV safety (shared by the Worker and the demo)", () => {
  it.each(["=1+1", "+1", "-1", "@x", "\tx", "\rx"])("neutralizes a cell starting with %j", (v) => {
    expect(csvCell(v)).toBe(`"'${v}"`);
  });
  it("quotes and escapes", () => {
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("a\nb")).toBe('"a\nb"');
    expect(csvCell(null)).toBe('""');
    expect(csvCell("safe")).toBe('"safe"');
  });
  it("demo export has a header, CRLF rows and no formula cells", () => {
    const evil = quote("q-9", { name: "=cmd()" });
    const csv = toCsv([toExportRecord(evil), toExportRecord(partner("p-9"))]);
    expect(csv.startsWith(String.fromCharCode(0xfeff))).toBe(true);
    expect(csv.split("\r\n")).toHaveLength(4);
    expect(csv).toContain(`"'=cmd()"`);
    expect(csv).toContain(`"Partnership"`);
  });
});
