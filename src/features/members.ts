/** Browser calls for memberships. Live Worker only (the static demonstration stores nothing). */
import { API_BASE } from "@/config/runtime";
import type { LookupMatchDto, MemberDto, PublicPlanDto } from "@/shared/plans";

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: "same-origin",
    cache: "no-store",
    ...init,
  });
  const body = (await res.json().catch(() => null)) as
    (T & { ok?: boolean; error?: { message?: string }; message?: string }) | null;
  if (!res.ok || !body?.ok)
    throw new Error(body?.error?.message ?? body?.message ?? "That did not work. Try again.");
  return body;
}

const ownerHeaders = { "Content-Type": "application/json", "X-Requested-With": "manager" };

export const getMember = async (id: string) =>
  (await call<{ member: MemberDto | null }>(`/api/owner/members/${id}`)).member;

export const saveMember = async (
  id: string,
  update: { planId?: string; paused?: boolean; newLink?: boolean } | null,
) =>
  (
    await call<{ member: MemberDto | null }>(`/api/owner/members/${id}`, {
      method: update ? "PUT" : "DELETE",
      headers: ownerHeaders,
      ...(update ? { body: JSON.stringify(update) } : {}),
    })
  ).member;

export const getPublicPlan = async (token: string) =>
  (await call<{ plan: PublicPlanDto }>("/api/public/plan", { headers: { "x-plan-key": token } }))
    .plan;

export const sendReturning = (body: Record<string, string | string[]>) =>
  call<object>("/api/returning", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

export const lookupReturning = async (body: Record<string, string>) =>
  (
    await call<{ match: LookupMatchDto | null }>("/api/returning/lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  ).match;
