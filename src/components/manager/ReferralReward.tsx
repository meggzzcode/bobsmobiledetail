import { useEffect, useState } from "react";
import { Gift } from "lucide-react";
import { getReward } from "@/features/followups";
import { REFERRAL_PERCENT, type ReferralRewardDto } from "@/shared/referral";
import { btn } from "@/components/site/btn";

/** The discount waiting for this customer, if any. A failed check simply shows nothing. */
export function useReward(ref: string) {
  const [reward, setReward] = useState<ReferralRewardDto | null>(null);
  useEffect(() => {
    let live = true;
    getReward(ref).then(
      (r) => live && setReward(r),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [ref]);
  return reward;
}

/** "15% off next visit: referred Sam" (or the new friend's first detail). With `onToggle`, Bob can take it off the price he is entering. */
export function ReferralReward({
  reward,
  applied,
  onToggle,
}: {
  reward: ReferralRewardDto | null;
  applied?: boolean;
  onToggle?: () => void;
}) {
  if (!reward) return null;
  return (
    <div
      className="space-y-2 rounded-md border border-line-light border-l-4 border-l-teal-deep bg-white p-3"
      data-testid="referral-reward"
    >
      <p className="flex items-center gap-2 font-semibold text-ink">
        <Gift className="size-5 shrink-0 text-teal-deep" aria-hidden="true" />
        {REFERRAL_PERCENT}% off{" "}
        {reward.kind === "friend" ? "first detail: sent by" : "next visit: referred"}{" "}
        {reward.otherFirstName}
      </p>
      {onToggle && (
        <button
          type="button"
          aria-pressed={!!applied}
          onClick={onToggle}
          className={btn({ variant: "outlineLight", size: "sm", className: "w-full" })}
        >
          {applied ? "Remove the discount" : `Take ${REFERRAL_PERCENT}% off this price`}
        </button>
      )}
    </div>
  );
}
