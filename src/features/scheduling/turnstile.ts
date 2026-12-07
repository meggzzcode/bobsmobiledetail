import { DEMO_MODE } from "@/config/demo";
import { TURNSTILE_SITE_KEY } from "@/config/runtime";

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/**
 * Hook-free spam-check token (the same Turnstile the quote form uses, see
 * src/components/site/Turnstile.tsx). Runs an off-screen widget, resolves with the single-use token and
 * removes the widget. Resolves "" in demo mode, without a site key, or if it cannot finish in 15s
 * (the Worker then refuses the request and the screen shows its normal error).
 */
export function getTurnstileToken(timeoutMs = 15_000): Promise<string> {
  if (DEMO_MODE || !TURNSTILE_SITE_KEY || typeof document === "undefined")
    return Promise.resolve("");
  return new Promise((resolve) => {
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;bottom:8px;left:8px;z-index:50";
    document.body.appendChild(box);
    let widget: string | undefined;
    let done = false;
    const finish = (token: string) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (widget) window.turnstile?.remove(widget);
      box.remove();
      resolve(token);
    };
    const timer = setTimeout(() => finish(""), timeoutMs);
    const mount = () => {
      if (done || !window.turnstile) return;
      widget = window.turnstile.render(box, {
        sitekey: TURNSTILE_SITE_KEY,
        appearance: "interaction-only",
        callback: (t: string) => finish(t),
        "error-callback": () => finish(""),
        "expired-callback": () => finish(""),
      });
    };
    if (window.turnstile) mount();
    else {
      let s = document.querySelector<HTMLScriptElement>(`script[src="${SRC}"]`);
      if (!s) {
        s = document.createElement("script");
        s.src = SRC;
        s.async = true;
        document.head.appendChild(s);
      }
      s.addEventListener("load", mount);
    }
  });
}
