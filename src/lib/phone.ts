/**
 * LOCAL FALLBACK for the shared helper `toE164` (planned at src/shared/phone). When that module
 * exists, replace this file's body with `export { toE164 } from "@/shared/phone";`.
 *
 * North American numbers only (Georgia business): 10 digits, or 11 starting with 1, optionally
 * formatted. Anything already in +E.164 form (8-15 digits) is kept. Returns null when it cannot be
 * made into a dialable number; display text is never changed by this.
 */
export function toE164(input: string): string | null {
  const raw = String(input ?? "").trim();
  if (!raw || !/^[\d\s().+-]+$/.test(raw)) return null;
  if (raw.startsWith("+")) {
    const d = raw.replace(/\D/g, "");
    return /^[1-9]\d{7,14}$/.test(d) ? `+${d}` : null;
  }
  const digits = raw.replace(/\D/g, "");
  const n = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(n) ? `+1${n}` : null;
}
