/** "Send a friend": the one place the discount is set. */
export const REFERRAL_PERCENT = 15;
export const REFERRAL_CODE_RE = /^[A-Za-z0-9_-]{8}$/;

export const afterReferralDiscount = (cents: number) =>
  Math.round((cents * (100 - REFERRAL_PERCENT)) / 100);

/**
 * A discount waiting for this customer. "friend": they are new and someone sent them, for their first job.
 * "referrer": someone they sent has had a first job done. `otherFirstName` is the other person in each case.
 */
export interface ReferralRewardDto {
  kind: "friend" | "referrer";
  friendId: string;
  otherFirstName: string;
}
