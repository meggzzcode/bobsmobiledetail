export function exportIntake(
  folder: string,
  query?: (sql: string) => Record<string, unknown>[],
): { dir: string; photos: number; answers: number };
