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
