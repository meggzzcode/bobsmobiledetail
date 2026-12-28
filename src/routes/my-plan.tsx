import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { pageHead } from "@/components/site/seo";
import { btn } from "@/components/site/btn";
import { getPublicPlan } from "@/features/members";
import { formatLocalDateLong } from "@/features/scheduling";
import type { PublicPlanDto } from "@/shared/plans";
import { formatCents } from "@/shared/pricing";

export const Route = createFileRoute("/my-plan")({
  head: () => {
    const h = pageHead("Your plan", "Your plan and next visit.", "/my-plan");
    return {
      ...h,
      meta: [...(h.meta ?? []), { name: "robots", content: "noindex, nofollow" }],
    };
  },
  component: PlanPage,
});

function PlanPage() {
  const [plan, setPlan] = useState<PublicPlanDto | "loading" | "gone">("loading");
  useEffect(() => {
    const k = new URLSearchParams(window.location.hash.slice(1)).get("k") ?? "";
    getPublicPlan(k).then(setPlan, () => setPlan("gone"));
  }, []);
  const card = "rounded-lg border border-line-light bg-white p-5";

  return (
    <section className="bg-paper py-6 sm:py-10">
      <div className="wrap max-w-xl space-y-4">
        <h1 className="h-display text-ink max-sm:text-[2.1rem]">
          {typeof plan === "string" ? "Your plan." : `Hi ${plan.firstName}.`}
        </h1>
        {plan === "loading" ? (
          <p role="status" className="text-slate">
            Loading your plan…
          </p>
        ) : plan === "gone" ? (
          <p className={card}>This link is not active. Text Bob for a new one.</p>
        ) : (
          <>
            <div className={card}>
              <p className="text-sm text-muted-ink">Your plan</p>
              <p className="text-xl font-bold text-ink">{plan.plan}</p>
              {plan.paused ? (
                <p className="mt-2 font-semibold text-pink-deep">Paused. Text Bob to restart it.</p>
              ) : (
                <p className="mt-2 text-ink">
                  <span className="text-3xl font-bold">{plan.visitsLeft}</span> of{" "}
                  {plan.visitsPerMonth} visits left this month
                </p>
              )}
            </div>
            <div className={card}>
              <p className="text-sm text-muted-ink">Next visit</p>
              <p className="text-xl font-bold text-ink">
                {plan.next
                  ? `${formatLocalDateLong(plan.next.date)}, ${plan.next.time}`
                  : "Not scheduled yet"}
              </p>
              {plan.next?.priceCents != null && (
                <p className="mt-1 text-ink" data-testid="plan-price">
                  Estimated price {formatCents(plan.next.priceCents)}. It can change if services
                  change.
                </p>
              )}
            </div>
            <a
              href={`/returning-customer/${window.location.hash}`}
              className={`${btn({ variant: "primary", size: "lg" })} w-full`}
            >
              Request a visit
            </a>
          </>
        )}
      </div>
    </section>
  );
}
