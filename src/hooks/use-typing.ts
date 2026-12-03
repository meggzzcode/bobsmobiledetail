import { useEffect, useState } from "react";

const TEXT_INPUT = /^(text|search|tel|email|url|password|number|date)$/i;

/** True while a text-entry field has focus, i.e. the on-screen keyboard is (probably) open. Radios,
 * checkboxes and buttons do not count, so tapping choices never makes fixed bars appear or vanish. */
export function useTyping(): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    let t: number | undefined;
    const isText = (el: EventTarget | null) =>
      el instanceof HTMLTextAreaElement ||
      (el instanceof HTMLInputElement && TEXT_INPUT.test(el.type));
    const on = (e: FocusEvent) => {
      if (!isText(e.target)) return;
      window.clearTimeout(t);
      setTyping(true);
    };
    // Short grace period so moving from one field to the next never flashes the bar back in.
    const off = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => setTyping(false), 150);
    };
    document.addEventListener("focusin", on);
    document.addEventListener("focusout", off);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("focusin", on);
      document.removeEventListener("focusout", off);
    };
  }, []);
  return typing;
}
