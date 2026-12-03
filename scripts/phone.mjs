/** One authoritative phone field -> display text and tel:/sms: number. US/NANP numbers only (Georgia business). */
export function normalizePhone(raw) {
  const digits = String(raw ?? "").replace(/\D/g, "");
  const n = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(n)) return null;
  return { display: `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}`, e164: `+1${n}` };
}

/**
 * E.164 form for tel:/sms: links. A US/NANP number given as 10 digits, or 11 digits with a leading 1
 * (any punctuation, spaces or a leading "+"), becomes "+1XXXXXXXXXX". Anything else (too short/long,
 * extensions, other countries, impossible area codes) returns null: a link is NOT fabricated.
 * Display text is never changed by this; use `normalizePhone(...).display` for that.
 * @param {unknown} input
 * @returns {string | null}
 */
export function toE164(input) {
  return normalizePhone(input)?.e164 ?? null;
}
