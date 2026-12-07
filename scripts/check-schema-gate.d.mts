export const SCHEMA_SRC: string;
export const WRANGLER_TOML: string;
export const WRANGLER_TOMLS: Record<string, string>;
export function parseRequiredSchema(src: string): number | null;
export function parseToml(toml: string): {
  name: string | null;
  databaseName: string | null;
  databaseId: string | null;
  accountId: string | null;
};
export function parseArgs(argv: string[]): {
  strict: boolean;
  require: string | undefined;
  allowUnverified: boolean;
  config: string;
  error: string | null;
};
export function runGate(o: {
  env: Record<string, string | undefined>;
  fetcher?: typeof fetch;
  read?: (p: string) => string;
  log?: (m: string) => void;
  strict?: boolean;
  require?: string | number | undefined;
  allowUnverified?: boolean;
  config?: "staging" | "production";
}): Promise<{ code: 0 | 1 | 2; message: string }>;
