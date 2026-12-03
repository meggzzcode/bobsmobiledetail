/** Copies text. Uses the async Clipboard API and falls back to a hidden textarea. Never throws. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/** mailto: link that only opens the owner's own email app; nothing is sent automatically. */
export function mailtoHref(to: string, subject: string, body: string): string {
  const q = [`subject=${encodeURIComponent(subject)}`, `body=${encodeURIComponent(body)}`].join(
    "&",
  );
  return `mailto:${to ? encodeURIComponent(to).replace(/%40/g, "@") : ""}?${q}`;
}

/** tel: link that only opens the dialer; digits only. */
export function telHref(phone: string): string {
  const d = phone.replace(/[^\d+]/g, "");
  return `tel:${d}`;
}
