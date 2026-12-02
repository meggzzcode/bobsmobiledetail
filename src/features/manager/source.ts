/**
 * Replaceable inquiry data source for the Business Manager screens.
 *  - Demonstration mode: fictional in-memory store (nothing leaves the browser).
 *  - Live mode: the protected Worker API (`/api/owner/*`, behind Cloudflare Access).
 * Customer records are held in React Query's in-memory cache only: never localStorage, IndexedDB,
 * URLs or the service worker cache.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DEMO_MODE } from "@/config/demo";
import { API_BASE } from "@/config/runtime";
import { CONCERNS, VEHICLES } from "@/features/quote/options";
import { formatPreferredDate, type TimeWindow } from "@/features/quote/message";
import { quoteContent } from "@/content";
import type { OwnerInquiryDto, InquiryStatusId } from "@/shared/inquiry";
import { setNote as demoSetNote, setStatus as demoSetStatus, useManager } from "./store";
import type { Inquiry, InquiryStatus } from "./types";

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
    origin: "live" as const,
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
  };
}

export class AuthError extends Error {}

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
  if (!res.ok) throw new Error(`status ${res.status}`);
  return (await res.json()) as T;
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

export function useInquiry(id: string) {
  const list = useInquiries();
  return { ...list, inquiry: list.inquiries.find((i) => i.id === id) };
}

export function useInquiryActions() {
  const qc = useQueryClient();
  const patch = useMutation({
    mutationFn: async (v: { id: string; status?: InquiryStatusId; note?: string }) => {
      const { id, ...body } = v;
      return (
        await api<{ inquiry: OwnerInquiryDto }>(`/api/owner/inquiries/${encodeURIComponent(id)}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        })
      ).inquiry;
    },
    onSuccess: (dto) =>
      qc.setQueryData<Inquiry[]>(KEY, (old) =>
        (old ?? []).map((i) => (i.id === dto.id ? dtoToInquiry(dto) : i)),
      ),
  });
  const del = useMutation({
    mutationFn: (id: string) =>
      api(`/api/owner/inquiries/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: (_r, id) =>
      qc.setQueryData<Inquiry[]>(KEY, (old) => (old ?? []).filter((i) => i.id !== id)),
  });
  return {
    saving: patch.isPending || del.isPending,
    failed: patch.isError || del.isError,
    setStatus: (id: string, status: InquiryStatus) =>
      DEMO_MODE ? demoSetStatus(id, status) : patch.mutate({ id, status }),
    setNote: (id: string, note: string) =>
      DEMO_MODE ? demoSetNote(id, note) : patch.mutate({ id, note }),
    remove: async (id: string) => {
      if (DEMO_MODE) return;
      await del.mutateAsync(id);
    },
  };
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
