/**
 * Where keyboard focus goes when a sheet closes. The sheets are opened from a menu item (which is removed when the
 * menu closes) or from a link that navigates, so the dialog library has no trigger to return to and focus would be
 * lost to the top of the page. The page therefore puts it back on the control that opened the sheet, or, when that
 * card is gone because the owner just acted on it, on the confirmation message.
 */
const AFTER_DIALOG_CLEANUP_MS = 80; // after the dialog library's own focus handling has run

/** Selectors for the controls on a card that open a sheet (see OpportunityRow). */
export const returnTargets = {
  menu: (cardId: string) => `[data-return="menu-${cardId}"]`,
  view: (cardId: string) => `[data-return="view-${cardId}"]`,
};

export function returnFocus(selector: string | null, fallback?: () => HTMLElement | null) {
  if (typeof window === "undefined") return;
  window.setTimeout(() => {
    const target =
      (selector ? document.querySelector<HTMLElement>(selector) : null) ?? fallback?.() ?? null;
    target?.focus();
  }, AFTER_DIALOG_CLEANUP_MS);
}
