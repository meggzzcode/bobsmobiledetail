export const SCHEMA_SRC: string;
export const WRANGLER_TOML: string;
export function parseRequiredSchema(src: string): number | null;
export function parseToml(toml: string): { databaseId: string | null; accountId: string | null };
export function runGate(o: {
  env: Record<string, string | undefined>;
  fetcher?: typeof fetch;
  read?: (p: string) => string;
  log?: (m: string) => void;
}): Promise<{ code: 0 | 1 | 2; message: string }>;
