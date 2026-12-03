/**
 * The single source of truth for which environment a build is.
 *   demo       simulated inquiries, no network, noindex (default)
 *   staging    real backend, restricted testers, fictional data, noindex  (VITE_APP_ENV=staging)
 *   production public launch — ONLY when VITE_DEMO_MODE=false and VITE_APP_ENV is not staging/demo
 * Staging can never become production by accident: VITE_APP_ENV wins over VITE_DEMO_MODE.
 * @param {string | undefined} appEnv
 * @param {string | undefined} demoFlag
 * @returns {"demo" | "staging" | "production"}
 */
export function resolveAppEnv(appEnv, demoFlag) {
  if (appEnv === "staging") return "staging";
  if (appEnv === "demo") return "demo";
  return demoFlag === "false" ? "production" : "demo";
}

/**
 * Staging-only price display control (VITE_STAGING_SHOW_PRICES, default on; only "false" turns it off).
 * It is read here and nowhere else, and resolvePricePolicy ignores it outside staging, so a staging
 * setting can never make a production build show prices.
 * @param {string | undefined} flag
 */
export function resolveStagingShowPrices(flag) {
  return flag !== "false";
}

/**
 * Which prices a build may show, by environment.
 *   demo        shows the sample prices; while unconfirmed they carry the provisional wording
 *   staging     shows them (when the staging display flag is on) with no estimate/provisional wording
 *   production  shows a price ONLY when the owner approved prices (services.json pricesConfirmed === true);
 *               otherwise "Request a personalized quote"
 * Quote-only services (priceMode "quote" or empty price) never show a price in any environment.
 * @param {"demo" | "staging" | "production"} env
 * @param {{ pricesConfirmed: boolean, stagingShowPrices?: boolean }} opts
 * @returns {{ show: boolean, provisionalLabels: boolean }}
 */
export function resolvePricePolicy(env, { pricesConfirmed, stagingShowPrices = true }) {
  const confirmed = pricesConfirmed === true;
  if (env === "production") return { show: confirmed, provisionalLabels: false };
  if (env === "staging") return { show: stagingShowPrices === true, provisionalLabels: false };
  return { show: true, provisionalLabels: !confirmed };
}
