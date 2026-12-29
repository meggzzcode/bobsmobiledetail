/**
 * Replaceable inquiry data source for the Business Manager screens.
 *  - Demonstration mode: fictional in-memory store (nothing leaves the browser).
 *  - Live mode: the protected Worker API (`/api/owner/*`, behind Cloudflare Access).
 * Customer records are held in React Query's in-memory cache only: never localStorage, IndexedDB,
 * URLs or the service worker cache.
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { DEMO_MODE } from "@/config/demo";
import { API_BASE } from "@/config/runtime";
import { CONCERNS, CONDITIONS, VEHICLES } from "@/features/quote/options";
import { formatPreferredDate, type TimeWindow } from "@/features/quote/message";
import { quoteContent } from "@/content";
import {
  todayInGeorgia,
  type CompletionInput,
  type HistoryMatchDto,
  type InquiryStatusId,
  type OwnerInquiryDto,
} from "@/shared/inquiry";
import { toCsv } from "@/shared/csv";
import type { ManualInput, OwnerPatch, PartnerActivityDto } from "@/shared/outbound";
import {
  addManual as demoAddManual,
  patchLocal as demoPatchLocal,
  setLinkCodeLocal as demoSetLinkCode,
  removeInquiry as demoRemove,
  setCompletion as demoSetCompletion,
  setNote as demoSetNote,
  setStatus as demoSetStatus,
  setRetentionLocal as demoSetRetention,
  useManager,
} from "./store";
import { toCompletion } from "./completion";
import {
  DEMO_HEALTH,
  type HealthReport,
  type RetentionMode,
  type RetentionSettings,
} from "./health";
import {
  findHistoryLocal,
  partnerActivityLocal,
  PAGE_SIZE,
  searchLocal,
  toExportRecord,
  type HistoryMatch,
  type SearchPage,
} from "./search";
import {
  matchesInquiryFilter,
  type Inquiry,
  type InquiryFilter,
  type InquiryStatus,
  type KindFilter,
  type OriginFilter,
} from "./types";

export type LoadState = "loading" | "ready" | "error";
export interface InquiryList {
  state: LoadState;
  /** True when the owner's sign-in session ended (not just a network problem). */
  authExpired: boolean;
  inquiries: Inquiry[];
  retry: () => void;
}

const windows = quoteContent.timeWindows as TimeWindow[];
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Turns a stored record into the manager's display model (ids become human labels). */
export function dtoToInquiry(d: OwnerInquiryDto): Inquiry {
  const x = d.details;
  const base = {
    id: d.id,
    receivedAt: d.receivedAt,
    status: d.status as InquiryStatus,
    note: d.note,
    name: d.name,
    phone: d.phone,
    email: d.email,
    location: d.location,
    notes: str(x["notes"]),
    cameFrom: str(x["source"]),
    origin: "live" as const,
    completion: d.completion,
    addedBy: d.origin,
    leadSource: d.leadSource,
    leadSourceNote: d.leadSourceNote,
    followUpDate: d.followUpDate,
    partnerId: d.referredBy?.id ?? null,
    partnerLabel: d.referredBy?.label ?? "",
  };
  if (d.kind === "partnership") {
    return {
      ...base,
      kind: "partnership",
      org: str(x["org"]),
      propertyType: str(x["type"]),
      arrangement: str(x["arrangement"]),
      timeframe: str(x["timeframe"]),
      interest: str(x["interest"]),
      ...(d.partner
        ? {
            extras: {
              stage: d.partner.stage,
              agreed: d.partner.arrangement,
              log: d.partner.log,
              serviceDays: d.partner.serviceDays,
              linkCode: d.partner.linkCode,
            },
          }
        : {}),
    };
  }
  const w = windows.find((t) => t.id === x["time"]);
  return {
    ...base,
    kind: "quote",
    vehicle: VEHICLES.find((v) => v.id === x["vehicle"])?.label ?? str(x["vehicle"]),
    makeModel: str(x["makeModel"]),
    concern: CONCERNS.find((c) => c.id === x["concern"])?.label ?? str(x["concern"]),
    service: str(x["service"]),
    condition: str(x["condition"]),
    preferredDate: formatPreferredDate(str(x["date"])),
    preferredTime: w ? `${w.label} — ${w.range}` : "",
    flexibleDates: x["flexibleDates"] === true,
    recurring: x["recurring"] === true,
    org: str(x["org"]),
    ...quoteExtras(x, d),
  };
}

