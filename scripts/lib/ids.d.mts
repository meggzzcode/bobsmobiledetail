export const ID_PATTERN: RegExp;
export function newId(prefix: string, used: Set<string>, rand?: () => string): string;
export function assignMissingIds(
  list: { id?: string; name?: string }[],
  prefix: string,
  rand?: () => string,
): { assigned: number; repaired: number };
export function findIdProblems(
  list: { id?: string; name?: string }[],
  label: string,
): { errors: string[]; missing: string[] };
