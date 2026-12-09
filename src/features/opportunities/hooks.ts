/**
 * Customer Opportunities data hooks. Live: the owner-only Worker API (OPPORTUNITY_API) through the
 * same fetch helper and React Query pattern as the Business Manager (in-memory cache only: nothing is
 * kept in browser storage, URLs or analytics). Demo: the in-memory source in demo.ts.
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { DEMO_MODE } from "@/config/demo";
import {
  AuthError,
  NotFoundError,
  dtoToInquiry,
  ownerApi,
  useInquiries,
} from "@/features/manager/source";
import type { OwnerInquiryDto } from "@/shared/inquiry";
import {
  DEFAULT_OPPORTUNITY_SETTINGS,
  OPPORTUNITY_API,
  isSettingsValid,
  type OpportunityActionRequest,
  type OpportunityFilter,
  type OpportunityList,
  type OpportunitySettings,
  type OpportunitySummary,
} from "@/shared/opportunities";
import {
  demoAct,
  demoCards,
  demoContact,
  demoIsRestricted,
  demoSetRestricted,
  demoSetSettings,
  demoSettings,
  useDemoVersion,
} from "./demo";
import { cardsForFilter, countCards } from "@/shared/opportunities-engine";
import { today } from "./format";
import type { LoadState, OpportunityView } from "./types";

const PAGE = 20;
const LIST_KEY = ["owner", "opportunities"] as const;
const SUMMARY_KEY = ["owner", "opportunity-summary"] as const;
const retryRule = (n: number, e: unknown) =>
  !(e instanceof AuthError) && !(e instanceof NotFoundError) && n < 1;

const NO_COUNTS: OpportunityList["counts"] = {
  all: 0,
  returning: 0,
  quote: 0,
  maintenance: 0,
  other: 0,
};

/** The owner's opportunity cards for one filter chip (Georgia "today" decides what is due). */
export function useOpportunities(filter: OpportunityFilter = "all"): OpportunityView {
  const version = useDemoVersion();
  const [shown, setShown] = useState(PAGE);
  const q = useInfiniteQuery({
    queryKey: [...LIST_KEY, filter, today()],
    initialPageParam: "",
    queryFn: async ({ pageParam }) => {
      const sp = new URLSearchParams({ limit: String(PAGE) });
      if (filter !== "all") sp.set("filter", filter);
      if (pageParam) sp.set("cursor", pageParam);
      return ownerApi<OpportunityList>(`${OPPORTUNITY_API.list}?${sp}`);
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !DEMO_MODE,
    refetchOnWindowFocus: true,
    gcTime: 60_000,
    retry: retryRule,
  });
  if (DEMO_MODE) {
    void version; // re-render when the in-memory demo changes
    const all = demoCards();
    const matching = cardsForFilter(all, filter);
    return {
      state: "ready",
      authExpired: false,
      cards: matching.slice(0, shown),
      counts: countCards(all),
      settings: demoSettings(),
      hasMore: matching.length > shown,
      loadingMore: false,
      loadMore: () => setShown((n) => n + PAGE),
      retry: () => {},
    };
  }
  const pages = q.data?.pages ?? [];
  return {
    state: q.isError && !pages.length ? "error" : q.data ? "ready" : "loading",
    authExpired: q.error instanceof AuthError,
    cards: pages.flatMap((p) => p.cards),
    counts: pages[0]?.counts ?? NO_COUNTS,
    settings: pages[0]?.settings ?? DEFAULT_OPPORTUNITY_SETTINGS,
    hasMore: !!q.hasNextPage,
    loadingMore: q.isFetchingNextPage,
    loadMore: () => void q.fetchNextPage(),
    retry: () => void q.refetch(),
  };
}

/** Home gets one number only. */
export function useOpportunitySummary(): { state: LoadState; total: number } {
  const version = useDemoVersion();
  const q = useQuery({
    queryKey: SUMMARY_KEY,
    queryFn: () => ownerApi<OpportunitySummary>(OPPORTUNITY_API.summary),
    enabled: !DEMO_MODE,
    refetchOnWindowFocus: true,
    staleTime: 60_000,
    gcTime: 60_000,
    retry: retryRule,
  });
  if (DEMO_MODE) {
    void version;
    return { state: "ready", total: demoCards().length };
  }
  return { state: q.isError ? "error" : q.data ? "ready" : "loading", total: q.data?.total ?? 0 };
}

export interface CustomerContact {
  phone: string;
  email: string;
  /** The owner's existing private note on that customer record. */
  note: string;
  loaded: boolean;
}

/**
 * Phone, email and private note come from the EXISTING customer record (never copied into
 * opportunity data). Live: the inquiries list already in memory, else the single record.
 */
export function useCustomerContact(inquiryId: string, enabled = true): CustomerContact {
  const list = useInquiries();
  const inList = DEMO_MODE ? undefined : list.inquiries.find((i) => i.id === inquiryId);
  const q = useQuery({
    queryKey: ["owner", "inquiry", inquiryId],
    queryFn: async () =>
      dtoToInquiry(
        (
          await ownerApi<{ inquiry: OwnerInquiryDto }>(
            `/api/owner/inquiries/${encodeURIComponent(inquiryId)}`,
          )
        ).inquiry,
      ),
    enabled: !DEMO_MODE && enabled && !!inquiryId && list.state === "ready" && !inList,
    retry: retryRule,
    gcTime: 60_000,
  });
  if (DEMO_MODE) {
    const d = demoContact(inquiryId);
    return { phone: d?.phone ?? "", email: d?.email ?? "", note: d?.note ?? "", loaded: true };
  }
  const rec = inList ?? q.data;
  return {
    phone: rec?.phone ?? "",
    email: rec?.email ?? "",
    note: rec?.note ?? "",
    loaded: !!rec || q.isError,
  };
}

/** Whether one customer record is set to "Do not suggest promotional contact". */
export function useRestriction(inquiryId: string): { state: LoadState; restricted: boolean } {
  const version = useDemoVersion();
  const q = useQuery({
    queryKey: [...LIST_KEY, "restriction", inquiryId],
    queryFn: async () =>
      (
        await ownerApi<{ restricted: boolean }>(
          `${OPPORTUNITY_API.restriction}?inquiryId=${encodeURIComponent(inquiryId)}`,
        )
      ).restricted,
    enabled: !DEMO_MODE && !!inquiryId,
    retry: retryRule,
    gcTime: 60_000,
  });
  if (DEMO_MODE) {
    void version;
    return { state: "ready", restricted: demoIsRestricted(inquiryId) };
  }
  return {
    state: q.isError ? "error" : q.data !== undefined ? "ready" : "loading",
    restricted: q.data ?? false,
  };
}

const requestId = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Every owner action. Each one is explicit: opening a phone, messages or email app records nothing. */
export function useOpportunityActions() {
  const qc = useQueryClient();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: LIST_KEY });
    void qc.invalidateQueries({ queryKey: SUMMARY_KEY });
  };
  const act = useMutation({
    mutationFn: (body: OpportunityActionRequest) =>
      ownerApi(OPPORTUNITY_API.action, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: refresh,
  });
  const restrict = useMutation({
    mutationFn: (v: { inquiryId: string; restricted: boolean }) =>
      ownerApi(OPPORTUNITY_API.restriction, { method: "POST", body: JSON.stringify(v) }),
    onSuccess: refresh,
  });
  return {
    saving: act.isPending || restrict.isPending,
    failed: act.isError || restrict.isError,
    /** snooze / reached_out / dismiss on one reason. `untilDate` is required for the first two. */
    record: async (key: string, action: OpportunityActionRequest["action"], untilDate?: string) => {
      const body: OpportunityActionRequest = {
        key,
        action,
        requestId: requestId(),
        ...(untilDate ? { untilDate } : {}),
      };
      if (DEMO_MODE) return demoAct(body);
      await act.mutateAsync(body);
    },
    setRestricted: async (inquiryId: string, restricted: boolean) => {
      if (DEMO_MODE) return demoSetRestricted(inquiryId, restricted);
      await restrict.mutateAsync({ inquiryId, restricted });
    },
  };
}

