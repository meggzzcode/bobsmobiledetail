export function validateStagingConfig(toml: string): string[];
export function wranglerArgs(configPath: string, ...rest: string[]): string[];
export function secretsDirBase(repoRoot: string): string;
export function keysDir(): string;
export function redact(text: string, secrets: string[]): string;
export function anonymousChecks(
  get: (path: string, init?: RequestInit) => Promise<Response>,
): Promise<string[]>;
