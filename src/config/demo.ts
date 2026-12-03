import { resolveAppEnv, resolveStagingShowPrices } from "../../scripts/app-env.mjs";

export type AppEnv = "demo" | "staging" | "production";

/**
 * Demonstration mode. While true:
 * - every page carries a noindex directive,
 * - Call / Text / Email actions open an on-page preview instead of a real app,
 * - a visible "private demonstration" notice is shown,
 * - illustrative photos carry a sample-imagery label.
 * Stays TRUE unless the build is made with VITE_DEMO_MODE=false (set in the client's Cloudflare Pages
 * project) — do that only when real content is approved and the owner has authorized launch.
 */
export const APP_ENV: AppEnv = resolveAppEnv(
  import.meta.env["VITE_APP_ENV"],
  import.meta.env["VITE_DEMO_MODE"],
);
/** Staging-only price display control. Ignored outside staging (see resolvePricePolicy). */
export const STAGING_SHOW_PRICES: boolean = resolveStagingShowPrices(
  import.meta.env["VITE_STAGING_SHOW_PRICES"],
);
/** Simulated mode: fictional sample data, nothing is sent anywhere. */
export const DEMO_MODE: boolean = APP_ENV === "demo";
/** Restricted tester environment with the real backend and fictional customers. */
export const STAGING: boolean = APP_ENV === "staging";
/** Everything that is not the public production site: noindex, private-preview content rules. */
export const PRIVATE_PREVIEW: boolean = APP_ENV !== "production";

export const DEMO_NOTICE =
  "Private website demonstration — illustrative content and functionality.";
export const STAGING_NOTICE =
  "Private staging site — restricted testers only. Use fictional details; nothing here is a real customer request.";
export const SAMPLE_LABEL = "Sample imagery for website demonstration";
export const ILLUSTRATIVE_LABEL = "Illustrative photo";
