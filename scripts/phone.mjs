/** One authoritative phone field -> display text and tel:/sms: number. US/NANP numbers only (Georgia business). */
export function normalizePhone(raw) {
  const digits = String(raw ?? "").replace(/\D/g, "");
  const n = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(n)) return null;
  return { display: `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}`, e164: `+1${n}` };
}
