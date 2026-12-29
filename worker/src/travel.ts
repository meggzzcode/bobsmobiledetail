/**
 * Travel distance from a full street address: the free US Census geocoder, straight line x 1.25 for roads.
 * The geocoder only takes a GET with the address in the query. Addresses are never logged or stored here; any
 * miss, error or timeout returns null and the ZIP table is used instead.
 */
import { getSetting } from "./settings";
import type { Env } from "./types";

export const START_ADDRESS_KEY = "start_address";
/** Centroid of ZIP 30141 (Hiram), used until the owner saves where he starts from. */
const HIRAM = { lat: 33.860444, lon: -84.769846 };
const GEOCODER = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress";
const TIMEOUT_MS = 4000;

type Point = typeof HIRAM;

export async function geocode(
  address: string,
  fetcher: typeof fetch = fetch,
): Promise<Point | null> {
  const url = `${GEOCODER}?benchmark=Public_AR_Current&format=json&address=${encodeURIComponent(address)}`;
  try {
    const res = await fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      result?: { addressMatches?: { coordinates?: { x?: unknown; y?: unknown } }[] };
    };
    const c = body.result?.addressMatches?.[0]?.coordinates;
    return typeof c?.x === "number" && typeof c.y === "number" ? { lat: c.y, lon: c.x } : null;
  } catch {
    return null;
  }
}

export function roadMiles(a: Point, b: Point): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return Math.round(2 * 3958.8 * Math.asin(Math.sqrt(h)) * 1.25);
}

/** One-way miles from the owner's start address (or Hiram), or null when the address is not found. */
export async function addressMiles(
  env: Env,
  address: string,
  fetcher?: typeof fetch,
): Promise<number | null> {
  const to = await geocode(address, fetcher);
  if (!to) return null;
  const start = await getSetting(env, START_ADDRESS_KEY);
  const from = (start ? await geocode(start, fetcher) : null) ?? HIRAM;
  return roadMiles(from, to);
}

/** Signs the miles given for one address, so the submission is priced with the same figure the customer saw. */
export async function signMiles(
  env: Env,
  a: { street: string; city: string; zip: string },
  miles: number,
): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(env.RATE_SALT ?? "local"),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const what = ["travel", miles, a.street, a.city, a.zip].map((x) =>
    String(x).trim().toLowerCase(),
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(what.join("|"))));
  return Array.from(sig.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}
