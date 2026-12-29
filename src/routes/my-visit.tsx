import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/site/seo";
import { btn } from "@/components/site/btn";
import { DEMO_MODE } from "@/config/demo";
import { getPublicVisit } from "@/features/members";
import { formatLocalDateLong } from "@/features/scheduling";
import type { VisitReceiptDto } from "@/shared/receipt";
import { formatCents } from "@/shared/pricing";
import reviews from "@/content/reviews.json";
import { REFERRAL_PERCENT } from "@/shared/referral";

export const Route = createFileRoute("/my-visit")({
  head: () => {
    const h = pageHead("Your visit", "Your visit and price.", "/my-visit");
    return {
      ...h,
      meta: [...(h.meta ?? []), { name: "robots", content: "noindex, nofollow" }],
    };
  },
  component: VisitPage,
});

/** Fictional, for the demonstration build only (/my-visit/#k=sample). */
const SAMPLE: VisitReceiptDto = {
  firstName: "Sam",
  date: "2026-12-10",
  service: "Interior Refresh",
  vehicle: "SUV",
  priceCents: 15000,
  reviewUrl: reviews.sourceUrl,
  friendCode: "sample12",
  discountPercent: null,
  plan: null,
  again: { vehicle: "suv", extraIds: [], also: "" },
};

/** Its own card, never tied to the review button: nothing is offered for a review. */
function SendAFriend({ code }: { code: string }) {
  const [note, setNote] = useState("");
  const share = async () => {
    const url = `${window.location.origin}/book/?fr=${code}`;
    const text = `I use Bob for mobile detailing. Book here for ${REFERRAL_PERCENT}% off your first one:`;
    try {
      if (navigator.share) await navigator.share({ text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        setNote("Link copied. Paste it into a text.");
      }
    } catch {
      /* closed without sharing */
    }
  };
  return (
    <div className="rounded-lg border border-line-light bg-white p-5" data-testid="send-a-friend">
      <p className="text-ink">
        Send a friend. They get {REFERRAL_PERCENT}% off their first detail. When Bob finishes it,
        you get {REFERRAL_PERCENT}% off your next one.
      </p>
      <button
        type="button"
        onClick={() => void share()}
        className={`${btn({ variant: "outlineLight", size: "lg" })} mt-3 w-full`}
      >
        Share with a friend
      </button>
      <p role="status" className="mt-1 text-center text-sm text-muted-ink">
        {note}
      </p>
    </div>
  );
}

function VisitPage() {
  const [visit, setVisit] = useState<VisitReceiptDto | "loading" | "gone">("loading");
  const [hash, setHash] = useState("");
  useEffect(() => {
    const k = new URLSearchParams(window.location.hash.slice(1)).get("k") ?? "";
    setHash(window.location.hash);
    if (DEMO_MODE && k === "sample") setVisit(SAMPLE);
    else getPublicVisit(k).then(setVisit, () => setVisit("gone"));
  }, []);
  const card = "rounded-lg border border-line-light bg-white p-5";

  return (
    <section className="bg-paper py-6 sm:py-10">
      <div className="wrap max-w-xl space-y-4">
        <h1 className="h-display text-ink max-sm:text-[2.1rem]">
          {typeof visit === "string" ? "Your visit." : `Thanks, ${visit.firstName}.`}
        </h1>
        {visit === "loading" ? (
          <p role="status" className="text-slate">
            Loading your visit…
          </p>
        ) : visit === "gone" ? (
          <p className={card}>This link is not active. Text Bob for a new one.</p>
        ) : (
          <>
            <div className={card} data-testid="receipt">
              <p className="text-sm text-muted-ink">{formatLocalDateLong(visit.date)}</p>
              <p className="mt-1 text-2xl font-bold break-words text-ink">{visit.service}</p>
              {visit.vehicle && <p className="break-words text-slate">{visit.vehicle}</p>}
              <p className="mt-4 flex items-baseline justify-between gap-3 border-t border-line-light pt-3">
                <span className="text-slate">Price</span>
                <span className="text-4xl font-bold text-ink" data-testid="receipt-price">
                  {formatCents(visit.priceCents)}
                </span>
              </p>
              {visit.discountPercent !== null && (
                <p className="mt-1 text-right text-sm font-semibold text-teal-deep">
                  Includes {visit.discountPercent}% friend discount
                </p>
              )}
            </div>
            {visit.plan && (
              <div className={card} data-testid="receipt-plan">
                <p className="text-sm text-muted-ink">Your plan</p>
                <p className="text-xl font-bold text-ink">{visit.plan.plan}</p>
                <p className="mt-1 text-ink">
                  {visit.plan.paused
                    ? "Paused. Text Bob to restart it."
                    : `${visit.plan.visitsLeft} of ${visit.plan.visitsPerMonth} visits left this month`}
                </p>
                <p className="mt-3 border-t border-line-light pt-3 text-ink">
                  <span className="text-muted-ink">Next visit: </span>
                  <span className="font-semibold">
                    {visit.plan.next
                      ? `${formatLocalDateLong(visit.plan.next.date)}, ${visit.plan.next.time}`
                      : "Not scheduled yet"}
                  </span>
                </p>
              </div>
            )}
            {visit.reviewUrl && (
              <a
                href={visit.reviewUrl}
                target="_blank"
                rel="noreferrer"
                className={`${btn({ variant: "primary", size: "lg" })} w-full`}
              >
                Leave a Google review
              </a>
            )}
            <a
              href={`/returning-customer/${hash}`}
              className={`${btn({ variant: visit.reviewUrl ? "outlineLight" : "primary", size: "lg" })} w-full`}
            >
              Book again
            </a>
            <SendAFriend code={visit.friendCode} />
          </>
        )}
      </div>
    </section>
  );
}
