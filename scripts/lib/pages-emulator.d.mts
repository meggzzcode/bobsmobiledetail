export interface RedirectRule {
  from: string;
  to: string;
  status: number;
}
export function parseRedirects(text: string): RedirectRule[];
export function resolvePagesRequest(
  pathname: string,
  site: { hasFile: (p: string) => boolean; redirects?: string },
): { status: number; file?: string; location?: string };
export function ruleRegExp(from: string): RegExp;