/** Bob reads the same words the customer picked. */
const CONDITION_LABELS: Record<string, string> = Object.fromEntries(
  CONDITIONS.map((c) => [c.id, c.label]),
);
const list = (v: unknown) =>
  typeof v === "string" && v ? v.split(",").filter((s) => s.trim()) : [];

/** Website quote fields that only exist on records made by the new form (all optional). */
function quoteExtras(x: OwnerInquiryDto["details"], d: OwnerInquiryDto) {
  const concerns = list(x["concerns"]).map((id) => CONCERNS.find((c) => c.id === id)?.label ?? id);
  const pref = str(x["contactPreference"]);
  const prefTyped: "text" | "call" | "email" | null =
    pref === "text" || pref === "call" || pref === "email" ? pref : null;
  return {
    ...(str(x["serviceId"]) ? { serviceId: str(x["serviceId"]) } : {}),
    ...(concerns.length ? { concerns } : {}),
    ...(CONDITION_LABELS[str(x["conditionChoice"])]
      ? { conditionLabel: CONDITION_LABELS[str(x["conditionChoice"])]! }
      : {}),
    ...(list(x["extras"]).length ? { extraIds: list(x["extras"]) } : {}),
    ...(str(x["street"]) ? { street: str(x["street"]) } : {}),
    ...(str(x["city"]) ? { city: str(x["city"]) } : {}),
    ...(str(x["zip"]) ? { zip: str(x["zip"]) } : {}),
    ...(prefTyped ? { contactPreference: prefTyped } : {}),
    ...(typeof x["additionalVehicle"] === "boolean"
      ? { additionalVehicle: x["additionalVehicle"] }
      : {}),
    ...(str(x["vehicle2"])
      ? {
          secondVehicle: [
            VEHICLES.find((v) => v.id === x["vehicle2"])?.label ?? str(x["vehicle2"]),
            str(x["makeModel2"]),
          ]
            .filter(Boolean)
            .join(" · "),
        }
      : {}),
    pricing: d.pricing ?? null,
  };
}

export class AuthError extends Error {}
export class NotFoundError extends Error {}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = init.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json" };
  if (method !== "GET") {
    headers["Content-Type"] = "application/json";
    headers["X-Requested-With"] = "manager"; // checked server-side alongside Origin
  }
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers as object) },
    credentials: "same-origin",
    cache: "no-store",
    redirect: "manual", // an expired Access session redirects to a login page, which is not JSON
  });
  if (res.type === "opaqueredirect" || res.status === 401 || res.status === 403)
    throw new AuthError("session");
  if (res.status === 404) throw new NotFoundError("missing");
  if (!res.ok) {
    // The Worker explains refusals in plain words ({error:{message}}); keep that so the owner sees the real reason.
    let message = "";
    try {
      message = String(
        ((await res.json()) as { error?: { message?: unknown } })?.error?.message ?? "",
      );
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, message);
  }
  return (await res.json()) as T;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
  ) {
    super(`status ${status}`);
  }
}

const KEY = ["owner", "inquiries"] as const;

export function useInquiries(): InquiryList {
  const demo = useManager((s) => s.inquiries);
  const q = useQuery({
    queryKey: KEY,
    queryFn: async () =>
      (await api<{ inquiries: OwnerInquiryDto[] }>("/api/owner/inquiries")).inquiries.map(
        dtoToInquiry,
      ),
    enabled: !DEMO_MODE,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    gcTime: 5 * 60_000,
    retry: (n, e) => !(e instanceof AuthError) && n < 1,
  });
  if (DEMO_MODE) return { state: "ready", authExpired: false, inquiries: demo, retry: () => {} };
  return {
    state: q.isError ? "error" : q.data ? "ready" : "loading",
    authExpired: q.error instanceof AuthError,
    inquiries: q.data ?? [],
    retry: () => void q.refetch(),
  };
}