/** The six choices and the category switches (GET/PUT OPPORTUNITY_API.settings). */
export function useOpportunitySettings() {
  const version = useDemoVersion();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: [...LIST_KEY, "settings"],
    queryFn: async () => {
      const r = await ownerApi<{ settings?: unknown } & Record<string, unknown>>(
        OPPORTUNITY_API.settings,
      );
      const s = r.settings ?? r;
      return isSettingsValid(s) ? s : DEFAULT_OPPORTUNITY_SETTINGS;
    },
    enabled: !DEMO_MODE,
    retry: retryRule,
    gcTime: 60_000,
  });
  const m = useMutation({
    mutationFn: async (s: OpportunitySettings) => {
      await ownerApi(OPPORTUNITY_API.settings, { method: "PUT", body: JSON.stringify(s) });
      return s;
    },
    onSuccess: (s) => {
      qc.setQueryData([...LIST_KEY, "settings"], s);
      void qc.invalidateQueries({ queryKey: LIST_KEY });
      void qc.invalidateQueries({ queryKey: SUMMARY_KEY });
    },
  });
  const save = async (s: OpportunitySettings) => {
    if (DEMO_MODE) return demoSetSettings(s);
    await m.mutateAsync(s);
  };
  if (DEMO_MODE) {
    void version;
    return {
      state: "ready" as LoadState,
      settings: demoSettings(),
      save,
      saving: false,
      failed: false,
    };
  }
  return {
    state: (q.isError ? "error" : q.data ? "ready" : "loading") as LoadState,
    settings: q.data ?? DEFAULT_OPPORTUNITY_SETTINGS,
    save,
    saving: m.isPending,
    failed: m.isError,
  };
}
