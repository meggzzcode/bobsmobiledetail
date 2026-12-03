import { EMAIL_RE, isValidPhone } from "@/shared/inquiry";
import { manualSchema, type ManualInput } from "@/shared/outbound";
import type { PartnershipSeed } from "@/features/toolkit/types";

const MAX_NOTE = 1000;

/** Keeps whole lines, so a long research note is shortened cleanly instead of cut mid-word. */
function fitNote(text: string): string {
  if (text.length <= MAX_NOTE) return text;
  const out: string[] = [];
  let len = 0;
  for (const line of text.split("\n")) {
    if (len + line.length + 1 > MAX_NOTE - 2) break;
    out.push(line);
    len += line.length + 1;
  }
  return `${out.join("\n")}\n…`.slice(0, MAX_NOTE);
}

/**
 * Turns a Growth Toolkit prospect into a MANUAL partnership record (stage "Prospect identified",
 * lead source "Other: Outbound research"). Public facts only; a phone/email that is missing or not
 * clean is left empty rather than guessed. Returns null when the seed cannot make a valid record.
 */
export function seedToManualInput(seed: PartnershipSeed, submissionId: string): ManualInput | null {
  const phone = isValidPhone(seed.phone) ? seed.phone.trim() : "";
  const email = EMAIL_RE.test(seed.email.trim()) ? seed.email.trim() : "";
  const r = manualSchema.safeParse({
    kind: "partnership",
    submissionId,
    name: seed.contactPerson.trim().slice(0, 80),
    org: seed.organization.trim().slice(0, 120),
    phone,
    email,
    location: "",
    leadSource: "other",
    leadSourceNote: seed.source,
    note: fitNote(seed.notes),
    followUpDate: "",
    stage: "prospect",
  });
  return r.success ? r.data : null;
}