const retryRule = (n: number, e: unknown) =>
  !(e instanceof AuthError) && !(e instanceof NotFoundError) && n < 1;

/** One inquiry by reference (live: fetched from the protected API, so old records beyond the recent list still open). */
export function useInquiry(id: string) {
  const demo = useManager((s) => s.inquiries);
  const q = useQuery({
    queryKey: ["owner", "inquiry", id],
    queryFn: async () => {
      try {
        return dtoToInquiry(
          (
            await api<{ inquiry: OwnerInquiryDto }>(
              `/api/owner/inquiries/${encodeURIComponent(id)}`,
            )
          ).inquiry,
        );
      } catch (e) {
        if (e instanceof NotFoundError) return null;
        throw e;
      }
    },
    enabled: !DEMO_MODE && !!id,
    retry: retryRule,
    gcTime: 60_000,
  });
  if (DEMO_MODE)
    return {
      state: "ready" as LoadState,
      authExpired: false,
      retry: () => {},
      inquiry: demo.find((i) => i.id === id),
      all: demo,
    };
  return {
    state: (q.isError ? "error" : q.data !== undefined ? "ready" : "loading") as LoadState,
    authExpired: q.error instanceof AuthError,
    retry: () => void q.refetch(),
    inquiry: q.data ?? undefined,
    all: [] as Inquiry[],
  };
}

export interface HistoryState {
  state: LoadState;
  matches: HistoryMatch[];
}
/** Possible returning customer: same phone/email (never name alone). Owner-only data. */
export function useHistory(me: Inquiry | undefined, all: Inquiry[]): HistoryState {
  const q = useQuery({
    queryKey: ["owner", "history", me?.id],
    queryFn: async () =>
      (
        await api<{ matches: HistoryMatchDto[] }>(
          `/api/owner/inquiries/${encodeURIComponent(me!.id)}/history`,
        )
      ).matches.map((m) => ({ inquiry: dtoToInquiry(m.inquiry), matchedBy: m.matchedBy })),
    enabled: !DEMO_MODE && !!me,
    retry: retryRule,
    gcTime: 60_000,
  });
  if (DEMO_MODE) return { state: "ready", matches: me ? findHistoryLocal(all, me) : [] };
  return { state: q.isError ? "error" : q.data ? "ready" : "loading", matches: q.data ?? [] };
}

export interface SearchView {
  state: LoadState;
  authExpired: boolean;
  inquiries: Inquiry[];
  total: number;
  counts: SearchPage["counts"];
  hasMore: boolean;
  loadingMore: boolean;
  loadMore: () => void;
  retry: () => void;
}
const NO_COUNTS: SearchPage["counts"] = {
  all: 0,
  new: 0,
  open: 0,
  "follow-up": 0,
  due: 0,
  arranged: 0,
  completed: 0,
  closed: 0,
  finished: 0,
  dated: 0,
};

