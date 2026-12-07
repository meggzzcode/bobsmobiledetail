export const SCHEMA_SRC: string;
export const WRANGLER_TOML: string;
export function parseRequiredSchema(src: string): number | null;
export function parseToml(toml: string): { databaseId: string | null; accountId: string | null };
export function parseArgs(argv: string[]): {
  strict: boolean;
  require: string | undefined;
  error: string | null;
};
export function runGate(o: {
  env: Record<string, string | undefined>;
  fetcher?: typeof fetch;
  read?: (p: string) => string;
  log?: (m: string) => void;
  strict?: boolean;
  require?: string | number | undefined;
}): Promise<{ code: 0 | 1 | 2; message: string }>;
