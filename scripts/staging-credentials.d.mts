export function generateStagingCredentials(): Promise<{
  ownerKey: string;
  reviewerKey: string;
  secrets: Record<"SESSION_SECRET" | "OWNER_KEY_HASH" | "REVIEWER_KEY_HASH" | "RATE_SALT", string>;
}>;