/** Server-side search + pagination in live mode; same logic in memory for the demo. */
export function useInquirySearch(p: {
  q: string;
  filter: InquiryFilter;
  kind: KindFilter;
  origin?: OriginFilter;
}): SearchView {
  const today = todayInGeorgia();
  const demo = useManager((s) => s.inquiries);
  const [shown, setShown] = useState(PAGE_SIZE);
  const q = useInfiniteQuery({
    queryKey: ["owner", "search", p.q, p.filter, p.kind, p.origin ?? "all", today],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const sp = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(pageParam) });
      if (p.q) sp.set("q", p.q);
      if (p.filter !== "all") sp.set("filter", p.filter);
      if (p.kind !== "all") sp.set("kind", p.kind);
      if (p.origin && p.origin !== "all") sp.set("origin", p.origin);
      sp.set("today", today);
      const r = await api<{
        inquiries: OwnerInquiryDto[];
        total: number;
        hasMore: boolean;
        counts: Partial<SearchPage["counts"]>;
      }>(`/api/owner/inquiries?${sp}`);
      return {
        ...r,
        counts: { ...NO_COUNTS, ...r.counts },
        inquiries: r.inquiries.map(dtoToInquiry),
        offset: pageParam as number,
      };
    },
    getNextPageParam: (last) => (last.hasMore ? last.offset + last.inquiries.length : undefined),
    enabled: !DEMO_MODE,
    refetchOnWindowFocus: true,
    gcTime: 60_000,
    retry: retryRule,
  });
  if (DEMO_MODE) {
    const r = searchLocal(demo, { ...p, today }, shown, 0);
    return {
      state: "ready",
      authExpired: false,
      inquiries: r.inquiries,
      total: r.total,
      counts: r.counts,
      hasMore: r.hasMore,
      loadingMore: false,
      loadMore: () => setShown((n) => n + PAGE_SIZE),
      retry: () => {},
    };
  }
  const pages = q.data?.pages ?? [];
  return {
    state: q.isError && !pages.length ? "error" : q.data ? "ready" : "loading",
    authExpired: q.error instanceof AuthError,
    inquiries: pages.flatMap((x) => x.inquiries),
    total: pages[0]?.total ?? 0,
    counts: pages[0]?.counts ?? NO_COUNTS,
    hasMore: !!q.hasNextPage,
    loadingMore: q.isFetchingNextPage,
    loadMore: () => void q.fetchNextPage(),
    retry: () => void q.refetch(),
  };
}

export function useInquiryActions() {
  const qc = useQueryClient();
  const refresh = (dto?: OwnerInquiryDto) => {
    if (dto) qc.setQueryData(["owner", "inquiry", dto.id], dtoToInquiry(dto));
    void qc.invalidateQueries({ queryKey: ["owner", "search"] });
    void qc.invalidateQueries({ queryKey: ["owner", "history"] });
    void qc.invalidateQueries({ queryKey: ["owner", "partner"] });
    void qc.invalidateQueries({ queryKey: ["owner", "partners"] });
    void qc.invalidateQueries({ queryKey: ["owner", "followups"] });
    void qc.invalidateQueries({ queryKey: KEY });
  };
  const patch = useMutation({
    mutationFn: async (v: { id: string } & OwnerPatch) => {
      const { id, ...body } = v;
      return (
        await api<{ inquiry: OwnerInquiryDto }>(`/api/owner/inquiries/${encodeURIComponent(id)}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        })
      ).inquiry;
    },
    onSuccess: refresh,
  });
  const del = useMutation({
    mutationFn: (id: string) =>
      api(`/api/owner/inquiries/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: (_r, id) => {
      qc.removeQueries({ queryKey: ["owner", "inquiry", id] });
      refresh();
    },
  });
  return {
    saving: patch.isPending || del.isPending,
    failed: patch.isError || del.isError,
    /** The Worker's own plain-words reason for a refused change, when it gave one. */
    failedReason:
      [patch.error, del.error].find((e): e is ApiError => e instanceof ApiError && e.status === 409)
        ?.reason ?? "",
    setStatus: (id: string, status: InquiryStatus) =>
      DEMO_MODE ? demoSetStatus(id, status) : patch.mutate({ id, status }),
    setNote: (id: string, note: string) =>
      DEMO_MODE ? demoSetNote(id, note) : patch.mutate({ id, note }),
    setCompletion: async (id: string, value: CompletionInput | null) => {
      if (DEMO_MODE) return demoSetCompletion(id, value ? toCompletion(value) : null);
      await patch.mutateAsync({ id, completion: value });
    },
    /** Any owner update (follow-up date, partnership stage, notes, attribution...). Throws if refused. */
    update: async (id: string, p: OwnerPatch) => {
      if (DEMO_MODE) {
        if (demoPatchLocal(id, p) === "invalid") throw new Error("invalid");
        return;
      }
      await patch.mutateAsync({ id, ...p });
    },
    /** Generate (or replace) / revoke a partnership's public quote-link code. */
    linkCode: async (id: string, action: "generate" | "revoke") => {
      if (DEMO_MODE) return demoSetLinkCode(id, action);
      const r = await api<{ inquiry: OwnerInquiryDto }>(
        `/api/owner/inquiries/${encodeURIComponent(id)}/link-code`,
        { method: action === "generate" ? "POST" : "DELETE" },
      );
      refresh(r.inquiry);
    },
    remove: async (id: string) => {
      if (DEMO_MODE) return demoRemove(id);
      await del.mutateAsync(id);
    },
  };
}

/** Owner adds a lead or partnership by hand. */
export function useAddRecord() {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: async (v: ManualInput) =>
      (
        await api<{ inquiry: OwnerInquiryDto }>("/api/owner/inquiries", {
          method: "POST",
          body: JSON.stringify(v),
        })
      ).inquiry,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["owner"] });
    },
  });
  return {
    saving: m.isPending,
    add: async (v: ManualInput): Promise<Inquiry> => {
      if (DEMO_MODE) {
        const r = demoAddManual(v);
        if (r === "invalid") throw new Error("invalid");
        return r;
      }
      return dtoToInquiry(await m.mutateAsync(v));
    },
  };
}

