type Options = { days?: number; put?: (name: string, value: string) => boolean; now?: number };
export function renewIntakeLink(opts?: Options): { expires: string };
export function makeIntakeLink(file: string, opts?: Options): { file: string; expires: string };
