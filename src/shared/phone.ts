/**
 * Phone helpers shared by the site, the Business Manager and the Worker. The logic lives in
 * scripts/phone.mjs (the build scripts need it too); this file only re-exports it with types.
 *   toE164("(770) 555-0100") === "+17705550100"      -> use for tel: / sms: links
 *   toE164("12345")          === null                 -> no link is fabricated
 *   usPhone(raw)?.display                              -> "(770) 555-0100" display text
 */
import { normalizePhone, toE164 } from "../../scripts/phone.mjs";

export { toE164 };
/** US/NANP number -> { display, e164 }, or null when it is not a valid US number. */
export const usPhone = normalizePhone;
/** `tel:` href for a stored phone value, or null when it cannot be dialled. */
export const telHref = (raw: unknown): string | null => {
  const e = toE164(raw);
  return e ? `tel:${e}` : null;
};
/** `sms:` href for a stored phone value, or null when it cannot be texted. */
export const smsHref = (raw: unknown): string | null => {
  const e = toE164(raw);
  return e ? `sms:${e}` : null;
};
