import { useCallback, useEffect, useState } from "react";
import { DEMO_MODE, STAGING } from "@/config/demo";
import { ownerApi } from "./source";

type InstallPrompt = Event & { prompt: () => Promise<unknown> };
/** Android's install offer, kept until the owner taps the button (it can arrive before Home is shown). */
let deferred: InstallPrompt | null = null;
/** The only thing kept about installing: "I've done this". */
export const INSTALLED_KEY = "bmd-manager-installed";

const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches === true ||
  (navigator as { standalone?: boolean }).standalone === true;
const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Where this browser stands. Everything is false/null until the page has loaded in the browser. */
export function useInstall() {
  const [s, setS] = useState({ ready: false, standalone: false, ios: false, done: false });
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  useEffect(() => {
    let done = false;
    try {
      done = localStorage.getItem(INSTALLED_KEY) === "1";
    } catch {
      /* storage blocked: the card just stays */
    }
    setS({ ready: true, standalone: isStandalone(), ios: isIos(), done });
    const on = () => setPrompt(deferred);
    on();
    window.addEventListener("bmd-installable", on);
    return () => window.removeEventListener("bmd-installable", on);
  }, []);
  const markDone = () => {
    try {
      localStorage.setItem(INSTALLED_KEY, "1");
    } catch {
      /* hidden for this visit only */
    }
    setS((v) => ({ ...v, done: true }));
  };
  const install = prompt
    ? () => {
        void prompt.prompt();
        deferred = null;
        setPrompt(null);
      }
    : null;
  return { ...s, install, markDone };
}

/** Registers the owner-only service worker (scope /manager/). Never runs on public pages or in the demo. */
export function registerManagerSw() {
  if (typeof window !== "undefined")
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferred = e as InstallPrompt;
      window.dispatchEvent(new Event("bmd-installable"));
    });
  if (DEMO_MODE || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  void navigator.serviceWorker.register("/manager/sw.js", { scope: "/manager/" }).catch(() => {});
}

export type PushState =
  | "unsupported" // browser cannot do web push (e.g. iPhone not yet added to Home Screen)
  | "denied" // permission blocked in system/browser settings
  | "disabled" // not switched on for this site
  | "off"
  | "on"
  | "busy"
  | "error";

const toKey = (b64: string) => {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export function usePush(active = true) {
  const [state, setState] = useState<PushState>("busy");
  const supported =
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;

  const refresh = useCallback(async () => {
    if (!active) return;
    try {
      const cfg = await ownerApi<{ enabled: boolean }>("/api/owner/push/config");
      if (cfg.enabled === false) return setState("disabled");
    } catch {
      /* offline or signed out: report what the browser knows */
    }
    if (!supported) return setState("unsupported");
    if (Notification.permission === "denied") return setState("denied");
    const reg = await navigator.serviceWorker.getRegistration("/manager/");
    const sub = await reg?.pushManager.getSubscription();
    setState(sub && Notification.permission === "granted" ? "on" : "off");
  }, [supported, active]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Must be called from a tap (iOS requires a user gesture to ask for permission). */
  const enable = useCallback(async () => {
    if (!supported) return;
    setState("busy");
    try {
      const cfg = await ownerApi<{ enabled: boolean; publicKey: string }>("/api/owner/push/config");
      if (!cfg.enabled || !cfg.publicKey) return setState("error");
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setState(perm === "denied" ? "denied" : "off");
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: toKey(cfg.publicKey),
        }));
      await ownerApi("/api/owner/push/subscription", {
        method: "POST",
        body: JSON.stringify(sub.toJSON()),
      });
      setState("on");
    } catch {
      setState("error");
    }
  }, [supported]);

  const disable = useCallback(async () => {
    setState("busy");
    try {
      const reg = await navigator.serviceWorker.getRegistration("/manager/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await ownerApi("/api/owner/push/subscription", {
          method: "DELETE",
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      setState("off");
    } catch {
      setState("error");
    }
  }, []);

  /** Sends a real push to every registered phone; true when at least one was accepted. */
  const test = useCallback(async () => {
    try {
      const r = await ownerApi<{ sent: number }>("/api/owner/push/test", { method: "POST" });
      return r.sent > 0;
    } catch {
      return false;
    }
  }, []);

  return { state, enable, disable, test };
}

/** Sign out: drop worker caches, then end the Cloudflare Access session. */
export async function signOut() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration("/manager/");
    reg?.active?.postMessage("clear-caches");
  } catch {
    /* ignore */
  }
  if (STAGING) {
    try {
      await caches?.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k))));
      await fetch("/staging/logout", {
        method: "POST",
        headers: { "x-requested-with": "manager" },
      });
    } catch {
      /* the redirect below still lands on the sign-in page */
    }
    window.location.assign("/staging/login");
    return;
  }
  window.location.assign("/cdn-cgi/access/logout");
}
