export function resolveAppEnv(
  appEnv: string | undefined,
  demoFlag: string | undefined,
): "demo" | "staging" | "production";
export function resolveStagingShowPrices(flag: string | undefined): boolean;
export function resolvePricePolicy(
  env: "demo" | "staging" | "production",
  opts: { pricesConfirmed: boolean; stagingShowPrices?: boolean | undefined },
): { show: boolean; provisionalLabels: boolean };