/** Customers tied to one partnership: counts + ACTUAL recorded revenue (completed only). */
export function usePartnerActivity(partnerId: string | undefined) {
  const demo = useManager((s) => s.inquiries);
  const q = useQuery({
    queryKey: ["owner", "partner", partnerId],
    queryFn: async () =>
      (
        await api<{ activity: PartnerActivityDto }>(
          `/api/owner/inquiries/${encodeURIComponent(partnerId!)}/partner`,
        )
      ).activity,
    enabled: !DEMO_MODE && !!partnerId,
    retry: retryRule,
    gcTime: 60_000,
  });
  if (DEMO_MODE)
    return {
      state: "ready" as LoadState,
      activity: partnerId ? partnerActivityLocal(demo, partnerId) : null,
    };
  return {
    state: (q.isError ? "error" : q.data ? "ready" : "loading") as LoadState,
    activity: q.data ?? null,
  };
}

export const partnerLabelOf = (i: Inquiry): string =>
  (i.kind === "partnership" ? i.org : "") || i.name || i.id;

/** Partnerships the owner can pick as "Referred by". */
export function usePartnerOptions(): { id: string; label: string }[] {
  const demo = useManager((s) => s.inquiries);
  const q = useQuery({
    queryKey: ["owner", "partners"],
    queryFn: async () =>
      (
        await api<{ inquiries: OwnerInquiryDto[] }>(
          `/api/owner/inquiries?kind=partnership&limit=100`,
        )
      ).inquiries.map((d) => ({ id: d.id, label: partnerLabelOf(dtoToInquiry(d)) })),
    enabled: !DEMO_MODE,
    retry: retryRule,
    gcTime: 60_000,
  });
  if (DEMO_MODE)
    return demo
      .filter((i) => i.kind === "partnership")
      .map((i) => ({ id: i.id, label: partnerLabelOf(i) }));
  return q.data ?? [];
}

/** Open records with a follow-up date, soonest first (Manager Home, Follow-ups due). */
export function useFollowUps(): InquiryList {
  const demo = useManager((s) => s.inquiries);
  const q = useQuery({
    queryKey: ["owner", "followups"],
    queryFn: async () =>
      (
        await api<{ inquiries: OwnerInquiryDto[] }>("/api/owner/inquiries?filter=dated&limit=100")
      ).inquiries.map(dtoToInquiry),
    enabled: !DEMO_MODE,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    gcTime: 60_000,
    retry: retryRule,
  });
  if (DEMO_MODE)
    return {
      state: "ready",
      authExpired: false,
      inquiries: demo
        .filter((i) => matchesInquiryFilter(i, "dated"))
        .sort((a, b) => (a.followUpDate ?? "").localeCompare(b.followUpDate ?? "")),
      retry: () => {},
    };
  return {
    state: q.isError ? "error" : q.data ? "ready" : "loading",
    authExpired: q.error instanceof AuthError,
    inquiries: q.data ?? [],
    retry: () => void q.refetch(),
  };
}

