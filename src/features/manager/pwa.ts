import { useCallback, useEffect, useState } from "react";
import { DEMO_MODE, STAGING } from "@/config/demo";
import { ownerApi } from "./source";

/** Registers the owner-only service worker (scope /manager/). Never runs on public pages or in the demo. */
export function registerManagerSw() {
  if (DEMO_MODE || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  void navigator.serviceWorker.register("/manager/sw.js", { scope: "/manager/" }).catch(() => {});
}

export type PushState =
  | "unsupported" // browser cannot do web push (e.g. iPhone not yet added to Home Screen)
  | "denied" // permission blocked in system/browser settings
  | "off"
  | "on"
  | "busy"
  | "error";

const toKey = (b64: string) => {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export function usePush() {
  const [state, setState] = useState<PushState>("busy");
  const supported =
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;

  const refresh = useCallback(async () => {
    if (!supported) return setState("unsupported");
    if (Notification.permission === "denied") return setState("denied");
    const reg = await navigator.serviceWorker.getRegistration("/manager/");
    const sub = await reg?.pushManager.getSubscription();
    setState(sub && Notification.permission === "granted" ? "on" : "off");
  }, [supported]);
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

  return { state, enable, disable };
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
