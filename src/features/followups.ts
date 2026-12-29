/** Manager calls for "Due for a text" and friend referrals. The demonstration keeps both in memory only. */
import { DEMO_MODE } from "@/config/demo";
import { nudgeState, daysBetween, type NudgeDto } from "@/shared/followup";
import type { ReferralRewardDto } from "@/shared/referral";
import { todayInGeorgia } from "@/shared/inquiry";
import { API_BASE } from "@/config/runtime";

async function call<T>(path: string, method = "GET", body?: object): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    // keepalive: the save must finish even as the phone switches to the texting app.
    keepalive: method !== "GET",
    headers: { "Content-Type": "application/json", "X-Requested-With": "manager" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const out = (await res.json().catch(() => null)) as
    (T & { ok?: boolean; error?: { message?: string } }) | null;
  if (!res.ok || !out?.ok) throw new Error(out?.error?.message ?? "That did not work. Try again.");
  return out;
}

/* Fictional customers for the demonstration: one first text due, one second. */
const demo = [
  { inquiryId: "q-1030", name: "Jordan (sample)", phone: "(770) 555-0142", days: 96, earlier: [] },
  {
    inquiryId: "q-1033",
    name: "Riley (sample)",
    phone: "(770) 555-0163",
    days: 184,
    earlier: [92],
  },
];
const demoSent = new Map<string, string>();

function demoDue(): NudgeDto[] {
  const today = todayInGeorgia();
  const ago = (n: number) =>
    new Date(Date.parse(today) - n * 86_400_000).toISOString().slice(0, 10);
  return demo.flatMap(({ earlier, days, ...who }) => {
    const done = ago(days);
    const sent = demoSent.get(who.inquiryId);
    const texts = [...earlier.map((n) => ago(days - n)), ...(sent ? [sent] : [])];
    const state = nudgeState(done, texts, today);
    return state ? [{ ...who, ...state, days: daysBetween(done, today) }] : [];
  });
}

export async function getDueForText(): Promise<NudgeDto[]> {
  if (DEMO_MODE) return demoDue();
  return (await call<{ due: NudgeDto[] }>("/api/owner/nudges")).due;
}

export async function recordText(inquiryId: string): Promise<NudgeDto[]> {
  if (DEMO_MODE) {
    demoSent.set(inquiryId, todayInGeorgia());
    return demoDue();
  }
  return (await call<{ due: NudgeDto[] }>("/api/owner/nudges", "POST", { inquiryId })).due;
}

export async function undoText(inquiryId: string): Promise<NudgeDto[]> {
  if (DEMO_MODE) {
    demoSent.delete(inquiryId);
    return demoDue();
  }
  return (await call<{ due: NudgeDto[] }>(`/api/owner/nudges/${inquiryId}`, "DELETE")).due;
}

/** `ref` is a record id or an appointment id. Nothing in the demonstration unless it is the sample record. */
export async function getReward(ref: string): Promise<ReferralRewardDto | null> {
  if (DEMO_MODE)
    return ref === "q-1030"
      ? { kind: "referrer", friendId: "sample", otherFirstName: "Sam (sample)" }
      : null;
  return (await call<{ reward: ReferralRewardDto | null }>(`/api/owner/referrals/${ref}`)).reward;
}

export async function applyReward(ref: string, friendId: string): Promise<void> {
  if (DEMO_MODE) return;
  await call(`/api/owner/referrals/${ref}`, "PUT", { friendId });
}