/** Retention setting (GET/PUT /api/owner/settings). The demo keeps a fictional copy in memory. */
export function useRetentionSettings() {
  const demo = useManager((s) => s.retention);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["owner", "settings"],
    queryFn: async () =>
      (await api<{ retention: RetentionSettings }>("/api/owner/settings")).retention,
    enabled: !DEMO_MODE,
    retry: retryRule,
    gcTime: 60_000,
  });
  const m = useMutation({
    mutationFn: async (v: { mode: RetentionMode; days: number }) =>
      (
        await api<{ retention: RetentionSettings }>("/api/owner/settings", {
          method: "PUT",
          body: JSON.stringify({
            retentionMode: v.mode,
            ...(v.mode === "days" ? { retentionDays: v.days } : {}),
          }),
        })
      ).retention,
    onSuccess: (r) => {
      qc.setQueryData(["owner", "settings"], r);
      void qc.invalidateQueries({ queryKey: ["owner", "health"] });
    },
  });
  const save = async (v: { mode: RetentionMode; days: number }) => {
    if (DEMO_MODE) return demoSetRetention(v);
    await m.mutateAsync(v);
  };
  if (DEMO_MODE)
    return {
      state: "ready" as LoadState,
      settings: demo as RetentionSettings | null,
      authExpired: false,
      retry: () => {},
      save,
      saving: false,
    };
  return {
    state: (q.isError ? "error" : q.data ? "ready" : "loading") as LoadState,
    settings: q.data ?? null,
    authExpired: q.error instanceof AuthError,
    retry: () => void q.refetch(),
    save,
    saving: m.isPending,
  };
}

/** System health report (GET /api/owner/health). Fetched on open and on demand, never cached long. */
export function useHealth() {
  const demoRetention = useManager((s) => s.retention);
  const q = useQuery({
    queryKey: ["owner", "health"],
    queryFn: () => api<HealthReport>("/api/owner/health"),
    enabled: !DEMO_MODE,
    retry: retryRule,
    gcTime: 0,
    staleTime: 0,
  });
  if (DEMO_MODE)
    return {
      state: "ready" as LoadState,
      report: {
        ...DEMO_HEALTH,
        checks: { ...DEMO_HEALTH.checks, retention: demoRetention },
      } as HealthReport | null,
      authExpired: false,
      refresh: () => {},
      refreshing: false,
    };
  return {
    state: (q.isError ? "error" : q.data ? "ready" : "loading") as LoadState,
    report: q.data ?? null,
    authExpired: q.error instanceof AuthError,
    refresh: () => void q.refetch(),
    refreshing: q.isFetching,
  };
}

function saveFile(data: Blob | string, name: string) {
  const blob =
    typeof data === "string" ? new Blob([data], { type: "text/csv;charset=utf-8" }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Downloads the CSV. Live: protected Worker endpoint. Demo: fictional in-memory records only. */
export async function downloadExport(demoRecords: Inquiry[]): Promise<void> {
  const date = new Date().toISOString().slice(0, 10);
  if (DEMO_MODE) {
    saveFile(toCsv(demoRecords.map(toExportRecord)), `demo-inquiries-${date}.csv`);
    return;
  }
  const res = await fetch(`${API_BASE}/api/owner/export.csv`, {
    credentials: "same-origin",
    cache: "no-store",
    redirect: "manual",
  });
  if (res.type === "opaqueredirect" || res.status === 401 || res.status === 403)
    throw new AuthError("session");
  if (!res.ok) throw new Error(`status ${res.status}`);
  saveFile(await res.blob(), `bobs-inquiries-${date}.csv`);
}

export async function ownerSignedIn(): Promise<boolean> {
  try {
    await api("/api/owner/me");
    return true;
  } catch {
    return false;
  }
}
export { api as ownerApi };
