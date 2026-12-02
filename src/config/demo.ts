/**
 * Demonstration mode. While true:
 * - every page carries a noindex directive,
 * - Call / Text / Email actions open an on-page preview instead of a real app,
 * - a visible "private demonstration" notice is shown,
 * - illustrative photos carry a sample-imagery label.
 * Stays TRUE unless the build is made with VITE_DEMO_MODE=false (set in the client's Cloudflare Pages
 * project) — do that only when real content is approved and the owner has authorized launch.
 */
export const DEMO_MODE: boolean = import.meta.env["VITE_DEMO_MODE"] !== "false";

export const DEMO_NOTICE =
  "Private website demonstration — illustrative content and functionality.";
export const SAMPLE_LABEL = "Sample imagery for website demonstration";
export const ILLUSTRATIVE_LABEL = "Illustrative photo";
