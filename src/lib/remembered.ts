/**
 * "Remember me on this phone": shared by the quote form and the returning customer page. Kept only in the
 * customer's own browser, from what they typed: nothing is looked up by phone.
 */
export interface Remembered {
  name: string;
  phone: string;
  serviceId: string;
  vehicle: string;
  extras: string[];
  /** Address or ZIP, only if they typed one. */
  location?: string;
}

const KEY = "bmd-returning";

export function readRemembered(): Remembered | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null") as Remembered | null;
  } catch {
    return null;
  }
}

/** Saves, or removes when given null. Storage that is blocked or full never gets in the way of a request. */
export function writeRemembered(value: Remembered | null): void {
  try {
    if (value) localStorage.setItem(KEY, JSON.stringify(value));
    else localStorage.removeItem(KEY);
  } catch {
    /* nothing to do */
  }
}
