/* Business Manager service worker — scope /manager/.
 * PRIVACY RULES (do not relax):
 *  - Never cache /api/* or any HTML document. Customer inquiries exist only in memory while online.
 *  - Only hashed build assets (/assets/*) and the offline page are cached.
 *  - Push messages carry no payload; the notification text below is fixed and generic.
 */
const VERSION = "mgr-v1";
const ASSET_CACHE = `${VERSION}-assets`;
const OFFLINE_URL = "/manager/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(ASSET_CACHE)
      .then((c) => c.add(OFFLINE_URL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // always straight to the network, never cached

  if (req.mode === "navigate") {
    // Network only; if offline show the honest offline page (never a stale inquiry screen).
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
    return;
  }
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
  }
});

// Sign-out / device reset: the page can ask the worker to drop everything it holds.
self.addEventListener("message", (event) => {
  if (event.data === "clear-caches")
    event.waitUntil(caches.keys().then((k) => Promise.all(k.map((n) => caches.delete(n)))));
});

self.addEventListener("push", (event) => {
  event.waitUntil(
    self.registration.showNotification("New detailing quote request", {
      body: "A new customer inquiry is waiting. Tap to review the details.",
      icon: "/manager/icons/icon-192.png",
      badge: "/manager/icons/icon-192.png",
      tag: "new-inquiry", // collapses repeats into one lock-screen entry
      renotify: true,
      data: { url: "/manager/inquiries/?filter=new" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL("/manager/inquiries/?filter=new", self.location.origin).href; // fixed, protected destination
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      const w = wins.find((c) => c.url.startsWith(self.location.origin + "/manager/"));
      if (w) return w.focus().then((f) => ("navigate" in f ? f.navigate(target) : f));
      return self.clients.openWindow(target);
    }),
  );
});
