export const TARGETS: { file: string; key: string; prefix: string }[];
export function ensureIds(
  read?: (file: string) => string,
  write?: (file: string, data: string) => void,
  check?: boolean,
): number;
