export const WRANGLER: string;
export const STAGING: {
  repo: string;
  branch: string;
  accountId: string;
  workerName: string;
  origin: string;
  dbName: string;
  dbId: string;
  config: string;
  secrets: string[];
  build: Record<string, string>;
};
