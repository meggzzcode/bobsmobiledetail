/** The ONE intended staging target. The setup script and tests stop if anything differs. All values are public. */
export const WRANGLER = "wrangler@4.170.0"; // pinned: supports `deploy --secrets-file` and `[secrets].required`
export const STAGING = {
  repo: "meggzzcode/bobsmobiledetail",
  branch: "claude/bobs-detail-website-engineering-ag2ue4",
  accountId: "32e97f9f092fa64171a5e7d73aed392a",
  workerName: "bobs-detail-staging",
  origin: "https://bobs-detail-staging.green-tree-62df.workers.dev",
  dbName: "bobs-detail-db-staging",
  dbId: "adcfb319-654d-4a2e-b07e-be7f33733918",
  config: "worker/wrangler.staging.toml",
  secrets: [
    "SESSION_SECRET",
    "OWNER_KEY_HASH",
    "REVIEWER_KEY_HASH",
    "RATE_SALT",
    "TURNSTILE_SECRET",
  ],
  /** Public build values (compiled into the site). No private values belong here. */
  build: {
    VITE_APP_ENV: "staging",
    VITE_SITE_URL: "https://bobs-detail-staging.green-tree-62df.workers.dev",
    VITE_TURNSTILE_SITE_KEY: "0x4AAAAAAGdUFts4d9Wm6gOv",
    VITE_CMS_URL:
      "https://app.pagescms.org/github/meggzzcode/bobsmobiledetail/claude%2Fbobs-detail-website-engineering-ag2ue4",
  },
};
