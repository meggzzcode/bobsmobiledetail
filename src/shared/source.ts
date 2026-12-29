/**
 * Where a visitor first came from, so an enquiry can carry it: the link's utm tags, else the referring site's
 * name, else "direct". No cookies, no third party, nothing personal: only short tag words or a host name.
 */
export const DIRECT = "direct";

/** A utm value is free text: keep plain tag words, drop anything that could be an address or a number. */
function tag(v: string | null): string {
  const s = (v ?? "").trim().toLowerCase().slice(0, 40);
  return /^[a-z0-9 _.+-]*$/.test(s) && !/\d{7,}/.test(s.replace(/[ .+-]/g, "")) ? s : "";
}

export function sourceFrom(search: string, referrer: string, ownHost: string): string {
  const q = new URLSearchParams(search);
  const utm = ["utm_source", "utm_medium", "utm_campaign"].map((k) => tag(q.get(k)));
  if (utm.some(Boolean)) return utm.filter(Boolean).join(" / ");
  try {
    const host = new URL(referrer).hostname.replace(/^www\./, "");
    if (host && host !== ownHost.replace(/^www\./, "")) return host.slice(0, 80);
  } catch {
    /* no referrer */
  }
  return DIRECT;
}

const KEY = "bmd-source";
let first: string | undefined;

/**
 * The first answer of the visit wins. It is kept in this tab only (and only when there is something to keep),
 * so a full page load inside the site does not turn it into "direct".
 */
export function visitSource(): string {
  if (first) return first;
  if (typeof window === "undefined") return DIRECT;
  let kept: string | null = null;
  try {
    kept = window.sessionStorage.getItem(KEY);
  } catch {
    /* storage blocked: this page's own answer is used */
  }
  first = kept || sourceFrom(window.location.search, document.referrer, window.location.hostname);
  if (!kept && first !== DIRECT) {
    try {
      window.sessionStorage.setItem(KEY, first);
    } catch {
      /* not kept */
    }
  }
  return first;
}
